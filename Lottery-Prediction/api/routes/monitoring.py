"""
/api/monitoring — Post-deployment monitoring & continuous learning.

Endpoints:
  GET  /api/monitoring/drift          — Evidently AI drift report (last 30 draws vs baseline)
  GET  /api/monitoring/checklist      — Weekly health checklist with pass/fail per item
  GET  /api/monitoring/accuracy-trend — Rolling animal-match % over last N draws
  POST /api/monitoring/fine-tune      — Incremental model update (50–100 epochs, low LR)
"""

from __future__ import annotations

import os
import sys
import threading
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

_HERE   = os.path.dirname(__file__)
_ROOT   = os.path.abspath(os.path.join(_HERE, "..", ".."))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from animal_number_predictor import get_animal_by_last_two_digits
from api.core.state import app_state

router = APIRouter(prefix="/monitoring", tags=["Monitoring"])


# ── Pydantic response models ──────────────────────────────────────────────────

class FeatureDrift(BaseModel):
    feature: str          # e.g. "digit_0" … "digit_5"
    position: int
    reference_mean: float
    current_mean: float
    drift_score: float    # p-value or normalised distance; lower = more drift
    drifted: bool         # True when drift detected


class DriftReportResponse(BaseModel):
    generated_at: str
    reference_rows: int
    current_rows: int
    dataset_drift: bool          # True if majority of features drifted
    drifted_features: int
    total_features: int
    features: List[FeatureDrift]
    recommendation: str
    evidently_available: bool


class ChecklistItem(BaseModel):
    id: str
    label: str
    status: str           # 'pass' | 'warn' | 'fail' | 'unknown'
    value: Optional[str]  # human-readable current value
    detail: str


class ChecklistResponse(BaseModel):
    generated_at: str
    overall: str          # 'healthy' | 'warning' | 'critical'
    items: List[ChecklistItem]


class AccuracyPoint(BaseModel):
    draw_index: int
    draw_date: Optional[str]
    lottery_result: str
    animal_match: bool
    rolling_animal_acc: float   # % over last window draws


class AccuracyTrendResponse(BaseModel):
    window: int
    total_draws: int
    overall_animal_acc: float
    luck_animal_acc: float       # % that pure luck gives for the same predictions
    verdict: str
    points: List[AccuracyPoint]


class FineTuneRequest(BaseModel):
    epochs: int   = Field(default=50, ge=10, le=200)
    learning_rate: float = Field(default=0.00001, ge=1e-7, le=1e-3)


class FineTuneResponse(BaseModel):
    message: str
    epochs: int
    learning_rate: float
    started_at: str


# ── helpers ───────────────────────────────────────────────────────────────────

def _require_db():
    if not app_state.db_connected:
        raise HTTPException(503, "Database not connected")


def _fetch_recent_draws(n: int):
    with app_state.db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT year, month, date, day, lottery_result
                FROM lottery_results
                WHERE LENGTH(lottery_result) = 6
                ORDER BY year DESC, month DESC, date DESC
                LIMIT %s
            """, (n,))
            return cur.fetchall()


def _fetch_all_draws():
    with app_state.db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT year, month, date, day, lottery_result
                FROM lottery_results
                WHERE LENGTH(lottery_result) = 6
                ORDER BY year, month, date
            """)
            return cur.fetchall()


def _last_two_to_animal(last_two: int) -> int:
    """Animal id for a draw's last 2 digits (same table as the rest of the app)."""
    return get_animal_by_last_two_digits(last_two)


