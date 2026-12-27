"""
/api/backup — Backup and restore all application data.

Backup ZIP contents
-------------------
  backup_info.json   metadata (timestamp, row counts, version)
  database.sql       all table data as INSERT ... ON CONFLICT DO NOTHING
  models/*           every trained model file that exists (MODEL_FILES below)

Restore behaviour
-----------------
  - Missing rows are added. Rows that already exist are never overwritten.
  - Only INSERTs into the tables below are run, so a ZIP cannot run other SQL.
  - Each row is applied on its own: one bad row does not cancel the others.
  - Model files are overwritten and reloaded immediately.
  - Backups made by the older version can still be restored.
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from psycopg2.extras import RealDictCursor

from api.core.state import app_state

router = APIRouter(prefix="/backup", tags=["Backup"])

# Same folder the models are loaded from
MODEL_DIR   = Path(app_state.mwf_model_path).parent
MODEL_FILES = [
    "mwf_model.h5", "mwf_scaler.pkl",
    "hybrid_model.h5", "hybrid_state.pkl",
    "darts_model.pkl",
    "training_meta.json",
]

# Tables in FK-safe order (parents before children)
TABLES: list[str] = [
    "lottery_results",
    "app_settings",
    "budget_records",
    "play_records",
    "model_performance",
    "predictions",
    "win_records",
    "prediction_feedback",
]

# ── Helpers ───────────────────────────────────────────────────────────────────

def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


def _table_exists(conn, name: str) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT EXISTS (SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=%s)",
            (name,),
        )
        return bool(cur.fetchone()[0])


def _fmt(v: Any) -> str:
    """Format a Python value as a PostgreSQL literal."""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, Decimal):
        return str(v)
    if isinstance(v, datetime):
        return f"'{v.isoformat()}'"
    if isinstance(v, date):
        return f"'{v.isoformat()}'"
    # str / everything else — escape single quotes
    return "'" + str(v).replace("'", "''") + "'"


def _export_table(conn, table: str) -> tuple[str, int]:
    """
    Return (sql_text, row_count) for one table.
    Generates INSERT … ON CONFLICT … DO NOTHING statements.
    """
    if not _table_exists(conn, table):
        return f"-- Table '{table}' not found — skipped\n\n", 0

    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        # app_settings uses 'key' as PK, all other tables have 'id'
        order_col = "key" if table == "app_settings" else "id"
        cur.execute(f'SELECT * FROM "{table}" ORDER BY {order_col}')  # noqa: S608
        rows = cur.fetchall()

    if not rows:
        return f"-- Table '{table}': 0 rows\n\n", 0

    lines: list[str] = [f"-- Table: {table}  ({len(rows)} rows)\n"]

    for row in rows:
        cols = ", ".join(f'"{c}"' for c in row.keys())
        vals = ", ".join(_fmt(v) for v in row.values())
        lines.append(
            f'INSERT INTO "{table}" ({cols}) VALUES ({vals})\n'
            "  ON CONFLICT DO NOTHING;\n"
        )

    lines.append("\n")
    return "".join(lines), len(rows)


def _split_sql(text: str) -> list[str]:
    """Split a dump into statements. Semicolons, dashes and new lines inside quotes are safe."""
    parts = re.findall(r"(?:'(?:[^']|'')*'|--[^\n]*|[^;'-]|-(?!-))+", text)
    # Drop comment lines standing before a statement
    return [s for s in (re.sub(r"\A(?:\s|--[^\n]*(?:\n|\Z))+", "", p).strip() for p in parts) if s]


_INSERT    = re.compile(r'INSERT INTO "(\w+)" \(')
_DRAW_ID   = re.compile(r'(INSERT INTO "lottery_results" \()"id", (.*?\) VALUES \()\d+, ', re.S)


def _restore_rows(conn, sql_text: str, report: dict[str, Any]) -> None:
    """Add the missing rows from a dump, one savepoint per row."""
    added = existing = failed = 0
    with conn.cursor() as cur:
        for stmt in _split_sql(sql_text):
            match = _INSERT.match(stmt)
            if not match:
                continue        # SET and setval lines: handled below
            if match.group(1) not in TABLES:
                failed += 1
                report["warnings"].append(f"Unknown table skipped: {match.group(1)}")
                continue
            # A draw is identified by its date, so a used id must not block it
            stmt = _DRAW_ID.sub(r"\1\2", stmt, count=1)
            cur.execute("SAVEPOINT one_row")
            try:
                cur.execute(stmt)
                added    += cur.rowcount
                existing += 1 - cur.rowcount
                cur.execute("RELEASE SAVEPOINT one_row")
            except Exception as exc:
                cur.execute("ROLLBACK TO SAVEPOINT one_row")
                failed += 1
                report["warnings"].append(f"{match.group(1)}: {str(exc).strip()[:200]}")

        # New rows must continue after the highest restored id
        for table in TABLES:
            if table != "app_settings" and _table_exists(conn, table):
                cur.execute(
                    f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "  # noqa: S608
                    f'GREATEST((SELECT MAX(id) FROM "{table}"), 1))'
                )
    conn.commit()
    report["sql_statements_applied"] = added
    report["sql_statements_skipped"] = existing
    report["rows_failed"]            = failed


# ── Download backup ───────────────────────────────────────────────────────────

@router.get("/download")
def download_backup():
    """
    Stream a ZIP file containing all data and model files.
    Safe to run while the application is live.
    """
    _db()

    buf = io.BytesIO()
    info: dict[str, Any] = {
        "created_at": datetime.utcnow().isoformat() + "Z",
        "version": "2.0",
        "tables": {},
        "models": [],
    }

    try:
        with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:

            # ── Database dump ─────────────────────────────────────────────────
            sql_parts: list[str] = [
                "-- Lao Lottery Prediction — data backup\n",
                f"-- Generated: {info['created_at']}\n",
                "-- Restore: POST /api/backup/restore  or  use restore.ps1\n\n",
                "SET client_encoding TO 'UTF8';\n\n",
            ]

            with app_state.db.get_connection() as conn:
                for table in TABLES:
                    sql, count = _export_table(conn, table)
                    sql_parts.append(sql)
                    info["tables"][table] = count

            zf.writestr("database.sql", "".join(sql_parts))

            # ── Model files ───────────────────────────────────────────────────
            for fname in MODEL_FILES:
                fpath = MODEL_DIR / fname
                if fpath.exists():
                    zf.write(fpath, f"models/{fname}")
                    info["models"].append(fname)

            # ── Metadata ──────────────────────────────────────────────────────
            zf.writestr("backup_info.json", json.dumps(info, indent=2))

    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Backup failed: {exc}")

    buf.seek(0)
    stamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    filename = f"lottery_backup_{stamp}.zip"

    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Restore backup ────────────────────────────────────────────────────────────

@router.post("/restore")
async def restore_backup(file: UploadFile = File(...)):
    """
    Restore data from a backup ZIP created by GET /api/backup/download.

    Missing rows are added and existing rows are kept. Model files are replaced and reloaded.
    """
    _db()

    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="Upload must be a .zip backup file.")

    content = await file.read()
    report: dict[str, Any] = {"tables_restored": {}, "models_restored": [], "warnings": []}
    if app_state.training_status and any(s["is_training"] for s in app_state.training_status.values()):
        raise HTTPException(status_code=409, detail="A model is training. Restore after it finishes.")

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            names = zf.namelist()

            # ── Validate ──────────────────────────────────────────────────────
            if "database.sql" not in names:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid backup file — 'database.sql' not found inside ZIP.",
                )

            # ── Read metadata ─────────────────────────────────────────────────
            if "backup_info.json" in names:
                info = json.loads(zf.read("backup_info.json"))
                report["backup_created_at"] = info.get("created_at")

            # ── Restore database ──────────────────────────────────────────────
            sql_text = zf.read("database.sql").decode("utf-8")

            with app_state.db.get_connection() as conn:
                try:
                    _restore_rows(conn, sql_text, report)
                except Exception:
                    conn.rollback()
                    raise

            # Per-table row counts after restore
            with app_state.db.get_connection() as conn:
                for table in TABLES:
                    if _table_exists(conn, table):
                        with conn.cursor() as cur:
                            cur.execute(f'SELECT COUNT(*) FROM "{table}"')  # noqa: S608
                            report["tables_restored"][table] = cur.fetchone()[0]

            # ── Restore model files ───────────────────────────────────────────
            MODEL_DIR.mkdir(parents=True, exist_ok=True)
            for fname in MODEL_FILES:
                zip_path = f"models/{fname}"
                if zip_path in names:
                    dest = MODEL_DIR / fname
                    dest.write_bytes(zf.read(zip_path))
                    report["models_restored"].append(fname)
            # An older backup has no record of which draws its models were trained on
            if report["models_restored"] and "models/training_meta.json" not in names:
                (MODEL_DIR / "training_meta.json").unlink(missing_ok=True)

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Restore failed: {exc}")

    # Hot-reload models if they were restored
    if report["models_restored"]:
        try:
            app_state.try_load_models()
            report["model_reloaded"] = True
        except Exception as exc:
            report["model_reloaded"] = False
            report["warnings"].append(f"Model reload failed: {exc}")

    return report


# ── Backup status ─────────────────────────────────────────────────────────────

@router.get("/status")
def backup_status():
    """Return what is available to back up."""
    _db()

    status: dict[str, Any] = {"tables": {}, "models": {}}

    with app_state.db.get_connection() as conn:
        for table in TABLES:
            if _table_exists(conn, table):
                with conn.cursor() as cur:
                    cur.execute(f'SELECT COUNT(*) FROM "{table}"')  # noqa: S608
                    status["tables"][table] = cur.fetchone()[0]
            else:
                status["tables"][table] = None  # doesn't exist yet

    for fname in MODEL_FILES:
        fpath = MODEL_DIR / fname
        if fpath.exists():
            stat = fpath.stat()
            status["models"][fname] = {
                "size_kb": round(stat.st_size / 1024, 1),
                "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }
        else:
            status["models"][fname] = None

    return status
