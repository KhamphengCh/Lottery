"""
/api/budget — Monthly investment tracking against the 1,000,000 LAK limit.
"""

from __future__ import annotations

from datetime import date
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from psycopg2.extras import RealDictCursor

from api.core.state import app_state, MONTHLY_BUDGET_LAK
from api.models.schemas import (
    BudgetRecordCreate,
    BudgetRecordOut,
    BudgetStatusResponse,
    BudgetWinRecord,
    BudgetWinOut,
    MessageResponse,
)

router = APIRouter(prefix="/budget", tags=["Budget"])


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


# ── Monthly budget status ─────────────────────────────────────────────────────

@router.get("/status", response_model=BudgetStatusResponse)
def budget_status(month: Optional[str] = Query(default=None, description="YYYY-MM, default = current month")):
    """
    Return current month's spending vs the 1,000,000 LAK limit.
    Status: `safe` (< 70 %), `warning` (70–99 %), `exceeded` (≥ 100 %).
    """
    db = _db()
    if month:
        try:
            year_str, mon_str = month.split("-")
            target_year, target_mon = int(year_str), int(mon_str)
        except ValueError:
            raise HTTPException(status_code=400, detail="month must be YYYY-MM")
    else:
        today = date.today()
        target_year, target_mon = today.year, today.month

    month_label = f"{target_year:04d}-{target_mon:02d}"

    sql = """
        SELECT id, amount_lak, note, record_date, created_at
        FROM budget_records
        WHERE EXTRACT(YEAR  FROM record_date) = %s
          AND EXTRACT(MONTH FROM record_date) = %s
        ORDER BY record_date DESC, created_at DESC
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (target_year, target_mon))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    records = [BudgetRecordOut(**r) for r in rows]
    spent = sum(r.amount_lak for r in records)
    remaining = MONTHLY_BUDGET_LAK - spent
    usage_pct = round(spent / MONTHLY_BUDGET_LAK * 100, 2)

    if usage_pct >= 100:
        status = "exceeded"
    elif usage_pct >= 70:
        status = "warning"
    else:
        status = "safe"

    return BudgetStatusResponse(
        month=month_label,
        monthly_limit_lak=MONTHLY_BUDGET_LAK,
        spent_lak=spent,
        remaining_lak=remaining,
        usage_pct=usage_pct,
        status=status,
        records=records,
    )


# ── Record investment spend ───────────────────────────────────────────────────

@router.post("/record", response_model=MessageResponse, status_code=201)
def record_investment(body: BudgetRecordCreate):
    """Record an investment spend (in LAK)."""
    db = _db()
    record_date = body.record_date or date.today()

    sql = """
        INSERT INTO budget_records (amount_lak, note, record_date)
        VALUES (%s, %s, %s)
        RETURNING id
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (body.amount_lak, body.note, record_date))
                rid = cur.fetchone()[0]
            conn.commit()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    return MessageResponse(message=f"Investment of {body.amount_lak:,.0f} LAK recorded (id={rid})")


# ── Monthly history ───────────────────────────────────────────────────────────

@router.get("/history")
def budget_history(months: int = Query(default=6, ge=1, le=24)):
    """Return monthly spending totals for the last N months."""
    db = _db()
    sql = """
        SELECT
            TO_CHAR(record_date, 'YYYY-MM') AS month,
            SUM(amount_lak) AS total_lak,
            COUNT(*) AS num_entries
        FROM budget_records
        WHERE record_date >= CURRENT_DATE - (%s || ' months')::INTERVAL
        GROUP BY TO_CHAR(record_date, 'YYYY-MM')
        ORDER BY month DESC
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (months,))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    for r in rows:
        r["total_lak"] = float(r["total_lak"] or 0)
        r["limit_lak"] = MONTHLY_BUDGET_LAK
        r["usage_pct"] = round(r["total_lak"] / MONTHLY_BUDGET_LAK * 100, 2)

    return {"months": months, "history": rows}


# ── Record a WIN ──────────────────────────────────────────────────────────────

@router.post("/win", response_model=MessageResponse, status_code=201)
def record_win(body: BudgetWinRecord):
    """
    🎉 I WIN — Record a winning event.
    Links optionally to a prediction and stores the amount won.
    """
    db = _db()
    win_date = body.win_date or date.today()

    sql = """
        INSERT INTO win_records (prediction_id, amount_won_lak, note, win_date)
        VALUES (%s, %s, %s, %s)
        RETURNING id
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (body.prediction_id, body.amount_won_lak, body.note, win_date))
                wid = cur.fetchone()[0]
            conn.commit()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    return MessageResponse(
        message=f"🎉 Win of {body.amount_won_lak:,.0f} LAK recorded! (id={wid})"
    )


# ── Win history ───────────────────────────────────────────────────────────────

@router.get("/wins")
def win_history(limit: int = Query(default=20, ge=1, le=100)):
    """Return recent win records."""
    db = _db()
    sql = """
        SELECT id, prediction_id, amount_won_lak, note, win_date, created_at
        FROM win_records
        ORDER BY win_date DESC, created_at DESC
        LIMIT %s
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (limit,))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    items = [BudgetWinOut(**r) for r in rows]
    total_won = sum(r.amount_won_lak for r in items)
    return {"total_wins": len(items), "total_won_lak": total_won, "wins": [i.model_dump() for i in items]}
