"""
Global singleton state for the FastAPI application.
Implements Stages 2, 4, 5 of the 7-stage ML pipeline.
"""

from __future__ import annotations

import json
import os
import sys
import threading
from datetime import datetime
from typing import Dict, Any, Optional

import numpy as np

_HERE   = os.path.dirname(__file__)
_PARENT = os.path.abspath(os.path.join(_HERE, "..", ".."))
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from database import LotteryDatabase, get_db_config
from mwf_predictor import MWFPredictor
from animal_number_predictor import AnimalNumberPredictor
from arima_lstm_predictor import ARIMALSTMPredictor
from darts_predictor import DartsPredictor
from api.core.evaluation import LAST2_CHANCE, compare_with_luck, score, to_digits

MONTHLY_BUDGET_LAK: float = 1_000_000.0


def _empty_status(model_type: str, total_epochs: int = 0) -> Dict[str, Any]:
    return {
        "model_type":         model_type,
        "is_training":        False,
        "is_trained":         False,
        "progress_pct":       0,
        "current_epoch":      0,
        "total_epochs":       total_epochs,
        "last_loss":          None,
        "last_val_loss":      None,
        "train_loss_history": [],
        "val_loss_history":   [],
        "eval_animal_acc":    None,
        "eval_exact_acc":     None,
        "eval_samples":       0,
        "eval_animal_luck":   None,
        "eval_verdict":       None,
        "improvement_score":  None,
        "started_at":         None,
        "finished_at":        None,
        "error":              None,
    }