def _get_latest_prediction_animal() -> Optional[int]:
    """Return the animal_id from the most recent saved six_digit prediction."""
    if not app_state.db_connected:
        return None
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT predicted_value FROM predictions
                    WHERE prediction_type = 'six_digit'
                    ORDER BY prediction_date DESC LIMIT 1
                """)
                row = cur.fetchone()
                if row:
                    return _last_two_to_animal(int(row[0][-2:]))
    except Exception:
        pass
    return None


# ── GET /api/monitoring/drift ─────────────────────────────────────────────────

@router.get("/drift", response_model=DriftReportResponse)
def drift_report(current_n: int = 30):
    """
    Run an Evidently AI data drift report comparing the full historical
    training baseline against the most recent `current_n` draws.
    Falls back to a simple scipy KS-test when Evidently is not installed.
    """
    _require_db()

    all_rows    = _fetch_all_draws()
    recent_rows = _fetch_recent_draws(current_n)

    if len(all_rows) < current_n + 10:
        raise HTTPException(400, f"Need at least {current_n + 10} draws in DB.")

    import pandas as pd
    import numpy as np

    cols = ["year", "month", "date", "day", "lottery_result"]

    def rows_to_digit_df(rows):
        records = []
        for r in rows:
            res = str(r[4]).zfill(6)
            records.append({f"digit_{i}": int(res[i]) for i in range(6)})
        return pd.DataFrame(records)

    ref_df = rows_to_digit_df(all_rows[:-current_n])   # baseline = all except latest N
    cur_df = rows_to_digit_df(recent_rows)

    features: List[FeatureDrift] = []
    evidently_available = False

    # ── Try Evidently first ───────────────────────────────────────────────────
    try:
        from evidently.report import Report
        from evidently.metric_preset import DataDriftPreset

        report = Report(metrics=[DataDriftPreset()])
        report.run(reference_data=ref_df, current_data=cur_df)
        result = report.as_dict()

        metrics = result.get("metrics", [])
        dataset_drift = False
        drifted_count = 0

        for m in metrics:
            mtype = m.get("metric", "")
            mresult = m.get("result", {})

            if "DatasetDriftMetric" in mtype:
                dataset_drift = mresult.get("dataset_drift", False)
                drifted_count = mresult.get("number_of_drifted_columns", 0)

            elif "ColumnDriftMetric" in mtype:
                col = mresult.get("column_name", "")
                pos = int(col.replace("digit_", "")) if col.startswith("digit_") else -1
                features.append(FeatureDrift(
                    feature=col,
                    position=pos,
                    reference_mean=round(float(ref_df[col].mean()), 4),
                    current_mean=round(float(cur_df[col].mean()), 4),
                    drift_score=round(float(mresult.get("drift_score", 1.0)), 4),
                    drifted=mresult.get("drift_detected", False),
                ))

        evidently_available = True

    except ImportError:
        # ── Fallback: scipy KS test ───────────────────────────────────────────
        from scipy import stats
        dataset_drift = False
        drifted_count = 0
        for i in range(6):
            col = f"digit_{i}"
            stat, pval = stats.ks_2samp(ref_df[col].values, cur_df[col].values)
            drifted = pval < 0.05
            if drifted:
                drifted_count += 1
            features.append(FeatureDrift(
                feature=col,
                position=i,
                reference_mean=round(float(ref_df[col].mean()), 4),
                current_mean=round(float(cur_df[col].mean()), 4),
                drift_score=round(float(pval), 4),
                drifted=drifted,
            ))
        dataset_drift = drifted_count >= 2

    except Exception as exc:
        raise HTTPException(500, f"Drift analysis failed: {exc}")

    # ── Recommendation ────────────────────────────────────────────────────────
    if drifted_count == 0:
        rec = "No drift detected — model is still aligned with recent draws. Continue monitoring."
    elif drifted_count == 1:
        rec = "Minor drift on 1 feature. Watch for 1–2 more weeks before retraining."
    elif drifted_count <= 3:
        rec = f"Moderate drift on {drifted_count} digit positions. Schedule retraining within the next draw cycle."
    else:
        rec = f"Significant drift on {drifted_count}/6 digit positions. Retrain immediately using the Training page."

    return DriftReportResponse(
        generated_at=datetime.utcnow().isoformat(),
        reference_rows=len(ref_df),
        current_rows=len(cur_df),
        dataset_drift=dataset_drift,
        drifted_features=drifted_count,
        total_features=6,
        features=sorted(features, key=lambda f: f.position),
        recommendation=rec,
        evidently_available=evidently_available,
    )


# ── GET /api/monitoring/checklist ─────────────────────────────────────────────

@router.get("/checklist", response_model=ChecklistResponse)
def weekly_checklist():
    """Return the 5-item weekly monitoring checklist with live pass/fail status."""
    _require_db()

    items: List[ChecklistItem] = []
    fail_count = warn_count = 0

    # ── 1. Feedback hits compared with luck ───────────────────────────────────
    try:
        r = app_state.feedback_vs_luck()
        if r["samples"] < 10:
            status, val, detail = "unknown", f"{r['samples']} picks", "Need at least 10 scored picks"
        else:
            val = f"{r['acc_pct']}% (luck {r['luck_pct']}%)"
            if r["verdict"] == "below_luck":
                status, detail = "warn", "Fewer hits than luck gives. Check that results and feedback are saved correctly."
                warn_count += 1
            else:
                status = "pass"
                detail = f"{r['hits']} hits in {r['samples']} different picks. Luck gives {r['luck_low']}–{r['luck_high']}."
    except Exception as e:
        status, val, detail = "unknown", "Error", str(e)

    items.append(ChecklistItem(id="health_score", label="Feedback hits are not below luck",
                               status=status, value=val, detail=detail))

    # ── 2. Backtest compared with luck ────────────────────────────────────────
    try:
        st  = app_state.training_status["six_digit"]
        acc = st.get("eval_animal_acc")
        if acc is None:
            status, val, detail = "unknown", "Not evaluated", "Run evaluation on Training page first"
        else:
            val = f"{acc}% (luck {st.get('eval_animal_luck')}%)"
            if st.get("eval_verdict") == "below_luck":
                status, detail = "warn", "Below luck. Check the draw data for errors."
                warn_count += 1
            elif st.get("eval_verdict") == "above_luck":
                status, detail = "pass", "Above luck. Check for duplicate draws, then confirm on new draws."
            else:
                status, detail = "pass", "Same as luck, which is normal for a random draw. No retraining needed."
    except Exception as e:
        status, val, detail = "unknown", "Error", str(e)

    items.append(ChecklistItem(id="animal_acc", label="Animal accuracy is not below luck",
                               status=status, value=val, detail=detail))

    # ── 3. Recent miss streak ─────────────────────────────────────────────────
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT feedback_type FROM prediction_feedback
                    ORDER BY created_at DESC LIMIT 1000
                """)
                recent_fb = [r[0] for r in cur.fetchall()]

        consecutive_miss = 0
        for fb in recent_fb:
            if fb not in ("failed", "miss"):
                break
            consecutive_miss += 1

        # At a 1% chance per prediction, luck gives 459+ misses in a row 1% of the time
        if not recent_fb:
            status, val, detail = "unknown", "No feedback", "Submit feedback after each draw result"
        elif consecutive_miss >= 459:
            status, val, detail = "warn", f"{consecutive_miss} in a row", \
                "Longer than luck normally gives. Check that results are saved correctly."
            warn_count += 1
        else:
            status, val, detail = "pass", f"{consecutive_miss} in a row", \
                "Normal. A 2-digit pick misses 99 times out of 100."
    except Exception as e:
        status, val, detail = "unknown", "Error", str(e)

    items.append(ChecklistItem(id="miss_streak", label="Miss streak is within normal luck",
                               status=status, value=val, detail=detail))

    # ── 4. Drift check ────────────────────────────────────────────────────────
    try:
        all_rows = _fetch_all_draws()
        if len(all_rows) < 40:
            status, val, detail = "unknown", "< 40 draws", "Need at least 40 draws for drift analysis"
        else:
            import pandas as pd
            from scipy import stats

            def to_df(rows):
                recs = []
                for r in rows:
                    res = str(r[4]).zfill(6)
                    recs.append({f"digit_{i}": int(res[i]) for i in range(6)})
                return pd.DataFrame(recs)

            ref_df = to_df(all_rows[:-30])
            cur_df = to_df(all_rows[-30:])
            drifted = sum(
                1 for i in range(6)
                if stats.ks_2samp(ref_df[f"digit_{i}"].values, cur_df[f"digit_{i}"].values)[1] < 0.05
            )

            if drifted == 0:
                status, val, detail = "pass", "No drift", "Input feature distribution is stable"
            elif drifted == 1:
                status, val, detail = "warn", f"{drifted}/6 features", "Minor drift detected — watch for one more cycle"
                warn_count += 1
            else:
                status, val, detail = "fail", f"{drifted}/6 features", \
                    f"Drift on {drifted} digit positions — run full drift report and retrain"
                fail_count += 1
    except Exception as e:
        status, val, detail = "unknown", "Error", str(e)

    items.append(ChecklistItem(id="drift", label="No significant data drift (< 2 features)",
                               status=status, value=val, detail=detail))

    # ── 5. Model trained & recent ─────────────────────────────────────────────
    try:
        is_trained  = app_state.training_status["six_digit"].get("is_trained", False)
        finished_at = app_state.training_status["six_digit"].get("finished_at")

        if not is_trained:
            status, val, detail = "fail", "Not trained", "Train the model on the Training page"
            fail_count += 1
        elif finished_at:
            try:
                fin = datetime.fromisoformat(finished_at)
                age_days = (datetime.utcnow() - fin).days
                if age_days <= 30:
                    status, val, detail = "pass", f"Trained {age_days}d ago", "Model is fresh (≤ 30 days)"
                elif age_days <= 60:
                    status, val, detail = "warn", f"Trained {age_days}d ago", \
                        "Model is 30–60 days old — consider retraining this month"
                    warn_count += 1
                else:
                    status, val, detail = "fail", f"Trained {age_days}d ago", \
                        "Model is > 60 days old — retrain recommended"
                    fail_count += 1
            except Exception:
                status, val, detail = "pass", "Trained", "Model loaded and ready"
        else:
            status, val, detail = "pass", "Trained", "Model loaded from saved weights"
    except Exception as e:
        status, val, detail = "unknown", "Error", str(e)

    items.append(ChecklistItem(id="model_age", label="Model trained and up to date (≤ 30 days)",
                               status=status, value=val, detail=detail))

    # ── Overall ───────────────────────────────────────────────────────────────
    if fail_count > 0:
        overall = "critical"
    elif warn_count > 0:
        overall = "warning"
    else:
        overall = "healthy"

    return ChecklistResponse(
        generated_at=datetime.utcnow().isoformat(),
        overall=overall,
        items=items,
    )


