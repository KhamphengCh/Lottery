"""
Play Log routes — record what numbers you played, how much you spent,
the date, and the actual result afterwards.

POST   /api/plays           — log a new play session
GET    /api/plays           — list plays (paginated)
PUT    /api/plays/{id}      — update result / outcome after the draw
DELETE /api/plays/{id}      — delete a play record
GET    /api/plays/summary   — stats: total spent, won, ROI
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from api.core.state import app_state

router = APIRouter(prefix="/plays", tags=["plays"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class PlayCreate(BaseModel):
    play_date:      date          = Field(default_factory=date.today)
    play_type:      str           = Field("animal", pattern="^(animal|six_digit)$")
    numbers_played: str           = Field(..., description="e.g. '12' or '12,34' or '123456'")
    amount_lak:     float         = Field(..., gt=0)
    note:           Optional[str] = None


class PlayUpdate(BaseModel):
    actual_result:  Optional[str]   = None
    outcome:        Optional[str]   = Field(None, pattern="^(win|lose|pending)$")
    winnings_lak:   Optional[float] = Field(None, ge=0)
    note:           Optional[str]   = None
    numbers_played: Optional[str]   = None
    amount_lak:     Optional[float] = Field(None, gt=0)


class PlayOut(BaseModel):
    id:             int
    play_date:      str
    play_type:      str
    numbers_played: str
    amount_lak:     float
    actual_result:  Optional[str]
    outcome:        str
    winnings_lak:   float
    note:           Optional[str]
    created_at:     str


# ── Helpers ───────────────────────────────────────────────────────────────────

def _db():
    if not app_state.db_connected:
        raise HTTPException(503, "Database not connected")
    return app_state.db


def _row_to_out(row) -> dict:
    return {
        "id":             row[0],
        "play_date":      str(row[1]),
        "play_type":      row[2],
        "numbers_played": row[3],
        "amount_lak":     float(row[4]),
        "actual_result":  row[5],
        "outcome":        row[6] or "pending",
        "winnings_lak":   float(row[7] or 0),
        "note":           row[8],
        "created_at":     str(row[9]),
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("", status_code=201)
def create_play(body: PlayCreate):
    """Log a new play session."""
    db = _db()
    with db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO play_records
                    (play_date, play_type, numbers_played, amount_lak, note)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id
            """, (
                body.play_date, body.play_type,
                body.numbers_played.strip(),
                body.amount_lak,
                body.note,
            ))
            new_id = cur.fetchone()[0]
        conn.commit()
    return {"message": "Play logged", "id": new_id}


@router.get("")
def list_plays(
    limit:      int           = Query(200, ge=1, le=1000),
    offset:     int           = Query(0, ge=0),
    play_type:  Optional[str] = None,
    outcome:    Optional[str] = None,
    play_date:  Optional[str] = None,   # exact date YYYY-MM-DD
    date_from:  Optional[str] = None,   # range start YYYY-MM-DD
    date_to:    Optional[str] = None,   # range end   YYYY-MM-DD
):
    """List play records, newest first. Supports date and outcome filtering."""
    db = _db()
    conditions: list = []
    params:     list = []
    if play_type:
        conditions.append("play_type = %s"); params.append(play_type)
    if outcome:
        conditions.append("outcome = %s"); params.append(outcome)
    if play_date:
        conditions.append("play_date = %s"); params.append(play_date)
    elif date_from or date_to:
        if date_from:
            conditions.append("play_date >= %s"); params.append(date_from)
        if date_to:
            conditions.append("play_date <= %s"); params.append(date_to)
    where = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    with db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) FROM play_records {where}", params)
            total = cur.fetchone()[0]
            cur.execute(f"""
                SELECT id, play_date, play_type, numbers_played,
                       amount_lak, actual_result, outcome, winnings_lak,
                       note, created_at
                FROM play_records {where}
                ORDER BY play_date DESC, created_at DESC
                LIMIT %s OFFSET %s
            """, params + [limit, offset])
            rows = cur.fetchall()
    return {
        "total": total,
        "plays": [_row_to_out(r) for r in rows],
    }


@router.put("/{play_id}")
def update_play(play_id: int, body: PlayUpdate):
    """Fill in the actual result and outcome after the draw."""
    db = _db()
    updates: list = []
    params:  list = []

    if body.actual_result is not None:
        updates.append("actual_result = %s"); params.append(body.actual_result.strip())
    if body.outcome is not None:
        updates.append("outcome = %s"); params.append(body.outcome)
    if body.winnings_lak is not None:
        updates.append("winnings_lak = %s"); params.append(body.winnings_lak)
    if body.note is not None:
        updates.append("note = %s"); params.append(body.note)
    if body.numbers_played is not None:
        updates.append("numbers_played = %s"); params.append(body.numbers_played.strip())
    if body.amount_lak is not None:
        updates.append("amount_lak = %s"); params.append(body.amount_lak)

    if not updates:
        raise HTTPException(400, "Nothing to update")

    params.append(play_id)
    with db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE play_records SET {', '.join(updates)} WHERE id = %s RETURNING id",
                params,
            )
            if not cur.fetchone():
                raise HTTPException(404, "Play record not found")
        conn.commit()
    return {"message": "Updated"}


@router.delete("/{play_id}")
def delete_play(play_id: int):
    """Delete a play record."""
    db = _db()
    with db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM play_records WHERE id = %s RETURNING id", (play_id,))
            if not cur.fetchone():
                raise HTTPException(404, "Play record not found")
        conn.commit()
    return {"message": "Deleted"}


@router.get("/summary")
def play_summary(days: int = Query(30, ge=1, le=365)):
    """Aggregated P&L stats for the last N days."""
    db = _db()
    with db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    COUNT(*)                                     AS total_plays,
                    COALESCE(SUM(amount_lak),    0)             AS total_spent_lak,
                    COALESCE(SUM(winnings_lak),  0)             AS total_won_lak,
                    COUNT(*) FILTER (WHERE outcome = 'win')     AS wins,
                    COUNT(*) FILTER (WHERE outcome = 'lose')    AS losses,
                    COUNT(*) FILTER (WHERE outcome = 'pending') AS pending
                FROM play_records
                WHERE play_date >= CURRENT_DATE - INTERVAL '%s days'
            """, (days,))
            row = cur.fetchone()

    total_spent = float(row[1])
    total_won   = float(row[2])
    wins        = row[3]
    losses      = row[4]
    net_profit  = total_won - total_spent
    win_rate    = round(wins / max(wins + losses, 1) * 100, 1)
    roi_pct     = round(net_profit / max(total_spent, 1) * 100, 1)

    return {
        "period_days":     days,
        "total_plays":     row[0],
        "total_spent_lak": total_spent,
        "total_won_lak":   total_won,
        "net_profit_lak":  net_profit,
        "wins":            wins,
        "losses":          losses,
        "pending":         row[5],
        "win_rate_pct":    win_rate,
        "roi_pct":         roi_pct,
    }
