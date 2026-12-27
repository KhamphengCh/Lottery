"""
/api/results -- CRUD for lottery draw results.
"""

from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, HTTPException, Query, UploadFile, File
import tempfile, os

from psycopg2.extras import RealDictCursor

from api.core.state import app_state
from api.models.schemas import (
    LotteryResultCreate,
    LotteryResultUpdate,
    LotteryResultOut,
    ResultsListResponse,
    ResultStatsResponse,
    MessageResponse,
)

router = APIRouter(prefix="/results", tags=["Results"])


# -- Auto-feedback helper -----------------------------------------------------

def _auto_feedback(year: int, month: int, date: int, lottery_result: str) -> int:
    if not app_state.db_connected:
        return 0

    draw_date    = f"{year}-{month:02d}-{date:02d}"
    actual_len   = len(lottery_result)
    actual_last2 = int(lottery_result[-2:]) if actual_len >= 2 else -1

    sql_find = """
        SELECT p.id, p.prediction_type, p.predicted_value
        FROM   predictions p
        LEFT   JOIN prediction_feedback pf ON pf.prediction_id = p.id
        WHERE  DATE(p.prediction_date) = %s
          AND  pf.id IS NULL
    """
    sql_insert = """
        INSERT INTO prediction_feedback
            (prediction_id, actual_result, actual_date,
             feedback_type, match_quality, learning_rate)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT DO NOTHING
    """

    count = 0
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql_find, (draw_date,))
                preds = cur.fetchall()

            for p in preds:
                val        = p["predicted_value"] or ""
                pred_last2 = int(val[-2:]) if len(val) >= 2 else -2

                if p["prediction_type"] != "animal":   # six_digit, hybrid, darts
                    if val == lottery_result:
                        ftype = "exact"
                    elif pred_last2 == actual_last2:
                        ftype = "nearly"
                    else:
                        ftype = "failed"
                else:
                    ftype = "exact" if pred_last2 == actual_last2 else "miss"

                with conn.cursor() as wc:
                    wc.execute(sql_insert, (
                        p["id"], lottery_result, draw_date, ftype, ftype, 0.0001,
                    ))
                count += 1

            conn.commit()
    except Exception:
        pass

    return count


def _db():
    if not app_state.db_connected:
        raise HTTPException(status_code=503, detail="Database not connected")
    return app_state.db


# -- List results -------------------------------------------------------------

@router.get("", response_model=ResultsListResponse)
def list_results(
    limit: int = Query(default=100, ge=1, le=5000),
    start_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    end_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
):
    """Return lottery results, newest first."""
    db = _db()
    try:
        sql = """
            SELECT id, year, month, month_name, date, day,
                   lottery_result, source, created_at
            FROM lottery_results
            WHERE 1=1
        """
        params = []
        if start_date:
            sql += " AND make_date(year, month, date) >= %s"
            params.append(start_date)
        if end_date:
            sql += " AND make_date(year, month, date) <= %s"
            params.append(end_date)
        sql += " ORDER BY year DESC, month DESC, date DESC LIMIT %s"
        params.append(limit)

        with db.get_connection() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, params)
                rows = cur.fetchall()

        items = [
            LotteryResultOut(
                id=int(r["id"]),
                year=int(r["year"]),
                month=int(r["month"]),
                month_name=r["month_name"],
                date=int(r["date"]),
                day=str(r["day"]),
                lottery_result=str(r["lottery_result"]),
                source=str(r["source"]) if r["source"] else "import",
                created_at=r["created_at"],
            )
            for r in rows
        ]
        return ResultsListResponse(total=len(items), results=items)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# -- Stats --------------------------------------------------------------------

@router.get("/stats", response_model=ResultStatsResponse)
def get_stats(days: int = Query(default=365, ge=1)):
    """Summary statistics for the last N days."""
    db = _db()
    raw = db.get_statistics(days)
    return ResultStatsResponse(
        total_results=raw.get("total_results", 0),
        earliest_date=str(raw.get("earliest_date", "")) if raw.get("earliest_date") else None,
        latest_date=str(raw.get("latest_date", "")) if raw.get("latest_date") else None,
        years_covered=raw.get("years_covered", 0),
    )


# -- Add single result --------------------------------------------------------

