"""
/api/feedback — Submit feedback and retrieve learning stats.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from psycopg2.extras import RealDictCursor

from api.core.state import app_state
from api.models.schemas import (
    FeedbackCreate,
    FeedbackOut,
    FeedbackListResponse,
    FeedbackStatsResponse,
    MessageResponse,
)

router = APIRouter(prefix="/feedback", tags=["Feedback"])

VALID_SIX_DIGIT  = {"exact", "nearly", "failed"}
VALID_ANIMAL     = {"exact", "animal_match", "miss"}


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


# ── Submit feedback ───────────────────────────────────────────────────────────

@router.post("", response_model=MessageResponse, status_code=201)
def submit_feedback(body: FeedbackCreate):
    """
    Record feedback for a prediction after the real draw is known.

    For **6-digit** predictions use: `exact` | `nearly` | `failed`
    For **animal** predictions use: `exact` | `animal_match` | `miss`
    """
    db = _db()

    # Validate feedback_type
    if body.feedback_type not in VALID_SIX_DIGIT | VALID_ANIMAL:
        raise HTTPException(
            status_code=400,
            detail=f"feedback_type must be one of {VALID_SIX_DIGIT | VALID_ANIMAL}",
        )

    # Determine the prediction type so we can also trigger in-memory adaptation
    with db.get_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                "SELECT prediction_type, predicted_value, animal_id FROM predictions WHERE id = %s",
                (body.prediction_id,),
            )
            row = cur.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Prediction not found")

    pred_type = row["prediction_type"]

    # Persist to DB
    fid = db.save_feedback(
        prediction_id=body.prediction_id,
        actual_result=body.actual_result,
        actual_date=str(body.actual_date),
        feedback_type=body.feedback_type,
        match_quality=body.match_quality or body.feedback_type,
        learning_rate=app_state.animal_predictor.learning_rate
        if pred_type == "animal"
        else 0.0001,
    )

    if not fid:
        raise HTTPException(status_code=500, detail="Failed to save feedback")

    # Trigger in-memory adaptive learning for animal model
    if pred_type == "animal" and app_state.training_status["animal"]["is_trained"]:
        try:
            actual_last_two = int(body.actual_result[-2:]) if len(body.actual_result) >= 2 else 0
            prediction_dict = {
                "last_two_digits": row["animal_id"],   # proxy; real value from DB
                "animal_id": row["animal_id"],
            }
            fb_map = {"exact": "exact", "animal_match": "animal_match", "miss": "miss"}
            app_state.animal_predictor.record_feedback(
                prediction=prediction_dict,
                actual_last_two_digits=actual_last_two,
                feedback_type=fb_map.get(body.feedback_type, "miss"),
            )
        except Exception:
            pass  # learning failure is non-fatal

    return MessageResponse(message=f"Feedback recorded (id={fid})")


# ── List feedback ─────────────────────────────────────────────────────────────

@router.get("", response_model=FeedbackListResponse)
def list_feedback(limit: int = Query(default=50, ge=1, le=500)):
    """Return recent feedback entries."""
    db = _db()
    sql = """
        SELECT id, prediction_id, actual_result, actual_date,
               feedback_type, match_quality, learning_rate, created_at
        FROM prediction_feedback
        ORDER BY created_at DESC
        LIMIT %s
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (limit,))
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    items = [FeedbackOut(**r) for r in rows]
    return FeedbackListResponse(total=len(items), feedbacks=items)


# ── Feedback stats ────────────────────────────────────────────────────────────

@router.get("/stats", response_model=FeedbackStatsResponse)
def feedback_stats():
    """Aggregate accuracy metrics across all feedback."""
    db = _db()
    sql = """
        SELECT
            COUNT(*)                                                 AS total,
            SUM(CASE WHEN feedback_type = 'exact'        THEN 1 ELSE 0 END) AS exact,
            SUM(CASE WHEN feedback_type = 'animal_match' THEN 1 ELSE 0 END) AS animal,
            SUM(CASE WHEN feedback_type IN ('nearly','partial') THEN 1 ELSE 0 END) AS partial,
            SUM(CASE WHEN feedback_type IN ('failed','miss') THEN 1 ELSE 0 END)    AS miss
        FROM prediction_feedback
    """
    try:
        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql)
                row = dict(cur.fetchone())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    total = row["total"] or 0
    exact = row["exact"] or 0
    animal = row["animal"] or 0
    partial = row["partial"] or 0
    miss = row["miss"] or 0
    accuracy = round(((exact + animal) / total * 100) if total > 0 else 0.0, 2)

    return FeedbackStatsResponse(
        total_feedbacks=total,
        exact_matches=exact,
        animal_matches=animal,
        partial_matches=partial,
        misses=miss,
        accuracy_rate=accuracy,
        current_learning_rate=app_state.animal_predictor.learning_rate,
    )
