"""
Import Lottery_2023_2030.csv into PostgreSQL.

Run from inside Docker:
    docker-compose exec api python /app/import_dataset.py

Or directly on host (if psycopg2 installed):
    python import_dataset.py
"""

import csv
import os
import re
import sys

import psycopg2

# ── Database connection ────────────────────────────────────────────────────────
# When run inside Docker (exec api), host = 'postgres'.
# When run on host directly, host = 'localhost'.
DB = {
    "host":     os.getenv("DB_HOST",     "postgres"),
    "port":     int(os.getenv("DB_PORT", "5432")),
    "dbname":   os.getenv("DB_NAME",     "lottery_db"),
    "user":     os.getenv("DB_USER",     "lottery_user"),
    "password": os.getenv("DB_PASSWORD", "lottery_pass"),
}

# ── CSV location ───────────────────────────────────────────────────────────────
HERE    = os.path.dirname(os.path.abspath(__file__))
CSV_PATH = os.path.join(HERE, "datasets", "Lottery_2023_2030.csv")

VALID_RESULT = re.compile(r"^\d{1,6}$")

def main():
    print(f"Connecting to {DB['host']}:{DB['port']}/{DB['dbname']} …")
    conn = psycopg2.connect(**DB)
    cur  = conn.cursor()

    # Make sure table exists (should already from init_db.sql, but just in case)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS lottery_results (
            id             SERIAL PRIMARY KEY,
            year           INTEGER NOT NULL,
            month          INTEGER NOT NULL,
            month_name     TEXT,
            date           INTEGER NOT NULL,
            day            TEXT    NOT NULL,
            lottery_result TEXT    NOT NULL,
            source         TEXT    DEFAULT 'csv_import',
            created_at     TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (year, month, date)
        )
    """)
    conn.commit()

    inserted = skipped = invalid = 0

    with open(CSV_PATH, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            result_raw = row.get("Lottery Result", "").strip().strip("\r")

            # Skip rows without a valid lottery result
            if not result_raw or not VALID_RESULT.match(result_raw):
                invalid += 1
                continue

            # Zero-pad to 6 digits (e.g. Excel may drop leading zeros)
            result = result_raw.zfill(6)

            year       = int(row["Year"])
            month      = int(row["Month"])
            month_name = row.get("Month Name", "").strip()
            date       = int(row["Date"])
            day        = row["Day"].strip()

            try:
                cur.execute("""
                    INSERT INTO lottery_results
                        (year, month, month_name, date, day, lottery_result, source)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (year, month, date) DO NOTHING
                """, (year, month, month_name, date, day, result, "csv_import"))

                if cur.rowcount == 1:
                    inserted += 1
                else:
                    skipped += 1      # already existed

            except Exception as e:
                print(f"  ⚠  Row {year}-{month}-{date}: {e}")
                conn.rollback()
                continue

    conn.commit()
    cur.close()
    conn.close()

    print(f"\n✅ Done!")
    print(f"   Inserted : {inserted}")
    print(f"   Skipped  : {skipped}  (duplicates)")
    print(f"   Invalid  : {invalid}  (future/empty results)")

if __name__ == "__main__":
    main()