@router.post("", response_model=MessageResponse, status_code=201)
def add_result(body: LotteryResultCreate):
    """Add a verified lottery draw result."""
    db = _db()
    ok, result = db.add_lottery_result(
        year=body.year,
        month=body.month,
        date=body.date,
        day=body.day,
        lottery_result=body.lottery_result,
        source=body.source,
    )
    if not ok:
        raise HTTPException(status_code=400, detail=str(result))

    scored = _auto_feedback(body.year, body.month, body.date, body.lottery_result)
    suffix = f" - {scored} prediction(s) auto-scored" if scored else ""
    return MessageResponse(message=f"Result saved (id={result}){suffix}")


# -- Update result ------------------------------------------------------------

@router.put("/{result_id}", response_model=MessageResponse)
def update_result(result_id: int, body: LotteryResultUpdate):
    """Update fields on an existing result."""
    db = _db()
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")

    set_clauses = ", ".join(f"{k} = %s" for k in updates)
    values = list(updates.values()) + [result_id]
    sql = f"UPDATE lottery_results SET {set_clauses}, updated_at = CURRENT_TIMESTAMP WHERE id = %s"

    try:
        with db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, values)
                if cur.rowcount == 0:
                    raise HTTPException(status_code=404, detail="Result not found")
            conn.commit()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    return MessageResponse(message="Result updated successfully")


# -- Delete result ------------------------------------------------------------

@router.delete("/{result_id}", response_model=MessageResponse)
def delete_result(result_id: int):
    """Delete a result by ID."""
    db = _db()
    try:
        with db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM lottery_results WHERE id = %s", (result_id,))
                if cur.rowcount == 0:
                    raise HTTPException(status_code=404, detail="Result not found")
            conn.commit()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return MessageResponse(message=f"Result {result_id} deleted")


# -- CSV import ---------------------------------------------------------------

