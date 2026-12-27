"""
/api/analytics — Frequency analysis, hot/cold numbers, performance charts.
"""

from __future__ import annotations

from collections import Counter
from typing import List
from fastapi import APIRouter, HTTPException, Query
from psycopg2.extras import RealDictCursor

from api.core.state import app_state
from api.models.schemas import (
    AnalyticsFrequencyResponse,
    AnalyticsHotColdResponse,
    AnalyticsHistoryResponse,
    AnalyticsPerformanceResponse,
    DigitFrequency,
    HotColdNumber,
    PerformancePoint,
)

router = APIRouter(prefix="/analytics", tags=["Analytics"])


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


# ── Draw history (for timeline charts) ───────────────────────────────────────

@router.get("/history", response_model=AnalyticsHistoryResponse)
def draw_history(
    limit: int = Query(default=200, ge=1, le=1000),
    days: int = Query(default=365, ge=7),
):
    """Return recent draw results formatted for charting."""
    db = _db()
    sql = """
        SELECT year, month, date, day, lottery_result,
               make_date(year, month, date)::text AS draw_date
        FROM lottery_results
        WHERE make_date(year, month, date) >= CURRENT_DATE - INTERVAL '%s days'
        ORDER BY year DESC, month DESC, date DESC
        LIMIT %s
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (days, limit))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    # Add last-two-digits and animal name for each row
    from animal_number_predictor import ANIMAL_MAPPING, get_animal_by_last_two_digits  # noqa: E402
    for r in rows:
        result = str(r.get("lottery_result", "")).zfill(6)
        try:
            last_two = int(result[-2:])
        except ValueError:
            last_two = 0
        animal_id = get_animal_by_last_two_digits(last_two)
        animal_info = ANIMAL_MAPPING.get(animal_id, {})
        r["last_two_digits"] = last_two
        r["last_two_display"] = f"{last_two:02d}"
        r["animal_id"] = animal_id
        r["animal_name"] = animal_info.get("name", "Unknown")
        r["animal_lao"] = animal_info.get("lao_name", "")
        r["animal_thai"] = animal_info.get("thai_name", "")

    return AnalyticsHistoryResponse(total=len(rows), draws=rows)


# ── Digit frequency analysis ──────────────────────────────────────────────────

@router.get("/frequency", response_model=AnalyticsFrequencyResponse)
def digit_frequency(days: int = Query(default=365, ge=30)):
    """
    Count how often each digit (0–9) appears in each position (0–5)
    across all draws in the last N days.
    """
    db = _db()
    sql = """
        SELECT lottery_result
        FROM lottery_results
        WHERE make_date(year, month, date) >= CURRENT_DATE - INTERVAL '%s days'
          AND length(lottery_result) = 6
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (days,))
                results = [row[0] for row in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    total_draws = len(results)
    if total_draws == 0:
        return AnalyticsFrequencyResponse(period_days=days, total_draws=0, digit_frequencies=[])

    # Build position → digit → count matrix
    position_counts: list[Counter] = [Counter() for _ in range(6)]
    for result in results:
        r = str(result).zfill(6)
        for pos, ch in enumerate(r):
            position_counts[pos][int(ch)] += 1

    freqs: list[DigitFrequency] = []
    for pos in range(6):
        for digit in range(10):
            count = position_counts[pos][digit]
            freqs.append(DigitFrequency(
                digit=digit,
                position=pos,
                count=count,
                frequency_pct=round(count / total_draws * 100, 2),
            ))

    return AnalyticsFrequencyResponse(
        period_days=days,
        total_draws=total_draws,
        digit_frequencies=freqs,
    )


# ── Hot / Cold numbers ────────────────────────────────────────────────────────

@router.get("/hot-cold", response_model=AnalyticsHotColdResponse)
def hot_cold(days: int = Query(default=180, ge=30)):
    """
    Identify the most (hot) and least (cold) frequent last-two-digit values
    and their associated animals in the last N days.
    """
    db = _db()
    sql = """
        SELECT lottery_result,
               make_date(year, month, date)::text AS draw_date
        FROM lottery_results
        WHERE make_date(year, month, date) >= CURRENT_DATE - INTERVAL '%s days'
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (days,))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    from animal_number_predictor import ANIMAL_MAPPING, get_animal_by_last_two_digits  # noqa

    last_two_counter: Counter = Counter()
    animal_counter: Counter = Counter()
    last_seen: dict[str, str] = {}

    for r in rows:
        result = str(r["lottery_result"]).zfill(6)
        try:
            last_two = int(result[-2:])
        except ValueError:
            continue
        key = f"{last_two:02d}"
        last_two_counter[key] += 1
        if key not in last_seen or r["draw_date"] > last_seen[key]:
            last_seen[key] = r["draw_date"]

        animal_id = get_animal_by_last_two_digits(last_two)
        if animal_id:
            animal_counter[animal_id] += 1

    total = sum(last_two_counter.values()) or 1

    def _make_item(val: str, count: int, rank: int, hot_threshold: int) -> HotColdNumber:
        if count >= hot_threshold:
            status = "hot"
        elif count == 0:
            status = "cold"
        else:
            status = "warm"
        return HotColdNumber(
            value=val,
            count=count,
            last_seen=last_seen.get(val),
            status=status,
        )

    all_values = sorted(last_two_counter.items(), key=lambda x: x[1], reverse=True)
    threshold = (total / 100) * 1.5  # 1.5 % above expected uniform frequency

    hot_list  = [_make_item(v, c, i, int(threshold)) for i, (v, c) in enumerate(all_values[:10])]
    cold_list = [_make_item(v, c, i, int(threshold)) for i, (v, c) in enumerate(all_values[-10:])]

    # Animal hot/cold
    hot_animals = [
        {
            "animal_id": aid,
            "animal_name": ANIMAL_MAPPING.get(aid, {}).get("name", ""),
            "animal_lao":  ANIMAL_MAPPING.get(aid, {}).get("lao_name", ""),
            "animal_thai": ANIMAL_MAPPING.get(aid, {}).get("thai_name", ""),
            "count": cnt,
        }
        for aid, cnt in animal_counter.most_common(5)
    ]
    cold_animals = [
        {
            "animal_id": aid,
            "animal_name": ANIMAL_MAPPING.get(aid, {}).get("name", ""),
            "animal_lao":  ANIMAL_MAPPING.get(aid, {}).get("lao_name", ""),
            "animal_thai": ANIMAL_MAPPING.get(aid, {}).get("thai_name", ""),
            "count": cnt,
        }
        for aid, cnt in animal_counter.most_common()[:-6:-1]
    ]

    return AnalyticsHotColdResponse(
        period_days=days,
        hot_numbers=hot_list,
        cold_numbers=cold_list,
        hot_animals=hot_animals,
        cold_animals=cold_animals,
    )


# ── Model performance over time ───────────────────────────────────────────────

@router.get("/performance", response_model=AnalyticsPerformanceResponse)
def model_performance(
    model_type: str = Query(default="six_digit"),
    days: int = Query(default=90, ge=7),
):
    """Return model accuracy data points for charting."""
    db = _db()
    sql = """
        SELECT date::text, accuracy_rate, total_predictions, exact_matches
        FROM model_performance
        WHERE model_type = %s
          AND date >= CURRENT_DATE - INTERVAL '%s days'
        ORDER BY date
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (model_type, days))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    points = [
        PerformancePoint(
            date=r["date"],
            accuracy_rate=float(r["accuracy_rate"] or 0),
            total_predictions=r["total_predictions"] or 0,
            exact_matches=r["exact_matches"] or 0,
        )
        for r in rows
    ]
    overall = (
        round(sum(p.accuracy_rate for p in points) / len(points), 2) if points else 0.0
    )

    return AnalyticsPerformanceResponse(
        model_type=model_type,
        period_days=days,
        overall_accuracy=overall,
        data_points=points,
    )


# ── Day-of-week patterns ──────────────────────────────────────────────────────

@router.get("/day-patterns")
def day_patterns(days: int = Query(default=365, ge=30)):
    """Return average result and draw count per day of week (Monday/Wednesday/Friday)."""
    db = _db()
    sql = """
        SELECT day,
               COUNT(*) AS total_draws,
               AVG(lottery_result::BIGINT) AS avg_result
        FROM lottery_results
        WHERE make_date(year, month, date) >= CURRENT_DATE - INTERVAL '%s days'
          AND lottery_result ~ '^[0-9]+$'
        GROUP BY day
        ORDER BY total_draws DESC
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (days,))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    for r in rows:
        r["avg_result"] = round(float(r["avg_result"] or 0), 2)

    return {"period_days": days, "patterns": rows}
