# Lao Lottery AI

Next.js dashboard + FastAPI backend + PostgreSQL.

| Part | Folder / service | Port |
|------|------------------|------|
| Dashboard (Next.js) | `animal-number-prediction/` | 3000 (dev) / 4000 (Docker) |
| API (FastAPI) | `api/` — compose service `api` | 8000 |
| Database | compose service `postgres` | 5432 |
| pgAdmin (optional) | compose service `pgadmin` | 5050 |

## Run

Backend + database:

```
docker compose up -d --build
```

Dashboard (in `animal-number-prediction/`): double-click `start-dev.bat`, or run `pnpm dev`.
The dashboard reads the API address from `NEXT_PUBLIC_API_URL` in `animal-number-prediction/.env.local` (default `http://localhost:8000`).

Dashboard in Docker: `animal-number-prediction/run-docker.bat` (http://localhost:4000).

## Layout

- `api/` — FastAPI routes (results, predictions, training, budget, plays, analytics, monitoring, backup…)
- `mwf_predictor.py`, `animal_number_predictor.py`, `arima_lstm_predictor.py` — prediction models used by the API
- `darts_predictor.py` — Darts LightGBM model (trains in seconds)
- `api/core/evaluation.py` — scores predictions beside what pure luck gives
- `sync_results.py`, `datasets/results_update.csv` — bring the draw table up to date
- `database.py`, `init_db.sql` — PostgreSQL access and schema
- `models/` — trained model files (loaded by the API)
- `datasets/` — lottery data (`Lottery_2023_2030.csv` etc.)
- `import_data.bat|ps1`, `import_dataset.py` — import CSV data into the database
- `backup.ps1`, `restore.ps1` — back up / restore through the API

The old Streamlit app (port 8501) has been removed.

## Update and undo

| Double-click | What it does |
|------|------|
| `apply-update.bat` | Rebuilds the API, previews the draw changes, then applies them after you confirm |
| `restore-draws.bat` | Puts the draw table back from a backup in `datasets/results_backups/` |
| `restore-code.bat` | Puts the code back as it was before 27 December 2026 |

## Full backup and restore

Use the Settings page, or `.\backup.ps1` and `.\restore.ps1 -BackupFile <zip>`. A backup holds the draws, predictions,
feedback, play log, win records, budget, settings and all trained models. Restore adds missing rows, keeps existing rows
and replaces the model files.

## Reading the scores

Lottery draws are random, so every score is shown beside pure luck: 1% for the last 2 digits and up to 3% for an animal.
"Same as luck" is the normal result and is not a reason to retrain. A result above luck must be confirmed on new draws.
