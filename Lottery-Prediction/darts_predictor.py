"""
Darts LightGBM predictor.

One classifier per digit position. Each digit is treated as a label (0-9), so the
model returns a probability for every digit instead of an average value.
Needs: darts, lightgbm.
"""

from __future__ import annotations

import logging
import os
import pickle
import warnings
from typing import Callable, Dict, List, Optional, Sequence

import numpy as np

logging.getLogger("darts").setLevel(logging.ERROR)
warnings.filterwarnings("ignore", message="X does not have valid feature names")


class DartsPredictor:
    LAGS = 5            # past draws used as input
    N_DIGITS = 6
    MIN_DRAWS = 100

    def __init__(self) -> None:
        self.models: Optional[list] = None
        self.digits: Optional[np.ndarray] = None    # draw history, shape (n, 6)

    # ── helpers ───────────────────────────────────────────────────────────────

    def _new_model(self):
        from darts.models import LightGBMClassifierModel
        return LightGBMClassifierModel(
            lags=self.LAGS, n_estimators=80, num_leaves=7,
            learning_rate=0.05, random_state=0, verbose=-1,
        )

    @staticmethod
    def _series(values: np.ndarray):
        from darts import TimeSeries
        return TimeSeries.from_values(values.astype(np.float32).reshape(-1, 1), columns=["d"])

    @staticmethod
    def _to_probs(ts) -> np.ndarray:
        """Darts output (columns d_p0 ... d_p9) -> array of shape (n, 10)."""
        out = np.zeros((len(ts), 10))
        values = ts.values()
        for i, col in enumerate(ts.components):
            out[:, int(float(str(col).split("_p")[-1]))] = values[:, i]
        return out / out.sum(axis=1, keepdims=True)

    # ── training and prediction ───────────────────────────────────────────────

    def train(self, digits: np.ndarray, on_progress: Optional[Callable[[int, int], bool]] = None) -> bool:
        """Train the six models. on_progress returns False to stop. The old model is kept if stopped."""
        if len(digits) < self.MIN_DRAWS:
            raise ValueError(f"Need at least {self.MIN_DRAWS} draws, got {len(digits)}")
        models = []
        for pos in range(self.N_DIGITS):
            model = self._new_model()
            model.fit(self._series(digits[:, pos]))
            models.append(model)
            if on_progress and not on_progress(pos + 1, self.N_DIGITS):
                return False
        self.models, self.digits = models, digits
        return True

    def next_probabilities(self) -> np.ndarray:
        """Probability of each digit at each position for the next draw, shape (6, 10)."""
        if self.models is None or self.digits is None:
            raise ValueError("Darts model not trained. Train it first.")
        return np.vstack([
            self._to_probs(m.predict(1, series=self._series(self.digits[:, pos]),
                                     predict_likelihood_parameters=True))
            for pos, m in enumerate(self.models)
        ])

    def predict_multiple(self, n: int = 10) -> List[np.ndarray]:
        """The n most likely 6-digit numbers, best first. No random noise is added."""
        probs = self.next_probabilities()
        beams = [((), 1.0)]
        for pos in range(self.N_DIGITS):
            beams = sorted(
                ((d + (k,), p * probs[pos, k]) for d, p in beams for k in range(10)),
                key=lambda b: -b[1],
            )[:n]
        return [np.array(d, dtype=int) for d, _ in beams]

    # ── honest backtest ───────────────────────────────────────────────────────

    def walk_forward(self, digits: np.ndarray, start: int, positions: Sequence[int] = range(6),
                     retrain_every: int = 25) -> Dict[int, np.ndarray]:
        """Predict every draw from `start` using only the draws before it."""
        out = {}
        for pos in positions:
            forecast = self._new_model().historical_forecasts(
                self._series(digits[:, pos]), start=start, forecast_horizon=1,
                retrain=retrain_every, predict_likelihood_parameters=True, verbose=False,
            )
            probs = self._to_probs(forecast)
            if len(probs) != len(digits) - start:
                raise RuntimeError("Backtest returned an unexpected number of draws")
            out[pos] = probs
        return out

    # ── save and load ─────────────────────────────────────────────────────────

    def save_model(self, path: str) -> None:
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            pickle.dump({"models": self.models, "digits": self.digits}, f)
        os.replace(tmp, path)

    def load_model(self, path: str) -> tuple:
        if not os.path.exists(path):
            return False, "Darts model file not found. Train it first."
        try:
            with open(path, "rb") as f:
                state = pickle.load(f)
            self.models, self.digits = state["models"], state["digits"]
            return True, None
        except Exception as exc:
            return False, f"Failed to load Darts model: {exc}"