@router.post("/import-csv", response_model=MessageResponse)
async def import_csv(file: UploadFile = File(...)):
    """Bulk-import lottery results from a CSV file."""
    db = _db()
    contents = await file.read()
    with tempfile.NamedTemporaryFile(delete=False, suffix=".csv") as tmp:
        tmp.write(contents)
        tmp_path = tmp.name

    inserted = 0
    skipped  = 0
    try:
        import csv
        with open(tmp_path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            with db.get_connection() as conn:
                with conn.cursor() as cur:
                    for row in reader:
                        try:
                            year   = int(row.get("Year", 0))
                            month  = int(row.get("Month", 0))
                            date   = int(row.get("Date", 0))
                            day    = str(row.get("Day", "")).strip()
                            result = str(row.get("Lottery Result", "")).strip().lstrip("'")
                            month_name = str(row.get("Month Name", "")).strip()

                            if not result or len(result) != 6 or not result.isdigit():
                                skipped += 1
                                continue

                            cur.execute(
                                """INSERT INTO lottery_results
                                   (year, month, month_name, date, day, lottery_result, source)
                                   VALUES (%s,%s,%s,%s,%s,%s,'csv_import')
                                   ON CONFLICT (year, month, date) DO NOTHING""",
                                (year, month, month_name, date, day, result),
                            )
                            if cur.rowcount:
                                inserted += 1
                            else:
                                skipped += 1
                        except Exception:
                            skipped += 1
                conn.commit()
    finally:
        os.unlink(tmp_path)

    return MessageResponse(
        message=f"CSV import complete: {inserted} inserted, {skipped} skipped/duplicate"
    )


# ── Fetch latest result from internet ─────────────────────────────────────────

@router.get("/fetch-latest")
async def fetch_latest_result():
    """
    Scrape the latest Lao 6-digit lottery result from mthai.com.
    Returns the result for user confirmation — does NOT save to DB.
    """
    import httpx
    import re
    import json
    from datetime import date, datetime

    url = "https://mthai.com/lotto/%E0%B8%AB%E0%B8%A7%E0%B8%A2%E0%B8%A5%E0%B8%B2%E0%B8%A7"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept-Language": "th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7",
        "Accept-Encoding": "gzip, deflate, br",
        "Referer": "https://www.google.com/",
    }

    try:
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            html = resp.text
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Cannot reach mthai.com: {exc}")

    six_digit: str | None = None

    # ── Strategy 1: BeautifulSoup — next-sibling traversal from "เลข 6 ตัว" ──
    try:
        from bs4 import BeautifulSoup
        try:
            soup = BeautifulSoup(html, "lxml")
        except Exception:
            soup = BeautifulSoup(html, "html.parser")

        # Find ANY element whose text contains "เลข 6 ตัว" (the 6-digit heading)
        for tag in soup.find_all(string=re.compile(r"เลข\s*6\s*ตัว")):
            parent = tag.parent  # e.g. <h3>หวยลาวเลข 6 ตัว</h3>
            # The 6-digit number is in the NEXT sibling element, not a parent
            for sib in parent.find_next_siblings(limit=5):
                text = sib.get_text(strip=True).replace(",", "").replace(" ", "")
                # Direct 6-digit match
                if re.match(r"^\d{6}$", text):
                    six_digit = text
                    break
                # Number is inside a <strong>/<b>/<span> child
                for inner in sib.find_all(["strong", "b", "span", "p", "h3", "h4"]):
                    t = inner.get_text(strip=True).replace(",", "")
                    if re.match(r"^\d{6}$", t):
                        six_digit = t
                        break
                if six_digit:
                    break
            if six_digit:
                break
    except Exception:
        pass

    # ── Strategy 2: Direct HTML string search after "เลข 6 ตัว" keyword ──────
    if not six_digit:
        # Find the keyword position, then scan the next 600 chars of raw HTML
        anchor = "เลข 6 ตัว"
        idx = html.find(anchor)
        if idx == -1:
            anchor = "เลข6ตัว"
            idx = html.find(anchor)
        if idx != -1:
            window = html[idx: idx + 600]
            # Look for a standalone 6-digit number inside an HTML tag
            m = re.search(
                r"<(?:strong|b|h\d|p|span)[^>]*>\s*(\d{6})\s*</",
                window, re.IGNORECASE
            )
            if not m:
                # Looser: any 6-digit group not adjacent to more digits
                m = re.search(r"(?<!\d)(\d{6})(?!\d)", window)
            if m:
                six_digit = m.group(1)

    # ── Strategy 3: JSON blobs embedded in page (Next.js / WordPress REST) ───
    if not six_digit:
        for json_str in re.findall(r'\{[^{}]{20,5000}\}', html):
            try:
                obj = json.loads(json_str)
                text = json.dumps(obj)
                m = re.search(r'"(?:result|lottery|lao)[^"]*"\s*:\s*"(\d{6})"', text, re.I)
                if m:
                    six_digit = m.group(1)
                    break
            except Exception:
                continue

    # ── Strategy 4: Most frequent 6-digit number on the page ─────────────────
    if not six_digit:
        candidates = re.findall(r"(?<!\d)(\d{6})(?!\d)", html)
        if candidates:
            from collections import Counter
            # Skip years (202x, 256x Buddhist era) and keep only plausible results
            freq = Counter(
                c for c in candidates
                if not c.startswith(("202", "256", "257", "201", "200"))
            )
            if freq:
                six_digit = freq.most_common(1)[0][0]
            else:
                # Fallback: any 6-digit candidate
                non_year = [c for c in candidates if not c.startswith("20")]
                if non_year:
                    six_digit = Counter(non_year).most_common(1)[0][0]

    if not six_digit:
        raise HTTPException(
            status_code=404,
            detail=(
                "Could not extract the 6-digit lottery result from mthai.com. "
                "The page layout may have changed. Please add the result manually."
            ),
        )

    # ── Build date metadata ────────────────────────────────────────────────────
    today = date.today()
    day_names = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]
    day_name  = day_names[today.weekday()]

    # Try to parse a draw date from the page title / meta
    draw_year, draw_month, draw_day = today.year, today.month, today.day
    thai_months = {
        "มกราคม": 1, "กุมภาพันธ์": 2, "มีนาคม": 3, "เมษายน": 4,
        "พฤษภาคม": 5, "มิถุนายน": 6, "กรกฎาคม": 7, "สิงหาคม": 8,
        "กันยายน": 9, "ตุลาคม": 10, "พฤศจิกายน": 11, "ธันวาคม": 12,
    }
    date_match = re.search(
        r"(\d{1,2})\s+(" + "|".join(thai_months) + r")\s+(\d{4})",
        html,
    )
    if date_match:
        d, mname, y = date_match.group(1), date_match.group(2), date_match.group(3)
        thai_year = int(y)
        # Convert Buddhist Era → CE if needed
        ce_year = thai_year - 543 if thai_year > 2500 else thai_year
        draw_year  = ce_year
        draw_month = thai_months[mname]
        draw_day   = int(d)
        draw_date  = date(draw_year, draw_month, draw_day)
        day_name   = day_names[draw_date.weekday()]

    return {
        "result":     six_digit,
        "year":       draw_year,
        "month":      draw_month,
        "date":       draw_day,
        "day":        day_name,
        "source":     "mthai",
        "fetched_at": datetime.utcnow().isoformat() + "Z",
    }
