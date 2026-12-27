"""
Lao Lottery Prediction — FastAPI Backend
=========================================
Run locally:  uvicorn api.main:app --reload --port 8000
Docs:         http://localhost:8000/docs
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.core.state import app_state
from api.routes import (
    results, predictions, training, feedback,
    analytics, budget, plays, settings, research, backup, monitoring,
)


# ── Lifespan (startup / shutdown) ────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Starting Lao Lottery API...")
    app_state.connect_db()
    app_state.try_load_models()
    yield
    app_state.disconnect_db()
    print("Lao Lottery API shut down")


# ── App factory ───────────────────────────────────────────────────────────────

app = FastAPI(
    title="Lao Lottery Prediction API",
    description=(
        "REST API for the Lao Lottery AI-assisted prediction platform.\n\n"
        "Endpoints: /api/results, /api/predictions, /api/training, "
        "/api/feedback, /api/analytics, /api/budget, /api/monitoring"
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# ── CORS ─────────────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────

API_PREFIX = "/api"

app.include_router(results.router,     prefix=API_PREFIX)
app.include_router(predictions.router, prefix=API_PREFIX)
app.include_router(training.router,    prefix=API_PREFIX)
app.include_router(feedback.router,    prefix=API_PREFIX)
app.include_router(analytics.router,   prefix=API_PREFIX)
app.include_router(budget.router,      prefix=API_PREFIX)
app.include_router(plays.router,       prefix=API_PREFIX)
app.include_router(settings.router,    prefix=API_PREFIX)
app.include_router(research.router,    prefix=API_PREFIX)
app.include_router(backup.router,      prefix=API_PREFIX)
app.include_router(monitoring.router,  prefix=API_PREFIX)


# ── Health checks ─────────────────────────────────────────────────────────────

@app.get("/", tags=["Health"])
def root():
    return {
        "service": "Lao Lottery Prediction API",
        "version": "1.0.0",
        "status": "online",
        "db_connected": app_state.db_connected,
        "models": {
            "six_digit_trained": app_state.training_status["six_digit"]["is_trained"],
            "animal_trained":    app_state.training_status["animal"]["is_trained"],
        },
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
def health():
    return {
        "ok": True,
        "db": app_state.db_connected,
        "six_digit_model": app_state.training_status["six_digit"]["is_trained"],
        "animal_model":    app_state.training_status["animal"]["is_trained"],
    }
