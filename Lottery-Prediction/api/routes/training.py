"""
/api/training — Stage 4 (train) + Stage 5 (evaluate) + Stage 6 (improve) + stop.
"""

from __future__ import annotations

import os
import sys
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query

_HERE   = os.path.dirname(__file__)
_ROOT   = os.path.abspath(os.path.join(_HERE, "..", ".."))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

import numpy as np

from api.core.evaluation import (
    ANIMAL_CHANCE_MAX, ANIMAL_OF, LAST2_CHANCE, compare_with_luck, last2, score,
)
from api.core.state import app_state
from api.models.schemas import (
    TrainRequest, TrainingStatusResponse, ModelInfoResponse, MessageResponse,
)

router = APIRouter(prefix="/training", tags=["Training"])


# ── helpers ───────────────────────────────────────────────────────────────────

MODEL_TYPES = ("six_digit", "animal", "hybrid", "darts")


def _check_model_type(model_type: str) -> None:
    if model_type not in MODEL_TYPES:
        raise HTTPException(status_code=400, detail=f"model_type must be one of {MODEL_TYPES}")


def _to_status(model_type: str) -> TrainingStatusResponse:
    return TrainingStatusResponse(**app_state.training_status[model_type])


# ── POST /start ───────────────────────────────────────────────────────────────

@router.post("/start", response_model=MessageResponse)
def start_training(body: TrainRequest):
    """
    Stage 4 — Launch background model training.
    - model_type "six_digit" or "animal" → trains the 4-layer BiLSTM model.
    - model_type "hybrid" → trains the ARIMA+LSTM hybrid model.
    - model_type "darts" → trains the Darts LightGBM model (seconds; epochs are ignored).
    Returns immediately; poll /status for live progress.
    """
    # Resolve model type: animal → six_digit (single-model arch)
    _check_model_type(body.model_type)
    model_type = "six_digit" if body.model_type == "animal" else body.model_type
    if model_type == "darts" and not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")

    if app_state.is_training_dead(model_type):
        app_state.reset_dead_training(model_type)

    ok = app_state.start_training(
        model_type=model_type,
        epochs=6 if model_type == "darts" else body.epochs,
        batch_size=body.batch_size,
        learning_rate=body.learning_rate,
    )
    if not ok:
        raise HTTPException(
            status_code=409,
            detail=f"{model_type} training already in progress."
        )

    if model_type == "darts":
        return MessageResponse(message="Darts LightGBM training started. It takes a few seconds.")

    label = "Hybrid ARIMA+LSTM" if model_type == "hybrid" else "BiLSTM 6-digit"
    return MessageResponse(
        message=(
            f"{label} training started: {body.epochs} epochs, "
            f"batch={body.batch_size}, lr={body.learning_rate}. "
            f"Poll /api/training/status?model_type={model_type} for live progress."
        )
    )


# ── GET /status ───────────────────────────────────────────────────────────────

@router.get("/status", response_model=TrainingStatusResponse)
def training_status(model_type: str = "six_digit"):
    """Poll live training progress including loss, val_loss, and epoch count."""
    _check_model_type(model_type)
    # Auto-fix stuck flag when thread has died
    if app_state.is_training_dead(model_type):
        app_state.reset_dead_training(model_type)
    return _to_status(model_type)


# ── POST /stop ────────────────────────────────────────────────────────────────

@router.post("/stop")
def stop_training(model_type: str = "six_digit"):
    """
    Signal the background training thread to stop after the current epoch.
    The model weights up to that point are saved automatically.
    """
    _check_model_type(model_type)
    if app_state.is_training_dead(model_type):
        app_state.reset_dead_training(model_type)
        return {"message": "Training thread had already exited. Status reset.", "stopped": True}
    stopped = app_state.stop_training(model_type)
    if not stopped:
        return {"message": "No training is currently running.", "stopped": False}
    return {
        "message": (
            "Stop signal sent. Training will halt after the current epoch "
            "and save the model automatically."
        ),
        "stopped": True,
    }


# ── GET /model-info ───────────────────────────────────────────────────────────

@router.get("/model-info", response_model=ModelInfoResponse)
def model_info():
    """Return training status for all models."""
    return ModelInfoResponse(
        six_digit=TrainingStatusResponse(**app_state.training_status["six_digit"]),
        animal=TrainingStatusResponse(**app_state.training_status["animal"]),
        hybrid=TrainingStatusResponse(**app_state.training_status["hybrid"]),
        darts=TrainingStatusResponse(**app_state.training_status["darts"]),
    )


# ── GET /evaluate — Stage 5 ───────────────────────────────────────────────────

