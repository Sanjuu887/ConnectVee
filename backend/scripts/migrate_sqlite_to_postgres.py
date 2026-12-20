"""One-time idempotent migration helper: copy feedback, admin_users, and notification_reads
from a local SQLite database into a PostgreSQL DATABASE_URL (e.g. Neon).

Usage:
    $env:DATABASE_URL="postgresql://..."
    python backend/scripts/migrate_sqlite_to_postgres.py --sqlite backend/meetings.db

Notes:
- Never copies active admin_sessions (admins should sign in fresh after migration).
- Uses ON CONFLICT DO NOTHING so re-running is safe and non-destructive.
"""

import argparse
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from models.platform_store import PostgresPlatformStore, normalize_postgres_url  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Copy platform tables from SQLite to PostgreSQL.")
    parser.add_argument("--sqlite", required=True, help="Path to source SQLite database.")
    args = parser.parse_args()

    raw_url = os.getenv("PLATFORM_DATABASE_URL") or os.getenv("DATABASE_URL") or ""
    if not raw_url.strip():
        print("DATABASE_URL is required.", file=sys.stderr)
        return 1

    sqlite_path = Path(args.sqlite)
    if not sqlite_path.is_file():
        print(f"SQLite file not found: {sqlite_path}", file=sys.stderr)
        return 1

    pg_store = PostgresPlatformStore(normalize_postgres_url(raw_url, is_production=False))
    pg_store.init()
    try:
        src = sqlite3.connect(str(sqlite_path))
        src_tables = {
            r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        copied = {"admin_users": 0, "feedback": 0, "feedback_notes": 0, "feedback_replies": 0, "notification_reads": 0}

        with pg_store._ensure_pool().connection() as dst:
            with dst.transaction():
                if "admin_users" in src_tables:
                    for row in src.execute(
                        "SELECT email, name, password_hash, role, disabled FROM admin_users"
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO admin_users (email, name, password_hash, role, disabled)
                            VALUES (%s, %s, %s, %s, %s)
                            ON CONFLICT (email) DO NOTHING
                            """,
                            (row[0], row[1], row[2], row[3], bool(row[4])),
                        )
                        copied["admin_users"] += cur.rowcount

                if "feedback" in src_tables:
                    for row in src.execute(
                        "SELECT feedback_id, idempotency_key, user_uid, name, email, category, message, status FROM feedback"
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO feedback (
                                feedback_id, idempotency_key, user_uid, name, email, category, message, status
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (feedback_id) DO NOTHING
                            """,
                            row,
                        )
                        copied["feedback"] += cur.rowcount

                if "feedback_notes" in src_tables:
                    for row in src.execute(
                        "SELECT feedback_id, admin_email, content FROM feedback_notes"
                    ).fetchall():
                        dst.execute(
                            "INSERT INTO feedback_notes (feedback_id, admin_email, content) VALUES (%s, %s, %s)",
                            row,
                        )
                        copied["feedback_notes"] += 1

                if "feedback_replies" in src_tables:
                    for row in src.execute(
                        "SELECT feedback_id, admin_email, message, delivery_status FROM feedback_replies"
                    ).fetchall():
                        dst.execute(
                            "INSERT INTO feedback_replies (feedback_id, admin_email, message, delivery_status) VALUES (%s, %s, %s, %s)",
                            row,
                        )
                        copied["feedback_replies"] += 1

                if "notification_reads" in src_tables:
                    for row in src.execute(
                        "SELECT user_uid, notification_id FROM notification_reads"
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO notification_reads (user_uid, notification_id)
                            VALUES (%s, %s)
                            ON CONFLICT (user_uid, notification_id) DO NOTHING
                            """,
                            row,
                        )
                        copied["notification_reads"] += cur.rowcount

        print("Migration complete:", copied)
        return 0
    finally:
        pg_store.close()


if __name__ == "__main__":
    raise SystemExit(main())