# ── GET /api/monitoring/accuracy-trend ───────────────────────────────────────

@router.get("/accuracy-trend", response_model=AccuracyTrendResponse)
def accuracy_trend(draws: int = 60, window: int = 10):
    """
    Rolling animal-match accuracy. Each draw gets its own prediction, made only from
    the draws before it. Each point is the % correct over the last `window` draws.
    """
    _require_db()

    if not app_state.training_status["six_digit"].get("is_trained"):
        raise HTTPException(400, "Model not trained yet — cannot compute accuracy trend.")

    try:
        result = app_state.evaluate("six_digit", draws)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    if result["samples"] < window + 1:
        raise HTTPException(400, f"Need at least {window + 1} draws. Only {result['samples']} available.")

    points: List[AccuracyPoint] = []
    matches = result["animal_match"]
    for i, match in enumerate(matches):
        recent = matches[max(0, i + 1 - window): i + 1]
        points.append(AccuracyPoint(
            draw_index=i + 1,
            draw_date=result["dates"][i],
            lottery_result=result["actual"][i],
            animal_match=match,
            rolling_animal_acc=round(sum(recent) / len(recent) * 100, 1),
        ))

    return AccuracyTrendResponse(
        window=window,
        total_draws=len(points),
        overall_animal_acc=result["animal"]["acc_pct"],
        luck_animal_acc=result["animal"]["luck_pct"],
        verdict=result["animal"]["verdict"],
        points=points,
    )


