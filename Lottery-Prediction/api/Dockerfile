# ── FastAPI service ───────────────────────────────────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# Install system deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies (API only — root requirements.txt is for Streamlit)
COPY api/requirements.txt      /app/api/requirements.txt

RUN pip install --no-cache-dir -r /app/api/requirements.txt

# Copy the whole Lottery-Prediction project so the api package can import sibling modules
COPY . /app

EXPOSE 8000

CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
