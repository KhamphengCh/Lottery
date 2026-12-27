"""
ARIMA + LSTM Hybrid Predictor for Lao MWF Lottery.

How it works
============
Stage 1 — ARIMA (one model per digit position, 0-5):
    Captures linear trends, autocorrelation, and rolling frequency behaviour.
    For each digit column, ARIMA(2,0,2) is fitted on the full history.
    Outputs: in-sample residuals (what ARIMA got wrong) and
             one-step-ahead forecasts (what ARIMA predicts next).

Stage 2 — Bidirectional LSTM (on augmented features):
    Input per timestep = [6 raw digits | 6 ARIMA residuals | 6 ARIMA forecasts]
                       = 18 features per timestep.
    Architecture: 3-layer BiLSTM (128/128/64) + Dense head → 6 digit outputs.
    Learns to correct ARIMA errors and model non-linear / hidden-transition patterns.

Stage 3 — Blended output:
    final = BLEND_ALPHA * arima_pred + (1 - BLEND_ALPHA) * lstm_pred
    Default alpha = 0.25 (trust LSTM more; ARIMA anchors the linear component).

Model files:
    models/hybrid_model.h5      — Keras weights
    models/hybrid_state.pkl     — scalers + fitted ARIMA objects + df_original
"""

from __future__ import annotations

import os
import pickle
import warnings
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")

try:
    from statsmodels.tsa.arima.model import ARIMA as _ARIMA
    _STATSMODELS_OK = True
except ImportError:
    _STATSMODELS_OK = False
    print("[ARIMALSTMPredictor] statsmodels not found — ARIMA stage disabled, LSTM only.")