# ── POST /api/monitoring/fine-tune ────────────────────────────────────────────

@router.post("/fine-tune", response_model=FineTuneResponse)
def fine_tune(req: FineTuneRequest):
    """
    Incremental model update — fine-tune the existing model with the latest DB data
    at a very low learning rate. Preserves historical knowledge while adapting to
    recent draw patterns. Much faster than a full retrain (50–100 epochs vs 300+).
    """
    _require_db()

    if not app_state.training_status["six_digit"].get("is_trained"):
        raise HTTPException(400, "No trained model to fine-tune. Run full training first.")

    if app_state.training_status["six_digit"].get("is_training"):
        raise HTTPException(409, "Training already in progress. Wait for it to finish.")

    started = datetime.utcnow().isoformat()

    # Continue from the current model (it is replaced only when fine-tuning finishes)
    ok = app_state.start_training(
        model_type="six_digit",
        epochs=req.epochs,
        batch_size=32,
        learning_rate=req.learning_rate,
        fine_tune=True,
    )

    if not ok:
        raise HTTPException(409, "Could not start fine-tune — another job is already running.")

    return FineTuneResponse(
        message=f"Fine-tune started: {req.epochs} epochs at lr={req.learning_rate}. "
                "Model adapts incrementally — monitor progress on the Training page.",
        epochs=req.epochs,
        learning_rate=req.learning_rate,
        started_at=started,
    )
