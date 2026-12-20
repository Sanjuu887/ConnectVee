"""Idempotent migration helper: copy ALL persistent ConnectVee tables from a local SQLite
database (and optional scheduled_meetings.json) into PostgreSQL DATABASE_URL (e.g. Neon).

Usage:
    $env:DATABASE_URL="postgresql://..."
    python backend/scripts/migrate_sqlite_to_postgres.py --sqlite backend/meetings.db
    python backend/scripts/migrate_sqlite_to_postgres.py --sqlite backend/meetings.db --schedules ai-services/assistant/scheduled_meetings.json

Safety:
- Uses ON CONFLICT DO NOTHING so re-running is safe and non-destructive.
- Preserves meeting_id / history_id / transcript_id / summary_id values and advances PostgreSQL sequences.
- Never copies active admin_sessions (admins sign in fresh after migration).
"""

import argparse
import json
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from models.platform_store import PostgresPlatformStore, normalize_postgres_url  # noqa: E402


def _sync_sequence(dst, table: str, pk_col: str) -> None:
    dst.execute(
        f"""
        SELECT setval(
            pg_get_serial_sequence('{table}', '{pk_col}'),
            COALESCE((SELECT MAX({pk_col}) FROM {table}), 1),
            (SELECT COUNT(*) > 0 FROM {table})
        )
        """
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Copy persistent ConnectVee tables from SQLite to PostgreSQL.")
    parser.add_argument("--sqlite", required=True, help="Path to source SQLite database.")
    parser.add_argument("--schedules", default="", help="Optional path to legacy scheduled_meetings.json.")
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
        copied = {
            "meetings": 0,
            "transcripts": 0,
            "summaries": 0,
            "meeting_shares": 0,
            "meeting_history": 0,
            "locker_states": 0,
            "scheduled_meetings": 0,
            "admin_users": 0,
            "feedback": 0,
            "feedback_notes": 0,
            "feedback_replies": 0,
            "notification_reads": 0,
        }

        with pg_store._ensure_pool().connection() as dst:
            with dst.transaction():
                if "meetings" in src_tables:
                    cols = {r[1] for r in src.execute("PRAGMA table_info(meetings)").fetchall()}
                    owner_expr = "owner_uid" if "owner_uid" in cols else "NULL"
                    created_expr = "created_at" if "created_at" in cols else "date_time"
                    for row in src.execute(
                        f"SELECT meeting_id, user_id, {owner_expr}, meeting_name, date_time, {created_expr}, video_url, audio_url FROM meetings"
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO meetings (meeting_id, user_id, owner_uid, meeting_name, date_time, created_at, video_url, audio_url)
                            VALUES (%s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()), COALESCE(%s::timestamptz, NOW()), %s, %s)
                            ON CONFLICT (meeting_id) DO NOTHING
                            """,
                            row,
                        )
                        copied["meetings"] += cur.rowcount
                    _sync_sequence(dst, "meetings", "meeting_id")

                if "transcripts" in src_tables:
                    for row in src.execute("SELECT transcript_id, meeting_id, content FROM transcripts").fetchall():
                        cur = dst.execute(
                            "INSERT INTO transcripts (transcript_id, meeting_id, content) VALUES (%s, %s, %s) ON CONFLICT (transcript_id) DO NOTHING",
                            row,
                        )
                        copied["transcripts"] += cur.rowcount
                    _sync_sequence(dst, "transcripts", "transcript_id")

                if "summaries" in src_tables:
                    for row in src.execute("SELECT summary_id, meeting_id, content FROM summaries").fetchall():
                        cur = dst.execute(
                            "INSERT INTO summaries (summary_id, meeting_id, content) VALUES (%s, %s, %s) ON CONFLICT (summary_id) DO NOTHING",
                            row,
                        )
                        copied["summaries"] += cur.rowcount
                    _sync_sequence(dst, "summaries", "summary_id")

                if "meeting_shares" in src_tables:
                    for row in src.execute("SELECT meeting_id, recipient_uid FROM meeting_shares").fetchall():
                        cur = dst.execute(
                            "INSERT INTO meeting_shares (meeting_id, recipient_uid) VALUES (%s, %s) ON CONFLICT (meeting_id, recipient_uid) DO NOTHING",
                            row,
                        )
                        copied["meeting_shares"] += cur.rowcount

                if "meeting_history" in src_tables:
                    for row in src.execute(
                        "SELECT history_id, room_id, user_uid, meeting_name, host_name, participant_count, attendance_status, started_at, ended_at, duration_seconds, saved_meeting_id, has_recording, has_summary FROM meeting_history"
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO meeting_history (
                                history_id, room_id, user_uid, meeting_name, host_name, participant_count,
                                attendance_status, started_at, ended_at, duration_seconds, saved_meeting_id,
                                has_recording, has_summary
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, COALESCE(%s::timestamptz, NOW()), %s::timestamptz, %s, %s, %s, %s)
                            ON CONFLICT (room_id, user_uid) DO NOTHING
                            """,
                            (row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10], bool(row[11]), bool(row[12])),
                        )
                        copied["meeting_history"] += cur.rowcount
                    _sync_sequence(dst, "meeting_history", "history_id")

                if "locker_states" in src_tables:
                    for row in src.execute("SELECT uid, locked, password_hash FROM locker_states").fetchall():
                        cur = dst.execute(
                            "INSERT INTO locker_states (uid, locked, password_hash) VALUES (%s, %s, %s) ON CONFLICT (uid) DO NOTHING",
                            (row[0], bool(row[1]), row[2]),
                        )
                        copied["locker_states"] += cur.rowcount

                if "scheduled_meetings" in src_tables:
                    for row in src.execute(
                        """
                        SELECT id, room_id, owner_uid, title, description, date_time, duration_minutes,
                               time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                               meeting_url, join_url, host_url, login_base, email_results_json
                        FROM scheduled_meetings
                        """
                    ).fetchall():
                        cur = dst.execute(
                            """
                            INSERT INTO scheduled_meetings (
                                id, room_id, owner_uid, title, description, date_time, duration_minutes,
                                time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                                meeting_url, join_url, host_url, login_base, email_results_json
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (id) DO NOTHING
                            """,
                            row,
                        )
                        copied["scheduled_meetings"] += cur.rowcount

                if args.schedules and Path(args.schedules).is_file():
                    legacy_items = json.loads(Path(args.schedules).read_text(encoding="utf-8"))
                    if isinstance(legacy_items, list):
                        for item in legacy_items:
                            if not isinstance(item, dict) or not item.get("id") or not item.get("roomId") or not item.get("ownerUid"):
                                continue
                            cur = dst.execute(
                                """
                                INSERT INTO scheduled_meetings (
                                    id, room_id, owner_uid, title, description, date_time, duration_minutes,
                                    time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                                    meeting_url, join_url, host_url, login_base, email_results_json
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                                ON CONFLICT (id) DO NOTHING
                                """,
                                (
                                    item["id"],
                                    item["roomId"],
                                    item["ownerUid"],
                                    item.get("title") or "Untitled Meeting",
                                    item.get("description") or "",
                                    item.get("dateTime") or "",
                                    int(item.get("durationMinutes") or 60),
                                    item.get("timeZone") or "UTC",
                                    json.dumps(item.get("participants") or []),
                                    json.dumps(item.get("organizer") or {}),
                                    item.get("inviteToken"),
                                    json.dumps(item.get("inviteTokensByEmail") or {}),
                                    item.get("meetingUrl"),
                                    item.get("joinUrl"),
                                    item.get("hostUrl"),
                                    item.get("loginBase"),
                                    json.dumps(item.get("emailResults") or []),
                                ),
                            )
                            copied["scheduled_meetings"] += cur.rowcount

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
