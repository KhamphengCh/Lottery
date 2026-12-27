"""
/api/predictions — Generate & retrieve lottery predictions.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional
from fastapi import APIRouter, HTTPException, Query

from api.core.state import app_state
from api.models.schemas import (
    GeneratePredictionRequest,
    GeneratePredictionResponse,
    SixDigitPrediction,
    AnimalPrediction,
    PredictionsListResponse,
    PredictionOut,
)

router = APIRouter(prefix="/predictions", tags=["Predictions"])

# ── Animal lookup (last 2 digits → animal info) ───────────────────────────────
# Animal predictions are derived from the 6-digit model.
# The last 2 digits of each predicted 6-digit number map to one of 40 animals:
#   - Animal  0 (Centipede): numbers 00, 20, 60
#   - Animals 1–19: numbers are [id, id+40, id+80]
#   - Animals 21–40: numbers are [id, id+40]
#   (No animal with id=20)
# Must stay in sync with animal-number-prediction/lib/animal-data.ts

# Official Lao MWF Lottery animal mapping — sourced from the official lottery chart.
# id: (English name, Lao name, Thai name)
_ANIMAL_NAMES: dict[int, tuple[str, str, str]] = {
    0:  ("Centipede",    "ຂີ້ເຂັບ",        "ตะขาบ"),
    1:  ("Small Fish",   "ປານ້ອຍ",         "ปลาเล็ก"),
    2:  ("Shellfish",    "ຫອຍ",             "หอย"),
    3:  ("Goose",        "ຫ່ານ",            "ห่าน"),
    4:  ("Peacock",      "ນົກຍູງ",          "นกยูง"),
    5:  ("Lion",         "ສິງ",              "สิงโต"),
    6:  ("Tiger",        "ເສືອ",             "เสือ"),
    7:  ("Pig",          "ໝູ",               "หมู"),
    8:  ("Rabbit",       "ກະຕ່າຍ",          "กระต่าย"),
    9:  ("Buffalo",      "ຄວາຍ",             "ควาย"),
    10: ("Otter",        "ນາກນໍ້າ",         "นาก"),
    11: ("Dog",          "ໝາ",               "สุนัข"),
    12: ("Horse",        "ມ້າ",              "ม้า"),
    13: ("Elephant",     "ຊ້າງ",             "ช้าง"),
    14: ("House Cat",    "ແມວບ້ານ",         "แมวบ้าน"),
    15: ("Rat",          "ໜູ",               "หนู"),
    16: ("Bee",          "ເຜິ້ງ",            "ผึ้ง"),
    17: ("Heron",        "ນົກຍາງ",          "นกกระยาง"),
    18: ("Wild Cat",     "ແມວປ່າ",           "แมวป่า"),
    19: ("Butterfly",    "ແມງກະເບື້ອ",     "ผีเสื้อ"),
    21: ("Swallow",      "ນົກແອ່ນ",         "นกนางแอ่น"),
    22: ("Pigeon",       "ນົກກາງແກ",        "นกพิราบ"),
    23: ("Monkey",       "ລີງ",              "ลิง"),
    24: ("Frog",         "ກົບ",              "กบ"),
    25: ("Hawk",         "ແຫຼວ",             "เหยี่ยว"),
    26: ("Naga",         "ນາກບິນ",           "นาค"),
    27: ("Turtle",       "ເຕົ່າ",            "เต่า"),
    28: ("Chicken",      "ໄກ່",              "ไก่"),
    29: ("Eel",          "ອ່ຽນ",             "ปลาไหล"),
    30: ("Big Fish",     "ປາໃຫຍ່",          "ปลาใหญ่"),
    31: ("Shrimp",       "ກຸ້ງ",             "กุ้ง"),
    32: ("Snake",        "ງູ",               "งู"),
    33: ("Spider",       "ແມງມຸມ",          "แมงมุม"),
    34: ("Deer",         "ກວາງ",             "กวาง"),
    35: ("Goat",         "ແບ້",              "แพะ"),
    36: ("Honey Badger", "ເຫງັນ",            "อีเห็น"),
    37: ("Pangolin",     "ລິ່ນ",             "ตัวนิ่ม"),
    38: ("Porcupine",    "ເໝັ້ນ",           "เม่น"),
    39: ("Crab",         "ກະປູ",             "ปู"),
    40: ("Eagle",        "ນົກອິນຊີ",        "อินทรี"),
}

# Pre-built lookup: last-two-digit value (0–99) → animal_id
_NUMBER_TO_ANIMAL_ID: dict[int, int] = {}
# Centipede: 00, 20, 60
for _n in [0, 20, 60]:
    _NUMBER_TO_ANIMAL_ID[_n] = 0
# Animals 1–19: n, n+40, n+80
for _i in range(1, 20):
    for _n in [_i, _i + 40, _i + 80]:
        _NUMBER_TO_ANIMAL_ID[_n] = _i
# Animals 21–40: n, n+40
for _i in range(21, 41):
    for _n in [_i, _i + 40]:
        _NUMBER_TO_ANIMAL_ID[_n] = _i


def _last_two_to_animal(last_two: int) -> dict:
    """Convert a 0–99 last-two-digit value to its animal info dict."""
    animal_id = _NUMBER_TO_ANIMAL_ID.get(last_two, 0)
    info = _ANIMAL_NAMES.get(animal_id, ("Unknown", "", ""))
    return {
        "animal_id":        animal_id,
        "animal_name":      info[0],
        "animal_lao_name":  info[1],
        "animal_thai_name": info[2],
    }


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


# ── Generate predictions ──────────────────────────────────────────────────────

@router.post("/generate", response_model=GeneratePredictionResponse)
def generate_predictions(body: GeneratePredictionRequest):
    """
    Generate new predictions using the trained ML model.

    - **model_type**: `six_digit` or `animal`
    - **count**: number of predictions (1–20)
    - **variation**: noise added to diversify predictions (0.0–1.0)
    - **save_to_db**: whether to persist predictions in the database
    """
    model_type = body.model_type
    now = datetime.utcnow()

    if model_type == "six_digit":
        st = app_state.training_status["six_digit"]
        if not st["is_trained"]:
            raise HTTPException(
                status_code=400,
                detail="6-digit model is not trained yet. POST /api/training/start first.",
            )

        app_state.refresh_history("six_digit")
        raw = app_state.mwf_predictor.predict_multiple(n=body.count, variation=body.variation)
        six_preds: list[SixDigitPrediction] = []
        saved_ids: list[int] = []

        for rank, digits in enumerate(raw, start=1):
            number_str = "".join(map(str, digits))
            pred = SixDigitPrediction(
                rank=rank,
                predicted_number=number_str,
                digits=digits.tolist(),
                variation_used=body.variation,
            )
            six_preds.append(pred)

            if body.save_to_db and app_state.db_connected:
                pid = app_state.db.save_prediction(
                    prediction_type="six_digit",
                    predicted_value=number_str,
                    variation_used=body.variation,
                    model_version="bilstm_v1",
                )
                if pid:
                    saved_ids.append(pid)

        return GeneratePredictionResponse(
            model_type=model_type,
            generated_at=now,
            six_digit_predictions=six_preds,
            saved_ids=saved_ids or None,
        )

    elif model_type == "animal":
        # Animal predictions are DERIVED from the 6-digit model:
        #   predict 6-digit number → take last 2 digits → look up animal.
        # No separate animal model is needed.
        st = app_state.training_status["six_digit"]
        if not st["is_trained"]:
            raise HTTPException(
                status_code=400,
                detail="Model not trained yet. Go to Training and start the 6-digit model first.",
            )

        app_state.refresh_history("six_digit")
        raw = app_state.mwf_predictor.predict_multiple(n=body.count, variation=body.variation)
        animal_preds: list[AnimalPrediction] = []
        saved_ids: list[int] = []

        for rank, digits in enumerate(raw, start=1):
            number_str  = "".join(map(str, digits))
            last_two    = int(number_str[-2:])          # last 2 digits of 6-digit number
            animal_info = _last_two_to_animal(last_two)

            pred = AnimalPrediction(
                rank=rank,
                last_two_digits=last_two,
                last_two_display=f"{last_two:02d}",
                animal_id=animal_info["animal_id"],
                animal_name=animal_info["animal_name"],
                animal_thai_name=animal_info["animal_thai_name"],
                variation_used=body.variation,
            )
            animal_preds.append(pred)

            if body.save_to_db and app_state.db_connected:
                pid = app_state.db.save_prediction(
                    prediction_type="animal",
                    predicted_value=f"{last_two:02d}",
                    animal_id=animal_info["animal_id"],
                    animal_name=animal_info["animal_name"],
                    variation_used=body.variation,
                    model_version="bilstm_v1_last2",  # derived from 6-digit model
                )
                if pid:
                    saved_ids.append(pid)

        return GeneratePredictionResponse(
            model_type=model_type,
            generated_at=now,
            animal_predictions=animal_preds,
            saved_ids=saved_ids or None,
        )

    elif model_type == "hybrid":
        # Hybrid ARIMA+LSTM — generates a 6-digit prediction from the blended model
        st = app_state.training_status["hybrid"]
        if not st["is_trained"]:
            raise HTTPException(
                status_code=400,
                detail="Hybrid model not trained yet. Go to Training and start the Hybrid model first.",
            )

        app_state.refresh_history("hybrid")
        raw          = app_state.hybrid_predictor.predict_multiple(n=body.count, variation=body.variation)
        six_preds:   list[SixDigitPrediction] = []
        saved_ids:   list[int] = []

        for rank, digits in enumerate(raw, start=1):
            number_str  = "".join(map(str, digits))
            pred = SixDigitPrediction(
                rank=rank,
                predicted_number=number_str,
                digits=list(digits),
                variation_used=body.variation,
            )
            six_preds.append(pred)

            if body.save_to_db and app_state.db_connected:
                pid = app_state.db.save_prediction(
                    prediction_type="hybrid",
                    predicted_value=number_str,
                    variation_used=body.variation,
                    model_version="arima_lstm_v1",
                )
                if pid:
                    saved_ids.append(pid)

        return GeneratePredictionResponse(
            model_type=model_type,
            generated_at=now,
            six_digit_predictions=six_preds,
            saved_ids=saved_ids or None,
        )

    elif model_type == "darts":
        # Darts LightGBM — the most likely numbers, best first (variation is not used)
        if not app_state.training_status["darts"]["is_trained"]:
            raise HTTPException(
                status_code=400,
                detail="Darts model not trained yet. Go to Training and train it first (takes seconds).",
            )

        app_state.refresh_history("darts")
        six_preds, saved_ids = [], []
        for rank, digits in enumerate(app_state.darts_predictor.predict_multiple(n=body.count), start=1):
            number_str = "".join(map(str, digits))
            six_preds.append(SixDigitPrediction(
                rank=rank, predicted_number=number_str, digits=digits.tolist(), variation_used=0.0,
            ))
            if body.save_to_db and app_state.db_connected:
                pid = app_state.db.save_prediction(
                    prediction_type="darts", predicted_value=number_str,
                    variation_used=0.0, model_version="darts_lgbm_v1",
                )
                if pid:
                    saved_ids.append(pid)

        return GeneratePredictionResponse(
            model_type=model_type,
            generated_at=now,
            six_digit_predictions=six_preds,
            saved_ids=saved_ids or None,
        )

    else:
        raise HTTPException(
            status_code=400,
            detail="model_type must be 'six_digit', 'animal', 'hybrid' or 'darts'"
        )


# ── List saved predictions ────────────────────────────────────────────────────

@router.get("", response_model=PredictionsListResponse)
def list_predictions(
    model_type: Optional[str] = Query(default=None, description="'six_digit' or 'animal'"),
    limit: int = Query(default=50, ge=1, le=200),
):
    """Return saved predictions from the database."""
    _db()
    sql = """
        SELECT id, prediction_date, prediction_type, predicted_value,
               animal_id, animal_name, variation_used, model_version
        FROM predictions
        {where}
        ORDER BY prediction_date DESC
        LIMIT %s
    """
    params: list = []
    where = ""
    if model_type:
        where = "WHERE prediction_type = %s"
        params.append(model_type)
    params.append(limit)

    sql = sql.format(where=where)

    from psycopg2.extras import RealDictCursor
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, params)
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    items = [PredictionOut(**r) for r in rows]
    return PredictionsListResponse(total=len(items), predictions=items)


# ── Latest predictions ────────────────────────────────────────────────────────

@router.get("/latest", response_model=PredictionsListResponse)
def latest_predictions(
    model_type: str = Query(default="six_digit"),
    count: int = Query(default=10, ge=1, le=20),
):
    """Return the most recent N predictions of a given type."""
    return list_predictions(model_type=model_type, limit=count)


# ── Single prediction detail ──────────────────────────────────────────────────

@router.get("/{prediction_id}", response_model=PredictionOut)
def get_prediction(prediction_id: int):
    """Return one prediction by id."""
    _db()
    from psycopg2.extras import RealDictCursor
    sql = """
        SELECT id, prediction_date, prediction_type, predicted_value,
               animal_id, animal_name, variation_used, model_version
        FROM predictions WHERE id = %s
    """
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, (prediction_id,))
                row = cur.fetchone()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    if not row:
        raise HTTPException(status_code=404, detail="Prediction not found")
    return PredictionOut(**dict(row))
