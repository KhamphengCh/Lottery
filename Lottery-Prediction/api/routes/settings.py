"""
/api/settings — Read and write application settings.

Settings are stored in the app_settings key-value table.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Dict

from api.core.state import app_state

router = APIRouter(prefix="/settings", tags=["Settings"])


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


def _get_all() -> Dict[str, str]:
    with app_state.db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, value FROM app_settings ORDER BY key")
            return {row[0]: row[1] or "" for row in cur.fetchall()}


# ── Schemas ───────────────────────────────────────────────────────────────────

class SettingsResponse(BaseModel):
    settings: Dict[str, str]


class SettingsUpdate(BaseModel):
    settings: Dict[str, str]


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("", response_model=SettingsResponse)
def get_settings():
    """Return all application settings."""
    _db()
    try:
        return SettingsResponse(settings=_get_all())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.put("", response_model=SettingsResponse)
def update_settings(body: SettingsUpdate):
    """Update one or more settings. Only provided keys are changed."""
    _db()
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor() as cur:
                for k, v in body.settings.items():
                    cur.execute(
                        """
                        INSERT INTO app_settings (key, value, updated_at)
                        VALUES (%s, %s, NOW())
                        ON CONFLICT (key) DO UPDATE
                          SET value = EXCLUDED.value,
                              updated_at = NOW()
                        """,
                        (k, v),
                    )
            conn.commit()
        return SettingsResponse(settings=_get_all())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