class ARIMALSTMPredictor:
    """Hybrid ARIMA + BiLSTM predictor for 6-digit lottery numbers."""

    WINDOW      = 10      # past draws fed to LSTM
    N_DIGITS    = 6       # digit positions per draw
    ARIMA_ORDER = (2, 0, 2)
    BLEND_ALPHA = 0.25    # weight for ARIMA output; remainder goes to LSTM

    def __init__(self, csv_path: str = "datasets/MWF_2023_2030.csv"):
        self.csv_path     = csv_path
        self.scaler       = StandardScaler()   # scales augmented input features
        self._scaler_y    = StandardScaler()   # scales targets (raw digit values)
        self.model        = None               # Keras model
        self.df_original  = None              # raw digits DataFrame
        self.arima_models: list = [None] * self.N_DIGITS
        self.fit_rows     = None               # oldest draws the LSTM was fitted on
        self._n_features  = self.N_DIGITS * 3  # raw + residuals + arima_forecast

    # ── Data loading ──────────────────────────────────────────────────────────

    def load_data(self) -> pd.DataFrame:
        """Load CSV and return DataFrame with 6 integer digit columns."""
        df = pd.read_csv(self.csv_path)
        df = df[df["Lottery Result"].notna()]
        df = df[df["Lottery Result"] != ""]

        processed = []
        for raw in df["Lottery Result"].astype(str):
            r = raw.replace("`", "").strip()
            if not r or r == "nan":
                continue
            r = r.zfill(6)
            try:
                digits = [int(c) for c in r]
                if len(digits) == 6:
                    processed.append(digits)
            except ValueError:
                continue

        if len(processed) < self.WINDOW + 10:
            raise ValueError(
                f"Need at least {self.WINDOW + 10} valid rows, got {len(processed)}"
            )
        return pd.DataFrame(processed, columns=[str(i) for i in range(6)])

    # ── ARIMA helpers ─────────────────────────────────────────────────────────

    def _fit_arima(self, series: np.ndarray):
        """Fit ARIMA on one digit-position series. Falls back to (1,0,1) on error."""
        if not _STATSMODELS_OK:
            return None
        for order in [self.ARIMA_ORDER, (1, 0, 1), (1, 0, 0)]:
            try:
                return _ARIMA(series, order=order).fit()
            except Exception:
                continue
        return None

    def fit_arima_models(self, df: pd.DataFrame) -> None:
        """Fit one ARIMA model per digit position (called during training)."""
        print(f"  Hybrid: fitting {self.N_DIGITS} ARIMA models...")
        for pos in range(self.N_DIGITS):
            series = df.iloc[:, pos].values.astype(float)
            self.arima_models[pos] = self._fit_arima(series)
        fitted_count = sum(1 for m in self.arima_models if m is not None)
        print(f"  Hybrid: {fitted_count}/{self.N_DIGITS} ARIMA models fitted OK")

    def _build_augmented_features(self, df: pd.DataFrame) -> np.ndarray:
        """
        Return (n, 18) array: [raw_digits | arima_residuals | arima_step_forecasts].
        Falls back to raw when ARIMA model is unavailable.
        """
        n   = len(df)
        raw = df.values.astype(float)           # (n, 6)
        res = np.zeros((n, self.N_DIGITS))      # (n, 6)  residuals
        fcs = raw.copy()                        # (n, 6)  forecasts (default = raw)

        for pos in range(self.N_DIGITS):
            m = self.arima_models[pos]
            if m is None:
                continue
            try:
                fitted = np.asarray(m.fittedvalues, dtype=float)
                offset = n - len(fitted)
                if offset >= 0:
                    res[offset:, pos] = raw[offset:, pos] - fitted
                    # one-step-ahead: shift fitted values forward by 1
                    step = np.empty(len(fitted))
                    step[:-1] = fitted[1:]
                    step[-1]  = float(np.asarray(m.forecast(steps=1))[0])
                    fcs[offset:, pos] = step
                else:
                    res[:, pos] = raw[:, pos] - fitted[-n:]
                    step = np.empty(n)
                    step[:-1] = fitted[-n + 1:]
                    step[-1]  = fitted[-1]
                    fcs[:, pos] = step
            except Exception:
                pass  # keep defaults (zeros / raw)

        return np.hstack([raw, res, fcs])       # (n, 18)

    def _arima_forecast_next(self) -> np.ndarray:
        """One-step-ahead forecast from each ARIMA model. Shape: (N_DIGITS,)"""
        fc = np.zeros(self.N_DIGITS)
        for pos, m in enumerate(self.arima_models):
            if m is None:
                continue
            try:
                result = m.forecast(steps=1)
                fc[pos] = float(result.iloc[0] if hasattr(result, "iloc") else result[0])
            except Exception:
                pass
        return fc

    # ── LSTM model ────────────────────────────────────────────────────────────

    def _build_lstm(self, learning_rate: float = 0.0001):
        try:
            from tensorflow.keras.models import Sequential
            from tensorflow.keras.layers import Bidirectional, LSTM, Dense, Dropout, Input
            from tensorflow.keras.optimizers import Adam
        except ImportError:
            from keras.models import Sequential
            from keras.layers import Bidirectional, LSTM, Dense, Dropout, Input
            from keras.optimizers import Adam

        model = Sequential([
            Input(shape=(self.WINDOW, self._n_features)),
            Bidirectional(LSTM(128, return_sequences=True)),
            Dropout(0.2),
            Bidirectional(LSTM(128, return_sequences=True)),
            Dropout(0.2),
            Bidirectional(LSTM(64, return_sequences=False)),
            Dropout(0.2),
            Dense(36, activation="relu"),
            Dense(self.N_DIGITS),
        ])
        model.compile(
            optimizer=Adam(learning_rate=learning_rate),
            loss="mse",
            metrics=["mae"],
        )
        return model

    def _make_sequences(self, augmented: np.ndarray):
        """Sliding-window sequences. X:(n,W,18), y:(n,6) raw digit values."""
        raw = augmented[:, : self.N_DIGITS]
        X, y = [], []
        for i in range(len(augmented) - self.WINDOW):
            X.append(augmented[i : i + self.WINDOW])
            y.append(raw[i + self.WINDOW])
        return np.array(X, dtype=np.float32), np.array(y, dtype=np.float32)

    # ── Public API ────────────────────────────────────────────────────────────

    def train(
        self,
        epochs: int = 100,
        batch_size: int = 32,
        learning_rate: float = 0.0001,
        verbose: int = 0,
        callbacks=None,
        validation_split: float = 0.2,
    ):
        """
        Full hybrid training pipeline:
          1. Load data
          2. Fit ARIMA models per digit
          3. Build augmented feature matrix
          4. Train BiLSTM on augmented sequences
        """
        df = self.load_data()
        self.df_original = df

        # Stage 1: ARIMA
        self.fit_arima_models(df)

        # Build augmented matrix and scale
        augmented        = self._build_augmented_features(df)
        augmented_scaled = self.scaler.fit_transform(augmented)

        # Build sequences
        X, y_raw = self._make_sequences(augmented_scaled)
        y        = self._scaler_y.fit_transform(y_raw)

        # Stage 2: LSTM
        self.model = self._build_lstm(learning_rate=learning_rate)
        history = self.model.fit(
            X, y,
            epochs=epochs,
            batch_size=batch_size,
            validation_split=validation_split,
            verbose=verbose,
            callbacks=callbacks or [],
        )
        fitted = int(np.floor(len(X) * (1 - validation_split)))
        self.fit_rows = fitted + self.WINDOW
        return history

    def set_history(self, digits) -> None:
        """Use the newest draws as input, without retraining (ARIMA keeps its parameters)."""
        digits = np.asarray(digits)
        if self.df_original is not None and np.array_equal(self.df_original.values, digits):
            return
        self.arima_models = [
            m.apply(digits[:, pos].astype(float)) if m is not None else None
            for pos, m in enumerate(self.arima_models)
        ]
        self.df_original = pd.DataFrame(digits, columns=[str(i) for i in range(6)])

    def predict_history(self, digits, start: int) -> np.ndarray:
        """One prediction for each draw from `start`, using only the draws before it."""
        if self.model is None:
            raise ValueError("Hybrid model not trained — call train() first.")
        self.set_history(digits)
        n      = len(self.df_original)
        scaled = self.scaler.transform(self._build_augmented_features(self.df_original))
        X      = np.array([scaled[i - self.WINDOW : i] for i in range(start, n)])
        pred   = self._scaler_y.inverse_transform(self.model.predict(X, batch_size=64, verbose=0))
        for pos, m in enumerate(self.arima_models):
            if m is not None:
                arima = np.asarray(m.fittedvalues, dtype=float)[start:]
                pred[:, pos] = self.BLEND_ALPHA * arima + (1 - self.BLEND_ALPHA) * pred[:, pos]
        return np.clip(np.round(pred).astype(int), 0, 9)

    def predict_next(self) -> np.ndarray:
        """Predict the next draw. Returns int array of shape (6,), digits 0-9."""
        if self.model is None or self.df_original is None:
            raise ValueError("Hybrid model not trained — call train() first.")

        augmented        = self._build_augmented_features(self.df_original)
        augmented_scaled = self.scaler.transform(augmented)
        window           = augmented_scaled[-self.WINDOW :][np.newaxis]  # (1, W, 18)

        # LSTM branch
        lstm_scaled = self.model.predict(window, verbose=0)               # (1, 6)
        lstm_pred   = self._scaler_y.inverse_transform(lstm_scaled)[0]    # (6,)

        # ARIMA branch
        arima_pred = self._arima_forecast_next()                           # (6,)
        # Where ARIMA returned 0 (failed), fall back to LSTM
        for pos in range(self.N_DIGITS):
            if self.arima_models[pos] is None:
                arima_pred[pos] = lstm_pred[pos]

        # Blend
        blended = self.BLEND_ALPHA * arima_pred + (1 - self.BLEND_ALPHA) * lstm_pred
        return np.clip(np.round(blended).astype(int), 0, 9)

    def predict_multiple(self, n: int = 10, variation: float = 0.1) -> list:
        """Generate n predictions with random variation for diversity."""
        base  = self.predict_next()
        preds = [base]
        for _ in range(n - 1):
            noise     = np.random.uniform(-variation * 9, variation * 9, size=self.N_DIGITS)
            candidate = np.clip(np.round(base.astype(float) + noise).astype(int), 0, 9)
            preds.append(candidate)
        return preds

    # ── Persistence ───────────────────────────────────────────────────────────

    def save_model(self, model_path: str, scaler_path: str) -> None:
        """Save Keras weights and Python state (scalers + ARIMA models)."""
        if self.model is not None:
            self.model.save(model_path)
        state = {
            "scaler":        self.scaler,
            "scaler_y":      self._scaler_y,
            "arima_models":  self.arima_models,
            "df_original":   self.df_original,
        }
        with open(scaler_path, "wb") as f:
            pickle.dump(state, f)
        print(f"Hybrid model saved → {model_path}")

    def load_model(self, model_path: str, scaler_path: str) -> tuple:
        """Load model. Returns (ok: bool, message: str)."""
        if not os.path.exists(model_path) or not os.path.exists(scaler_path):
            return False, "Hybrid model files not found — needs training first."
        try:
            try:
                from tensorflow.keras.models import load_model
            except ImportError:
                from keras.models import load_model

            self.model = load_model(model_path)
            with open(scaler_path, "rb") as f:
                state = pickle.load(f)
            self.scaler       = state["scaler"]
            self._scaler_y    = state["scaler_y"]
            self.arima_models = state["arima_models"]
            self.df_original  = state["df_original"]
            return True, "Hybrid ARIMA+LSTM model loaded successfully."
        except Exception as exc:
            return False, f"Failed to load hybrid model: {exc}"