class AppState:

    def __init__(self) -> None:
        self.db: Optional[LotteryDatabase] = None
        self.db_connected: bool = False

        base_dir     = _PARENT
        # Used only until the database is connected; after that draws come from the DB
        datasets_dir = os.path.join(base_dir, "datasets")
        candidates   = [os.path.join(datasets_dir, f) for f in ("_db_export.csv", "Lottery_2023_2030.csv")]
        dataset_path = next((p for p in candidates if os.path.exists(p)), candidates[0])

        self.mwf_predictor        = MWFPredictor(csv_path=dataset_path)
        self.animal_predictor     = AnimalNumberPredictor(csv_path=dataset_path)
        self.hybrid_predictor     = ARIMALSTMPredictor(csv_path=dataset_path)
        self.darts_predictor      = DartsPredictor()

        models_dir = os.path.join(base_dir, "models")
        os.makedirs(models_dir, exist_ok=True)

        self.mwf_model_path      = os.path.join(models_dir, "mwf_model.h5")
        self.mwf_scaler_path     = os.path.join(models_dir, "mwf_scaler.pkl")
        self.animal_model_path   = os.path.join(models_dir, "animal_number_model.h5")
        self.animal_scaler_path  = os.path.join(models_dir, "animal_number_scaler.pkl")
        self.hybrid_model_path   = os.path.join(models_dir, "hybrid_model.h5")
        self.hybrid_scaler_path  = os.path.join(models_dir, "hybrid_state.pkl")
        self.darts_model_path    = os.path.join(models_dir, "darts_model.pkl")
        # Records which draws each model was fitted on, so scores can use unseen draws
        self.meta_path           = os.path.join(models_dir, "training_meta.json")

        self.training_status: Dict[str, Dict[str, Any]] = {
            "six_digit": _empty_status("six_digit"),
            "animal":    _empty_status("animal"),
            "hybrid":    _empty_status("hybrid"),
            "darts":     _empty_status("darts"),
        }
        self._training_lock = threading.Lock()

        # ── Stop signals — one Event per model type ───────────────────────────
        self._stop_events: Dict[str, threading.Event] = {
            "six_digit": threading.Event(),
            "animal":    threading.Event(),
            "hybrid":    threading.Event(),
            "darts":     threading.Event(),
        }
        # Track the live training thread so we can detect if it died
        self._training_thread: Optional[threading.Thread] = None

    # ── DB ────────────────────────────────────────────────────────────────────

    def connect_db(self) -> bool:
        try:
            config = get_db_config()
            self.db = LotteryDatabase(**config)
            ok = self.db.create_pool()
            if ok:
                self.db.initialize_database()
                self._ensure_extra_tables()
                self.db_connected = True
                print("DB connected")
            return ok
        except Exception as exc:
            print(f"DB connection failed: {exc}")
            self.db_connected = False
            return False

    def disconnect_db(self) -> None:
        if self.db:
            self.db.close_pool()

    def _ensure_extra_tables(self) -> None:
        sql = """
        CREATE TABLE IF NOT EXISTS budget_records (
            id           SERIAL PRIMARY KEY,
            amount_lak   NUMERIC(12, 2) NOT NULL,
            note         TEXT,
            record_date  DATE NOT NULL DEFAULT CURRENT_DATE,
            created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS win_records (
            id              SERIAL PRIMARY KEY,
            prediction_id   INTEGER REFERENCES predictions(id) ON DELETE SET NULL,
            amount_won_lak  NUMERIC(12, 2) NOT NULL,
            note            TEXT,
            win_date        DATE NOT NULL DEFAULT CURRENT_DATE,
            created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_budget_date ON budget_records(record_date);
        CREATE INDEX IF NOT EXISTS idx_win_date    ON win_records(win_date);
        CREATE TABLE IF NOT EXISTS play_records (
            id              SERIAL PRIMARY KEY,
            play_date       DATE NOT NULL DEFAULT CURRENT_DATE,
            play_type       TEXT NOT NULL DEFAULT 'animal',
            numbers_played  TEXT NOT NULL,
            amount_lak      NUMERIC(12, 2) NOT NULL,
            actual_result   TEXT,
            outcome         TEXT DEFAULT 'pending',
            winnings_lak    NUMERIC(12, 2) DEFAULT 0,
            note            TEXT,
            created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_play_date ON play_records(play_date);
        CREATE TABLE IF NOT EXISTS app_settings (
            key        TEXT PRIMARY KEY,
            value      TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """
        with self.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql)
                defaults = [
                    ("monthly_budget_lak",    "1000000"),
                    ("research_enabled",      "true"),
                    ("research_provider",     "duckduckgo"),
                    ("research_api_key",      ""),
                    ("source_official",       "true"),
                    ("source_facebook",       "true"),
                    ("source_telegram",       "true"),
                    ("source_news",           "true"),
                    ("source_community",      "true"),
                    ("auto_research_enabled", "false"),
                    ("auto_research_time",    "20:00"),
                    ("result_time_lao",       "20:30"),
                ]
                for k, v in defaults:
                    cur.execute(
                        "INSERT INTO app_settings (key, value) VALUES (%s, %s)"
                        " ON CONFLICT (key) DO NOTHING",
                        (k, v),
                    )
            conn.commit()

    # ── Stage 2: Data Preparation — export DB to CSV ──────────────────────────

    def export_db_to_csv(self) -> str:
        import csv as _csv
        out_path = os.path.join(_PARENT, "datasets", "_db_export.csv")
        with self.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT year, month, month_name, date, day, lottery_result
                    FROM lottery_results
                    WHERE LENGTH(lottery_result) = 6
                    ORDER BY year, month, date
                """)
                rows = cur.fetchall()
        if len(rows) < 10:
            raise RuntimeError(
                f"Only {len(rows)} rows in DB — import your CSV first "
                "(Results page -> Import CSV)."
            )
        with open(out_path, "w", newline="", encoding="utf-8") as f:
            writer = _csv.writer(f)
            writer.writerow(["Year","Month","Month Name","Date","Day","Lottery Result"])
            for r in rows:
                writer.writerow([r[0], r[1], r[2] or "", r[3], r[4], r[5]])
        print(f"Exported {len(rows)} rows to {out_path}")
        return out_path

    # ── Draw history and evaluation ───────────────────────────────────────────

    def fetch_draws(self) -> tuple:
        """All valid draws, oldest first: (list of 'YYYY-MM-DD', digits array (n, 6))."""
        with self.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT year, month, date, lottery_result
                    FROM lottery_results
                    WHERE lottery_result ~ '^[0-9]{6}$'
                    ORDER BY year, month, date
                """)
                rows = cur.fetchall()
        return [f"{r[0]}-{r[1]:02d}-{r[2]:02d}" for r in rows], to_digits([r[3] for r in rows])

    def refresh_history(self, model_type: str) -> None:
        """Give a model the newest draws before it predicts."""
        if not self.db_connected:
            return
        _, digits = self.fetch_draws()
        if len(digits) < 20:
            return
        if model_type == "darts":
            self.darts_predictor.digits = digits
        elif model_type == "hybrid":
            self.hybrid_predictor.set_history(digits)
        else:
            self.mwf_predictor.set_history(digits)

    def _read_meta(self) -> Dict[str, Any]:
        try:
            with open(self.meta_path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _write_meta(self, model_type: str, fit_rows: Optional[int]) -> None:
        dates, _ = self.fetch_draws()
        meta = self._read_meta()
        meta[model_type] = {
            "fit_through": dates[min(fit_rows, len(dates)) - 1] if fit_rows else None,
            "trained_at":  datetime.utcnow().isoformat(timespec="seconds"),
        }
        with open(self.meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2)

    def evaluate(self, model_type: str, draws: int) -> Dict[str, Any]:
        """
        One prediction per draw for the last `draws` draws, each made only from the
        draws before it. Darts is retrained as it goes, so it never sees the answer.
        """
        dates, digits = self.fetch_draws()
        start = max(110, len(digits) - draws)
        if len(digits) - start < 1:
            raise ValueError(f"Need more than 110 draws to evaluate, found {len(digits)}.")

        if model_type == "darts":
            probs = self.darts_predictor.walk_forward(digits, start)
            pred  = np.stack([probs[p].argmax(axis=1) for p in range(6)], axis=1)
            fit_through = dates[start - 1]
        else:
            predictor   = self.hybrid_predictor if model_type == "hybrid" else self.mwf_predictor
            pred        = predictor.predict_history(digits, start)
            fit_through = self._read_meta().get(model_type, {}).get("fit_through")

        actual = digits[start:]
        result = score(pred, actual)
        # Draws the model weights have never been fitted on: the only fair test
        unseen = [i for i, d in enumerate(dates[start:]) if fit_through and d > fit_through]
        result["unseen"]      = score(pred[unseen], actual[unseen])
        result["fit_through"] = fit_through
        result["dates"]       = dates[start:]
        result["pred"]        = ["".join(map(str, p)) for p in pred]
        result["actual"]      = ["".join(map(str, a)) for a in actual]

        self.training_status[model_type].update({
            "eval_animal_acc":  result["animal"]["acc_pct"],
            "eval_exact_acc":   round(result["exact_hits"] / result["samples"] * 100, 1),
            "eval_samples":     result["samples"],
            "eval_animal_luck": result["animal"]["luck_pct"],
            "eval_verdict":     result["animal"]["verdict"],
        })
        return result

    def feedback_vs_luck(self) -> Dict[str, Any]:
        """Real predictions compared with luck. The same 2 digits picked twice for one draw count once."""
        with self.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT COUNT(*), COUNT(*) FILTER (WHERE hit) FROM (
                        SELECT f.actual_date, RIGHT(p.predicted_value, 2),
                               BOOL_OR(f.feedback_type IN ('exact', 'nearly', 'animal_match')) AS hit
                        FROM prediction_feedback f JOIN predictions p ON p.id = f.prediction_id
                        GROUP BY 1, 2
                    ) picks
                """)
                total, hits = cur.fetchone()
        return compare_with_luck(hits, total, LAST2_CHANCE)

    def _evaluate_after_training(self, model_type: str) -> None:
        try:
            r = self.evaluate(model_type, 30)
            print(f"Stage 5 backtest {model_type} ({r['samples']} draws): "
                  f"animal={r['animal']['acc_pct']}%  luck={r['animal']['luck_pct']}%")
        except Exception as exc:
            print(f"Backtest skipped: {exc}")

    # ── Startup model load ────────────────────────────────────────────────────

    def try_load_models(self) -> None:
        # Export the newest draws first: the 6-digit model needs a draw file to load
        if self.db_connected:
            try:
                csv_path = self.export_db_to_csv()
                self.mwf_predictor.csv_path    = csv_path
                self.hybrid_predictor.csv_path = csv_path
            except Exception as exc:
                print(f"Could not export draws, using {self.mwf_predictor.csv_path}: {exc}")

        # Load Darts LightGBM
        ok, msg = self.darts_predictor.load_model(self.darts_model_path)
        self.training_status["darts"]["is_trained"] = ok
        print("Darts LightGBM model loaded" if ok else f"Darts model not ready: {msg}")

        # Load 6-digit BiLSTM
        try:
            ok, msg = self.mwf_predictor.load_model(self.mwf_model_path, self.mwf_scaler_path)
            if ok:
                self.training_status["six_digit"]["is_trained"] = True
                self.training_status["animal"]["is_trained"]    = True
                print("6-digit BiLSTM model loaded")
            else:
                print(f"BiLSTM model not ready: {msg}")
        except Exception as exc:
            print(f"Could not load BiLSTM model (needs training): {exc}")

        # Load hybrid ARIMA+LSTM
        try:
            ok, msg = self.hybrid_predictor.load_model(
                self.hybrid_model_path, self.hybrid_scaler_path
            )
            if ok:
                self.training_status["hybrid"]["is_trained"] = True
                print("Hybrid ARIMA+LSTM model loaded")
            else:
                print(f"Hybrid model not ready: {msg}")
        except Exception as exc:
            print(f"Could not load hybrid model (needs training): {exc}")

    # ── Stop training ─────────────────────────────────────────────────────────

    def stop_training(self, model_type: str) -> bool:
        """Signal the running training thread to stop after the current epoch."""
        if not self.training_status[model_type].get("is_training"):
            return False
        self._stop_events[model_type].set()
        print(f"Stop signal sent for {model_type} training")
        return True

    def is_training_dead(self, model_type: str) -> bool:
        """Return True if is_training=True but the thread has already exited."""
        if not self.training_status[model_type].get("is_training"):
            return False
        if self._training_thread is None:
            return True
        return not self._training_thread.is_alive()

    def reset_dead_training(self, model_type: str) -> None:
        """Reset a stuck is_training flag when the thread is confirmed dead."""
        self.training_status[model_type].update({
            "is_training":  False,
            "progress_pct": 0,
            "finished_at":  datetime.utcnow().isoformat(),
            "error":        "Training thread exited unexpectedly. Please retrain.",
        })
        print(f"Reset dead training flag for {model_type}")

    # ── Stage 4: Training ─────────────────────────────────────────────────────

    def start_training(self, model_type: str, epochs: int, batch_size: int,
                       learning_rate: float, fine_tune: bool = False) -> bool:
        """
        Launch background training thread. Returns False if already running.
        fine_tune=True continues from the current 6-digit model instead of rebuilding it.
        """
        # Auto-reset if thread died without cleaning up
        if self.is_training_dead(model_type):
            self.reset_dead_training(model_type)

        with self._training_lock:
            if self.training_status[model_type]["is_training"]:
                return False
            self._stop_events[model_type].clear()
            self.training_status[model_type] = {
                **_empty_status(model_type, epochs),
                "is_training": True,
                # During fine-tuning the current model stays usable
                "is_trained":  fine_tune,
                "started_at":  datetime.utcnow().isoformat(),
            }

        args = (model_type, epochs, batch_size, learning_rate)
        if model_type == "hybrid":
            target = self._run_hybrid_training
        elif model_type == "darts":
            target, args = self._run_darts_training, ()
        else:
            target, args = self._run_training, args + (fine_tune,)
        t = threading.Thread(
            target=target,
            args=args,
            daemon=True,
            name=f"training-{model_type}",
        )
        self._training_thread = t
        t.start()
        print(f"Training thread started: {t.name} ({epochs} epochs)")
        return True

    def _run_darts_training(self) -> None:
        """Worker for the Darts LightGBM model: six small models, takes seconds."""
        st, stop_event = self.training_status["darts"], self._stop_events["darts"]

        def on_progress(done: int, total: int) -> bool:
            st.update({"current_epoch": done, "progress_pct": round(done / total * 100)})
            return not stop_event.is_set()

        try:
            _, digits = self.fetch_draws()
            finished = self.darts_predictor.train(digits, on_progress)
            if finished:
                self.darts_predictor.save_model(self.darts_model_path)
                self._evaluate_after_training("darts")
            st.update({
                "is_trained": self.darts_predictor.models is not None,
                "error": None if finished else "Stopped by user. The previous model was kept.",
            })
        except Exception as exc:
            import traceback
            traceback.print_exc()
            st.update({"is_trained": self.darts_predictor.models is not None, "error": str(exc)})
        finally:
            st.update({"is_training": False, "finished_at": datetime.utcnow().isoformat()})
            stop_event.clear()

    def _run_training(self, model_type: str, epochs: int, batch_size: int,
                      learning_rate: float, fine_tune: bool = False) -> None:
        """Worker — runs on background thread. Stages 2, 4, 5."""
        train_loss_hist: list = []
        val_loss_hist:   list = []
        stop_event = self._stop_events[model_type]

        try:
            # ── Stage 2: export DB to CSV ─────────────────────────────────────
            print("Stage 2: exporting DB to CSV...")
            csv_path = self.export_db_to_csv()
            self.mwf_predictor.csv_path = csv_path

            # ── Stage 4: Keras epoch callback ─────────────────────────────────
            try:
                from tensorflow.keras.callbacks import LambdaCallback, Callback
            except ImportError:
                from keras.callbacks import LambdaCallback, Callback

            class StopOnSignal(Callback):
                """Keras callback that stops training when stop_event is set."""
                def __init__(self, event: threading.Event):
                    super().__init__()
                    self.event = event

                def on_epoch_end(self, epoch, logs=None):
                    if self.event.is_set():
                        print("Stop signal received — halting training after this epoch")
                        self.model.stop_training = True

            def on_epoch_end(epoch, logs):
                completed = epoch + 1
                pct       = round(completed / epochs * 100)
                loss      = logs.get("loss")
                val_loss  = logs.get("val_loss")
                if loss     is not None: train_loss_hist.append(round(float(loss),     6))
                if val_loss is not None: val_loss_hist.append(round(float(val_loss),   6))
                self.training_status[model_type].update({
                    "current_epoch":      completed,
                    "progress_pct":       pct,
                    "last_loss":          round(float(loss),     6) if loss     is not None else None,
                    "last_val_loss":      round(float(val_loss), 6) if val_loss is not None else None,
                    "train_loss_history": train_loss_hist[-50:],
                    "val_loss_history":   val_loss_hist[-50:],
                })
                if completed % 10 == 0 or completed == epochs:
                    vl = f"  val={val_loss:.6f}" if val_loss else ""
                    print(f"  epoch {completed}/{epochs}  loss={loss:.6f}{vl}  ({pct}%)")

            # ── Stage 4: train ────────────────────────────────────────────────
            callbacks = [LambdaCallback(on_epoch_end=on_epoch_end), StopOnSignal(stop_event)]
            if fine_tune:
                print(f"Stage 4: fine-tuning the current model ({epochs} epochs)...")
                self.mwf_predictor.fine_tune(
                    epochs=epochs, batch_size=batch_size,
                    learning_rate=learning_rate, callbacks=callbacks,
                )
            else:
                print(f"Stage 4: training ({epochs} epochs, val_split=0.2)...")
                self.mwf_predictor.train(
                    epochs=epochs, batch_size=batch_size, learning_rate=learning_rate,
                    verbose=0, callbacks=callbacks, validation_split=0.2,
                )

            # ── Check if stopped early ────────────────────────────────────────
            was_stopped = stop_event.is_set()

            # ── Save weights ──────────────────────────────────────────────────
            print("Saving model...")
            self.mwf_predictor.save_model(self.mwf_model_path, self.mwf_scaler_path)

            self._write_meta("six_digit", self.mwf_predictor.fit_rows)

            # ── Stage 5: backtest on last 30 draws ────────────────────────────
            self._evaluate_after_training("six_digit")

            # ── Mark complete (or stopped) ────────────────────────────────────
            completed_epochs = self.training_status[model_type].get("current_epoch", epochs)
            self.training_status[model_type].update({
                "is_training":        False,
                "is_trained":         True,
                "progress_pct":       100 if not was_stopped else self.training_status[model_type].get("progress_pct", 0),
                "finished_at":        datetime.utcnow().isoformat(),
                "error":              "Stopped by user." if was_stopped else None,
                "train_loss_history": train_loss_hist[-50:],
                "val_loss_history":   val_loss_hist[-50:],
            })
            if model_type == "six_digit":
                self.training_status["animal"].update({
                    "is_trained":  True,
                    "finished_at": datetime.utcnow().isoformat(),
                })
            if was_stopped:
                print(f"Training stopped by user at epoch {completed_epochs}/{epochs}. Model saved.")
            else:
                print(f"Training complete — {model_type} model ready.")

        except Exception as exc:
            import traceback
            traceback.print_exc()
            self.training_status[model_type].update({
                "is_training":  False,
                "is_trained":   fine_tune,   # a failed fine-tune keeps the old model
                "progress_pct": 0,
                "finished_at":  datetime.utcnow().isoformat(),
                "error":        str(exc),
            })
            print(f"Training failed: {exc}")
        finally:
            # Always clear the stop event so next run starts clean
            stop_event.clear()


    # ── Hybrid ARIMA+LSTM training ────────────────────────────────────────────

    def _run_hybrid_training(self, model_type: str, epochs: int,
                             batch_size: int, learning_rate: float) -> None:
        """Background worker for the hybrid ARIMA+LSTM model."""
        train_loss_hist: list = []
        val_loss_hist:   list = []
        stop_event = self._stop_events[model_type]

        try:
            # Export fresh DB data
            print("Hybrid Stage 2: exporting DB to CSV...")
            csv_path = self.export_db_to_csv()
            self.hybrid_predictor.csv_path = csv_path

            try:
                from tensorflow.keras.callbacks import LambdaCallback, Callback
            except ImportError:
                from keras.callbacks import LambdaCallback, Callback

            class StopOnSignal(Callback):
                def __init__(self, event):
                    super().__init__()
                    self.event = event
                def on_epoch_end(self, epoch, logs=None):
                    if self.event.is_set():
                        print("Hybrid: stop signal received")
                        self.model.stop_training = True

            def on_epoch_end(epoch, logs):
                completed = epoch + 1
                pct       = round(completed / epochs * 100)
                loss      = logs.get("loss")
                val_loss  = logs.get("val_loss")
                if loss     is not None: train_loss_hist.append(round(float(loss),     6))
                if val_loss is not None: val_loss_hist.append(round(float(val_loss),   6))
                self.training_status[model_type].update({
                    "current_epoch":      completed,
                    "progress_pct":       pct,
                    "last_loss":          round(float(loss),     6) if loss     is not None else None,
                    "last_val_loss":      round(float(val_loss), 6) if val_loss is not None else None,
                    "train_loss_history": train_loss_hist[-50:],
                    "val_loss_history":   val_loss_hist[-50:],
                })
                if completed % 10 == 0 or completed == epochs:
                    vl = f"  val={val_loss:.6f}" if val_loss else ""
                    print(f"  hybrid epoch {completed}/{epochs}  loss={loss:.6f}{vl}  ({pct}%)")

            print(f"Hybrid Stage 4: training ({epochs} epochs)...")
            self.hybrid_predictor.train(
                epochs=epochs,
                batch_size=batch_size,
                learning_rate=learning_rate,
                verbose=0,
                callbacks=[
                    LambdaCallback(on_epoch_end=on_epoch_end),
                    StopOnSignal(stop_event),
                ],
                validation_split=0.2,
            )

            was_stopped = stop_event.is_set()

            print("Hybrid: saving model...")
            self.hybrid_predictor.save_model(
                self.hybrid_model_path, self.hybrid_scaler_path
            )

            self._write_meta("hybrid", self.hybrid_predictor.fit_rows)
            self._evaluate_after_training("hybrid")

            self.training_status[model_type].update({
                "is_training":        False,
                "is_trained":         True,
                "progress_pct":       100 if not was_stopped else self.training_status[model_type].get("progress_pct", 0),
                "finished_at":        datetime.utcnow().isoformat(),
                "error":              "Stopped by user." if was_stopped else None,
                "train_loss_history": train_loss_hist[-50:],
                "val_loss_history":   val_loss_hist[-50:],
            })
            print(f"Hybrid training {'stopped' if was_stopped else 'complete'}.")

        except Exception as exc:
            import traceback
            traceback.print_exc()
            self.training_status[model_type].update({
                "is_training":  False,
                "is_trained":   False,
                "progress_pct": 0,
                "finished_at":  datetime.utcnow().isoformat(),
                "error":        str(exc),
            })
            print(f"Hybrid training failed: {exc}")
        finally:
            stop_event.clear()


# ── Singleton ─────────────────────────────────────────────────────────────────
app_state = AppState()
