"""
Bring lottery_results up to date from datasets/results_update.csv.

    python sync_results.py                    preview only, changes nothing
    python sync_results.py --apply            back up the table, then apply
    python sync_results.py --restore latest   put the table back as it was before the last update
    python sync_results.py --restore FILE     restore a chosen backup

The update file has the columns: Action, Date, Old Result, Result, Source
    Add     insert a missing draw
    Update  correct a result, only if the database still has the old value
    Remove  delete a duplicate, only if the database still has that value
Anything different in the database is reported and left alone.
"""

import argparse
import csv
import glob
import os
import sys
from datetime import date, datetime

import psycopg2

HERE = os.path.dirname(os.path.abspath(__file__))
UPDATE_FILE = os.path.join(HERE, "datasets", "results_update.csv")
BACKUP_DIR = os.path.join(HERE, "datasets", "results_backups")
COLUMNS = ["id", "year", "month", "month_name", "date", "day",
           "lottery_result", "created_at", "updated_at", "source"]


def connect():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"), port=int(os.getenv("DB_PORT", "5432")),
        dbname=os.getenv("DB_NAME", "lottery_db"), user=os.getenv("DB_USER", "lottery_user"),
        password=os.getenv("DB_PASSWORD", "lottery_pass"),
    )


def plan(cur):
    """Compare the update file with the database. Returns (changes, conflicts, already_done)."""
    cur.execute("SELECT year, month, date, lottery_result FROM lottery_results")
    current = {date(y, m, d): r for y, m, d, r in cur.fetchall()}
    changes, conflicts, done = [], [], 0
    with open(UPDATE_FILE, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            action, day = row["Action"], date.fromisoformat(row["Date"])
            old, new, have = row["Old Result"], row["Result"], current.get(day)
            if action == "Remove":
                if have is None:
                    done += 1
                elif have == old:
                    changes.append((action, day, old, new, row["Source"]))
                else:
                    conflicts.append((action, day, old, new, have))
            elif have == new:
                done += 1
            elif (action == "Add" and have is None) or (action == "Update" and have in (old, None)):
                changes.append((action, day, old, new, row["Source"]))
            else:
                conflicts.append((action, day, old, new, have))
    return changes, conflicts, done


def backup(cur):
    os.makedirs(BACKUP_DIR, exist_ok=True)
    path = os.path.join(BACKUP_DIR, f"lottery_results_{datetime.now():%Y%m%d_%H%M%S_%f}.csv")
    cur.execute(f"SELECT {', '.join(COLUMNS)} FROM lottery_results ORDER BY id")
    rows = cur.fetchall()
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(COLUMNS)
        w.writerows(rows)
    print(f"Backup saved: datasets/results_backups/{os.path.basename(path)} ({len(rows)} draws)")


def apply(cur, changes):
    for action, day, _old, new, source in changes:
        key = (day.year, day.month, day.day)
        if action == "Remove":
            cur.execute("DELETE FROM lottery_results WHERE year=%s AND month=%s AND date=%s", key)
        else:
            cur.execute(
                """INSERT INTO lottery_results (year, month, month_name, date, day, lottery_result, source)
                   VALUES (%s, %s, %s, %s, %s, %s, %s)
                   ON CONFLICT (year, month, date) DO UPDATE
                   SET lottery_result = EXCLUDED.lottery_result, source = EXCLUDED.source,
                       updated_at = CURRENT_TIMESTAMP""",
                (day.year, day.month, f"{day:%B}", day.day, f"{day:%A}", new, source),
            )


def restore(cur, name):
    files = sorted(glob.glob(os.path.join(BACKUP_DIR, "lottery_results_*.csv")))
    path = (files[-1] if files else None) if name == "latest" else os.path.join(BACKUP_DIR, os.path.basename(name))
    if not path or not os.path.exists(path):
        sys.exit("No backup found in datasets/results_backups.")
    with open(path, newline="", encoding="utf-8") as f:
        rows = [[v if v != "" else None for v in r] for r in csv.reader(f)][1:]
    if not rows:
        sys.exit("That backup is empty, so nothing was changed.")
    backup(cur)     # so a restore can be undone too
    cur.execute("DELETE FROM lottery_results")
    cur.executemany(
        f"INSERT INTO lottery_results ({', '.join(COLUMNS)}) VALUES ({', '.join(['%s'] * len(COLUMNS))})", rows)
    cur.execute("SELECT setval(pg_get_serial_sequence('lottery_results', 'id'), (SELECT MAX(id) FROM lottery_results))")
    print(f"Restored {len(rows)} draws from {os.path.basename(path)}")


def main():
    ap = argparse.ArgumentParser()
    group = ap.add_mutually_exclusive_group()
    group.add_argument("--apply", action="store_true")
    group.add_argument("--restore", metavar="FILE")
    args = ap.parse_args()

    conn = connect()
    try:
        with conn, conn.cursor() as cur:        # one transaction: all or nothing
            if args.restore:
                restore(cur, args.restore)
                return
            changes, conflicts, done = plan(cur)
            count = {a: sum(1 for c in changes if c[0] == a) for a in ("Add", "Update", "Remove")}
            print(f"To add: {count['Add']}   To correct: {count['Update']}   "
                  f"Duplicates to remove: {count['Remove']}   Already done: {done}")
            for action, day, old, new, _ in changes:
                if action != "Add":
                    print(f"  {action:7s} {day}  {old} -> {new or '(removed)'}")
            for action, day, _old, new, have in conflicts:
                print(f"  LEFT ALONE {day}: database has {have}, update file says {action} {new}")
            if args.apply and changes:
                backup(cur)
                apply(cur, changes)
            cur.execute("SELECT COUNT(*) FROM lottery_results")
            total = cur.fetchone()[0]
            print(f"Draws in database: {total}" + ("" if args.apply else "   (preview only, nothing changed)"))
    finally:
        conn.close()


if __name__ == "__main__":
    main()