@router.get("/evaluate")
def evaluate_model(
    draws: int = Query(default=30, ge=1, le=99999, description="Number of recent draws to backtest"),
    model_type: str = Query(default="six_digit", description="'six_digit', 'hybrid' or 'darts'"),
):
    """
    Stage 5 — Backtest a trained model, one real prediction per draw.

    Each draw is predicted only from the draws before it, and the score is shown
    beside what pure luck gives. `unseen` counts only the draws the model was
    never trained on, which is the fair test.
    """
    _check_model_type(model_type)
    model_type = "six_digit" if model_type == "animal" else model_type
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    if not app_state.training_status[model_type].get("is_trained"):
        raise HTTPException(status_code=400, detail="Model not trained yet. Train first.")

    try:
        r = app_state.evaluate(model_type, draws)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Evaluation failed: {exc}")

    n = r["samples"]
    details = [
        {
            "date":         r["dates"][i],
            "actual":       r["actual"][i],
            "predicted":    r["pred"][i],
            "animal_match": r["animal_match"][i],
            "last2_match":  r["last2_match"][i],
            "exact_match":  r["exact_match"][i],
        }
        for i in range(n - 1, max(-1, n - 11), -1)     # newest first
    ]
    return {
        "stage":          5,
        "label":          "Model Evaluation",
        "model_type":     model_type,
        "samples":        n,
        "animal_acc_pct": r["animal"]["acc_pct"],
        "exact_acc_pct":  round(r["exact_hits"] / n * 100, 1),
        "animal_hits":    r["animal"]["hits"],
        "exact_hits":     r["exact_hits"],
        "animal":         r["animal"],
        "last2":          r["last2"],
        "unseen":         {k: r["unseen"][k] for k in ("samples", "animal", "last2")},
        "fit_through":    r["fit_through"],
        "details":        details,
    }


# ── GET /compare ──────────────────────────────────────────────────────────────

@router.get("/compare")
def compare_models(draws: int = Query(default=300, ge=30, le=1000)):
    """
    Compare every model with pure luck on the same recent draws.
    Frequency, Markov and Darts only ever use draws before the one they predict.
    """
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")

    dates, digits = app_state.fetch_draws()
    start = max(110, len(digits) - draws)
    if len(digits) - start < 30:
        raise HTTPException(status_code=400, detail=f"Need at least 140 draws, found {len(digits)}.")
    actual = digits[start:]
    n      = len(actual)

    def row(name: str, animal_hits: int, last2_hits: int, chance: float, note: str = "") -> dict:
        return {
            "model":  name,
            "animal": compare_with_luck(animal_hits, n, chance),
            "last2":  compare_with_luck(last2_hits, n, LAST2_CHANCE),
            "note":   note,
        }

    def from_probabilities(name: str, tens: np.ndarray, units: np.ndarray, note: str = "") -> dict:
        joint   = (tens[:, :, None] * units[:, None, :]).reshape(n, 100)
        animals = np.unique(ANIMAL_OF)
        weight  = np.stack([joint[:, ANIMAL_OF == a].sum(axis=1) for a in animals], axis=1)
        best    = animals[weight.argmax(axis=1)]
        chance  = float(np.mean([(ANIMAL_OF == a).sum() / 100 for a in best]))
        truth   = last2(actual)
        return row(name, int((best == ANIMAL_OF[truth]).sum()),
                   int((joint.argmax(axis=1) == truth).sum()), chance, note)

    def frequency(pos: int) -> np.ndarray:
        return np.array([(np.bincount(digits[:i, pos], minlength=10) + 1) / (i + 10)
                         for i in range(start, len(digits))])

    def markov(pos: int) -> np.ndarray:
        out = []
        for i in range(start, len(digits)):
            table = np.ones((10, 10))
            np.add.at(table, (digits[: i - 1, pos], digits[1:i, pos]), 1)
            line = table[digits[i - 1, pos]]
            out.append(line / line.sum())
        return np.array(out)

    models, errors = [], []
    models.append(from_probabilities("Frequency (hot numbers)", frequency(4), frequency(5)))
    models.append(from_probabilities("Markov chain", markov(4), markov(5)))
    try:
        p = app_state.darts_predictor.walk_forward(digits, start, positions=(4, 5))
        models.append(from_probabilities("Darts LightGBM", p[4], p[5]))
    except Exception as exc:
        errors.append(f"Darts LightGBM: {exc}")

    for name, key, predictor in (
        ("BiLSTM", "six_digit", app_state.mwf_predictor),
        ("Hybrid ARIMA+LSTM", "hybrid", app_state.hybrid_predictor),
    ):
        if not app_state.training_status[key].get("is_trained"):
            continue
        try:
            s = score(predictor.predict_history(digits, start), actual)
            fit = app_state._read_meta().get(key, {}).get("fit_through")
            seen = sum(1 for d in dates[start:] if not fit or d <= fit)
            models.append({
                "model": name, "animal": s["animal"], "last2": s["last2"],
                "note": f"{seen} of these draws were in its training data" if seen else "",
            })
        except Exception as exc:
            errors.append(f"{name}: {exc}")

    return {
        "samples":   n,
        "from_date": dates[start],
        "to_date":   dates[-1],
        "luck": {
            key: {k: v for k, v in compare_with_luck(0, n, chance).items() if k.startswith("luck_")}
            for key, chance in (("animal", ANIMAL_CHANCE_MAX), ("last2", LAST2_CHANCE))
        },
        "models": models,
        "errors": errors,
    }


