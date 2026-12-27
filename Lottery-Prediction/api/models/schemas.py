"""
Pydantic v2 schemas for all API request / response bodies.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, List, Optional
from pydantic import BaseModel, Field, field_validator


# ─────────────────────────────────────────────────────────────────────────────
# Shared
# ─────────────────────────────────────────────────────────────────────────────

class MessageResponse(BaseModel):
    message: str
    success: bool = True


# ─────────────────────────────────────────────────────────────────────────────
# Lottery Results
# ─────────────────────────────────────────────────────────────────────────────

class LotteryResultCreate(BaseModel):
    year: int = Field(..., ge=2000, le=2100)
    month: int = Field(..., ge=1, le=12)
    date: int = Field(..., ge=1, le=31, description="Day of month")
    day: str = Field(..., description="Day name e.g. Monday")
    lottery_result: str = Field(..., min_length=1, max_length=10)
    source: str = Field(default="manual")

    @field_validator("lottery_result")
    @classmethod
    def clean_result(cls, v: str) -> str:
        return v.replace("`", "").strip().zfill(6)


class LotteryResultUpdate(BaseModel):
    lottery_result: Optional[str] = None
    day: Optional[str] = None
    source: Optional[str] = None

    @field_validator("lottery_result")
    @classmethod
    def clean_result(cls, v: Optional[str]) -> Optional[str]:
        return v.replace("`", "").strip().zfill(6) if v else v


class LotteryResultOut(BaseModel):
    id: int
    year: int
    month: int
    month_name: Optional[str]
    date: int
    day: str
    lottery_result: str
    source: str
    created_at: Optional[datetime]

    model_config = {"from_attributes": True}


class ResultsListResponse(BaseModel):
    total: int
    results: List[LotteryResultOut]


class ResultStatsResponse(BaseModel):
    total_results: int
    earliest_date: Optional[str]
    latest_date: Optional[str]
    years_covered: int


# ─────────────────────────────────────────────────────────────────────────────
# Predictions
# ─────────────────────────────────────────────────────────────────────────────

class GeneratePredictionRequest(BaseModel):
    model_type: str = Field(default="six_digit", description="'six_digit', 'animal', 'hybrid' or 'darts'")
    count: int = Field(default=10, ge=1, le=20)
    variation: float = Field(default=0.1, ge=0.0, le=1.0)
    save_to_db: bool = Field(default=True)


class SixDigitPrediction(BaseModel):
    rank: int
    predicted_number: str
    digits: List[int]
    variation_used: float


class AnimalPrediction(BaseModel):
    rank: int
    last_two_digits: int
    last_two_display: str       # zero-padded e.g. "07"
    animal_id: int
    animal_name: str
    animal_thai_name: str
    variation_used: float


class PredictionOut(BaseModel):
    id: Optional[int]
    prediction_date: Optional[datetime]
    prediction_type: str
    predicted_value: str
    animal_id: Optional[int]
    animal_name: Optional[str]
    variation_used: Optional[float]
    model_version: Optional[str]

    model_config = {"from_attributes": True}


class GeneratePredictionResponse(BaseModel):
    model_type: str
    generated_at: datetime
    six_digit_predictions: Optional[List[SixDigitPrediction]] = None
    animal_predictions: Optional[List[AnimalPrediction]] = None
    saved_ids: Optional[List[int]] = None


class PredictionsListResponse(BaseModel):
    total: int
    predictions: List[PredictionOut]


# ─────────────────────────────────────────────────────────────────────────────
# Training
# ─────────────────────────────────────────────────────────────────────────────

class TrainRequest(BaseModel):
    model_type: str = Field(default="six_digit", description="'six_digit', 'animal', 'hybrid' or 'darts'")
    epochs: int = Field(default=300, ge=10, le=1000)
    batch_size: int = Field(default=32, ge=8, le=256)
    learning_rate: float = Field(default=0.0001, ge=1e-6, le=1e-2)


class TrainingStatusResponse(BaseModel):
    model_type: str
    is_training: bool
    is_trained: bool
    progress_pct: int
    current_epoch: int
    total_epochs: int
    last_loss: Optional[float] = None
    last_val_loss: Optional[float] = None
    train_loss_history: list = []
    val_loss_history: list = []
    eval_animal_acc: Optional[float] = None
    eval_exact_acc: Optional[float] = None
    eval_samples: int = 0
    eval_animal_luck: Optional[float] = None
    eval_verdict: Optional[str] = None
    improvement_score: Optional[float] = None
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    error: Optional[str] = None


class ModelInfoResponse(BaseModel):
    six_digit: TrainingStatusResponse
    animal: TrainingStatusResponse
    hybrid: Optional[TrainingStatusResponse] = None
    darts: Optional[TrainingStatusResponse] = None


# ─────────────────────────────────────────────────────────────────────────────
# Feedback
# ─────────────────────────────────────────────────────────────────────────────

class FeedbackCreate(BaseModel):
    prediction_id: int
    actual_result: str
    actual_date: date
    feedback_type: str = Field(..., description="'exact'|'nearly'|'failed' (6-digit) or 'exact'|'animal_match'|'miss' (animal)")
    match_quality: Optional[str] = None

    @field_validator("actual_result")
    @classmethod
    def clean_result(cls, v: str) -> str:
        return v.replace("`", "").strip()


class FeedbackOut(BaseModel):
    id: int
    prediction_id: Optional[int]
    actual_result: Optional[str]
    actual_date: Optional[date]
    feedback_type: str
    match_quality: Optional[str]
    learning_rate: Optional[float]
    created_at: Optional[datetime]

    model_config = {"from_attributes": True}


class FeedbackListResponse(BaseModel):
    total: int
    feedbacks: List[FeedbackOut]


class FeedbackStatsResponse(BaseModel):
    total_feedbacks: int
    exact_matches: int
    animal_matches: int
    partial_matches: int
    misses: int
    accuracy_rate: float
    current_learning_rate: float


# ─────────────────────────────────────────────────────────────────────────────
# Analytics
# ─────────────────────────────────────────────────────────────────────────────

class DigitFrequency(BaseModel):
    digit: int
    position: int        # 0-5
    count: int
    frequency_pct: float


class HotColdNumber(BaseModel):
    value: str           # two-digit string or full number
    count: int
    last_seen: Optional[str]
    status: str          # 'hot' | 'warm' | 'cold'


class DayPattern(BaseModel):
    day: str
    avg_result: float
    total_draws: int
    most_common_animal: Optional[str]


class PerformancePoint(BaseModel):
    date: str
    accuracy_rate: float
    total_predictions: int
    exact_matches: int


class AnalyticsFrequencyResponse(BaseModel):
    period_days: int
    total_draws: int
    digit_frequencies: List[DigitFrequency]


class AnalyticsHotColdResponse(BaseModel):
    period_days: int
    hot_numbers: List[HotColdNumber]
    cold_numbers: List[HotColdNumber]
    hot_animals: List[dict]
    cold_animals: List[dict]


class AnalyticsHistoryResponse(BaseModel):
    total: int
    draws: List[dict]


class AnalyticsPerformanceResponse(BaseModel):
    model_type: str
    period_days: int
    overall_accuracy: float
    data_points: List[PerformancePoint]


# ─────────────────────────────────────────────────────────────────────────────
# Budget
# ─────────────────────────────────────────────────────────────────────────────

class BudgetRecordCreate(BaseModel):
    amount_lak: float = Field(..., gt=0, description="Amount spent in LAK")
    note: Optional[str] = None
    record_date: Optional[date] = None


class BudgetRecordOut(BaseModel):
    id: int
    amount_lak: float
    note: Optional[str]
    record_date: date
    created_at: datetime

    model_config = {"from_attributes": True}


class BudgetStatusResponse(BaseModel):
    month: str                       # e.g. "2026-05"
    monthly_limit_lak: float
    spent_lak: float
    remaining_lak: float
    usage_pct: float
    status: str                      # 'safe' | 'warning' | 'exceeded'
    records: List[BudgetRecordOut]


class BudgetWinRecord(BaseModel):
    """Record a winning event."""
    prediction_id: Optional[int] = None
    amount_won_lak: float = Field(..., gt=0, description="Amount won in LAK")
    note: Optional[str] = None
    win_date: Optional[date] = None


class BudgetWinOut(BaseModel):
    id: int
    prediction_id: Optional[int]
    amount_won_lak: float
    note: Optional[str]
    win_date: date
    created_at: datetime

    model_config = {"from_attributes": True}


class BudgetHistoryEntry(BaseModel):
    month: str
    total_lak: float
    limit_lak: float
    usage_pct: float
    num_entries: int


# ─────────────────────────────────────────────────────────────────────────────
# Play Records
# ─────────────────────────────────────────────────────────────────────────────

class PlayRecordCreate(BaseModel):
    play_date: Optional[date] = None
    play_type: str = Field(default="animal", description="'animal' or 'six_digit'")
    numbers_played: str = Field(..., description="e.g. '12' or '123456'")
    amount_lak: float = Field(..., gt=0)
    note: Optional[str] = None


class PlayRecordUpdate(BaseModel):
    actual_result: Optional[str] = None
    outcome: Optional[str] = None       # 'win' | 'lose' | 'pending'
    winnings_lak: Optional[float] = None
    note: Optional[str] = None
    numbers_played: Optional[str] = None
    amount_lak: Optional[float] = None


class PlayRecordOut(BaseModel):
    id: int
    play_date: date
    play_type: str
    numbers_played: str
    amount_lak: float
    actual_result: Optional[str]
    outcome: str
    winnings_lak: float
    note: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}


class PlaySummaryResponse(BaseModel):
    period_days: int
    total_plays: int
    total_spent_lak: float
    total_won_lak: float
    net_profit_lak: float
    wins: int
    losses: int
    pending: int
    win_rate_pct: float
    roi_pct: float