# ── GET /improvement — Stage 6 ────────────────────────────────────────────────

@router.get("/improvement")
def improvement_advice():
    """
    Stage 6 — System health score 0-100: is the data fresh, is a model loaded, is
    there enough feedback? Prediction hits are compared with luck but do not change
    the score, because a random draw cannot be predicted better than luck.
    """
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")

    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor() as cur:
                # Overall feedback counts
                cur.execute("SELECT COUNT(*) FROM prediction_feedback")
                total_fb = cur.fetchone()[0]

                cur.execute("""
                    SELECT feedback_type, COUNT(*) as cnt
                    FROM prediction_feedback
                    GROUP BY feedback_type
                """)
                fb_counts = {r[0]: r[1] for r in cur.fetchall()}

                # Recent accuracy (last 20 feedbacks)
                cur.execute("""
                    SELECT feedback_type FROM prediction_feedback
                    ORDER BY created_at DESC LIMIT 20
                """)
                recent_fb = [r[0] for r in cur.fetchall()]

                # Total training rows
                cur.execute("SELECT COUNT(*) FROM lottery_results WHERE LENGTH(lottery_result) = 6")
                total_rows = cur.fetchone()[0]

                # Latest draw date
                cur.execute("""
                    SELECT year, month, date FROM lottery_results
                    ORDER BY year DESC, month DESC, date DESC LIMIT 1
                """)
                ld = cur.fetchone()
                latest_draw = f"{ld[0]}-{str(ld[1]).zfill(2)}-{str(ld[2]).zfill(2)}" if ld else None
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB error: {exc}")

    # ── Score calculation ─────────────────────────────────────────────────────
    # "nearly" means the last 2 digits of a 6-digit prediction matched
    HIT_TYPES = ("exact", "nearly", "animal_match")
    hits = sum(fb_counts.get(t, 0) for t in HIT_TYPES)

    feedback_acc = round(hits / total_fb * 100, 1) if total_fb > 0 else None
    recent_hits  = sum(1 for f in recent_fb if f in HIT_TYPES)
    recent_acc   = round(recent_hits / len(recent_fb) * 100, 1) if recent_fb else None

    days_old = (date.today() - date(*ld)).days if ld else None
    fresh    = 40 if days_old is not None and days_old <= 5 else 20 if days_old is not None and days_old <= 14 else 0
    volume   = 15 if total_rows >= 200 else 5 if total_rows >= 50 else 0
    loaded   = 25 if any(app_state.training_status[m].get("is_trained") for m in ("six_digit", "hybrid", "darts")) else 0
    feedback = 20 if total_fb >= 10 else 10 if total_fb > 0 else 0
    score    = float(fresh + volume + loaded + feedback)

    # ── Recommendations ───────────────────────────────────────────────────────
    recommendations: list = []
    actions: list = []

    if fresh < 40:
        recommendations.append(
            f"The newest draw is {days_old} days old." if days_old is not None else "No draws in the database.")
        actions.append("Add the missing draws on the Results page.")
    if not loaded:
        recommendations.append("No trained model is loaded.")
        actions.append("Train the Darts model on the Training page (takes seconds).")
    if total_fb < 10:
        recommendations.append(f"Only {total_fb} feedback entries. More are needed for a fair comparison with luck.")
        actions.append("Save the official result after each draw so predictions are scored.")
    if total_fb >= 10:
        luck = app_state.feedback_vs_luck()
        recommendations.append(
            f"{luck['hits']} hits in {luck['samples']} different picks. Luck alone gives about {luck['luck_hits']} "
            f"(normal range {luck['luck_low']}–{luck['luck_high']}).")
    recommendations.append("Low accuracy is not a reason to retrain: 1% on 2 digits and up to 3% on animals is what luck gives.")

    app_state.training_status["six_digit"]["improvement_score"] = score

    return {
        "stage":            6,
        "label":            "Model Improvement",
        "improvement_score": score,
        "total_feedback":   total_fb,
        "feedback_acc_pct": feedback_acc,
        "recent_acc_pct":   recent_acc,
        "total_data_rows":  total_rows,
        "latest_draw":      latest_draw,
        "recommendations":  recommendations if recommendations else ["No issues detected."],
        "actions":          actions if actions else ["Keep submitting feedback after each draw."],
    }
