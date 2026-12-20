"""Dual-mode durable storage for Feedback, Admin Auth, Admin Sessions & Notification Reads.

- Production (IS_PRODUCTION=True): Requires a valid PostgreSQL DATABASE_URL (e.g. Neon)
  with SSL enforced. Refuses to start rather than silently falling back to ephemeral SQLite.
- Local development (IS_PRODUCTION=False): Uses local SQLite (sharing models.db.conn)
  when DATABASE_URL is unset, or PostgreSQL when DATABASE_URL is provided.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from models.analytics_store_helper import (
    compute_analytics_aggregates,
    iso_utc,
    sqlite_utc_ts,
)

from config import (
    BACKEND_DATA_DIR,
    BACKEND_DIR,
    DATABASE_URL,
    DB_POOL_MAX,
    DB_POOL_MIN,
    IS_PRODUCTION,
)

VALID_STATUSES = ("new", "pending", "in_progress", "resolved")
VALID_CATEGORIES = ("general", "bug", "feature", "account", "security", "other")
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_MIGRATION_VERSION = 3


class PlatformDatabaseUnavailableError(RuntimeError):
    """Raised when the platform database cannot complete a request transiently."""


def _iso_utc(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    raw = str(value).strip()
    if not raw:
        return None
    # SQLite CURRENT_TIMESTAMP returns "YYYY-MM-DD HH:MM:SS" in UTC
    if "T" not in raw and len(raw) == 19 and raw[10] == " ":
        return raw.replace(" ", "T") + "Z"
    return raw


def _safe_host_label(url: str) -> str:
    try:
        parsed = urlsplit(url)
        return parsed.hostname or "unknown-host"
    except Exception:
        return "unknown-host"


def normalize_postgres_url(raw_url: str, *, is_production: bool = IS_PRODUCTION) -> str:
    """Validate and normalize a PostgreSQL connection URL, enforcing SSL off-localhost."""
    url = (raw_url or "").strip().strip('"').strip("'")
    if not url:
        raise RuntimeError(
            "DATABASE_URL is required in production for durable feedback, admin, and notification storage."
        )

    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]

    parsed = urlsplit(url)
    if parsed.scheme not in ("postgresql", "postgres") or not parsed.hostname:
        raise RuntimeError(
            "DATABASE_URL must be a valid PostgreSQL connection string (postgresql://...)."
        )

    host = parsed.hostname.lower()
    is_local = host in _LOCAL_HOSTS
    query_pairs = dict(parse_qsl(parsed.query, keep_blank_values=True))
    sslmode = (query_pairs.get("sslmode") or "").strip().lower()

    if is_production and not is_local and sslmode == "disable":
        raise RuntimeError(
            "sslmode=disable is not allowed for non-local PostgreSQL connections in production."
        )
    if not is_local and not sslmode:
        query_pairs["sslmode"] = "require"

    return urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, urlencode(query_pairs), parsed.fragment)
    )


def validate_platform_db_config(
    *,
    database_url: str = DATABASE_URL,
    is_production: bool = IS_PRODUCTION,
) -> tuple[str, Optional[str]]:
    """Return ('postgresql', normalized_url) or ('sqlite', None). Fails fast in production."""
    cleaned = (database_url or "").strip()
    if not cleaned:
        if is_production:
            raise RuntimeError(
                "DATABASE_URL is missing in production. ConnectVee refuses to silently fall back "
                "to ephemeral SQLite for feedback, admin accounts, sessions, and notification reads. "
                "Configure a Neon PostgreSQL DATABASE_URL (with sslmode=require) on the backend service."
            )
        return ("sqlite", None)

    normalized = normalize_postgres_url(cleaned, is_production=is_production)
    return ("postgresql", normalized)


class SQLitePlatformStore:
    """Local development & unit-test store reusing models.db.conn."""

    engine = "sqlite"

    def __init__(self) -> None:
        self._conn = None

    def _db(self):
        if self._conn is None:
            from models.db import conn

            self._conn = conn
        return self._conn

    def init(self) -> None:
        # Tables are already created idempotently in models.db.py on import.
        self._db().execute("SELECT 1").fetchone()

    def close(self) -> None:
        # Shared models.db.conn lifecycle is owned by the process.
        pass

    def ping(self) -> bool:
        try:
            self._db().execute("SELECT 1").fetchone()
            return True
        except Exception:
            return False

    def storage_info(self) -> dict[str, Any]:
        custom_data_dir = bool(os.getenv("BACKEND_DATA_DIR", "").strip()) or (
            BACKEND_DATA_DIR != BACKEND_DIR
        )
        from services.recording_storage import recording_storage

        rec_info = recording_storage.storage_info()
        return {
            "engine": "sqlite",
            "persistent": custom_data_dir or not IS_PRODUCTION,
            "is_production": IS_PRODUCTION,
            "persistent_disk_configured": custom_data_dir,
            "recordings_backend": rec_info["backend"],
            "recordings_persistent": rec_info["persistent"],
            "active_rooms_mode": "in-memory-single-worker",
            "note": (
                "Persistent disk path configured via BACKEND_DATA_DIR."
                if custom_data_dir
                else (
                    "Warning: SQLite is ephemeral on Render Free without BACKEND_DATA_DIR or DATABASE_URL."
                    if IS_PRODUCTION
                    else "Local SQLite database storage (development mode)."
                )
            ),
        }

    # ── Feedback ──
    def create_feedback(
        self,
        *,
        name: str,
        email: str,
        category: str,
        message: str,
        user_uid: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> dict[str, Any]:
        db = self._db()
        if idempotency_key:
            existing = db.execute(
                "SELECT feedback_id, status FROM feedback WHERE idempotency_key = ?",
                (idempotency_key,),
            ).fetchone()
            if existing:
                return {"id": existing[0], "status": existing[1], "duplicate": True}

        feedback_id = f"fb-{secrets.token_hex(8)}"
        try:
            with db:
                db.execute(
                    """
                    INSERT INTO feedback (
                        feedback_id, idempotency_key, user_uid, name, email, category, message, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'new')
                    """,
                    (feedback_id, idempotency_key, user_uid, name, email, category, message),
                )
            return {"id": feedback_id, "status": "new", "duplicate": False}
        except Exception as exc:
            if idempotency_key and "UNIQUE constraint failed" in str(exc):
                existing = db.execute(
                    "SELECT feedback_id, status FROM feedback WHERE idempotency_key = ?",
                    (idempotency_key,),
                ).fetchone()
                if existing:
                    return {"id": existing[0], "status": existing[1], "duplicate": True}
            raise PlatformDatabaseUnavailableError("Could not persist feedback.") from exc

    def get_feedback_stats(self) -> dict[str, Any]:
        db = self._db()
        counts = {s: 0 for s in VALID_STATUSES}
        total = 0
        for status, count in db.execute(
            "SELECT status, COUNT(*) FROM feedback GROUP BY status"
        ).fetchall():
            total += int(count)
            if status in counts:
                counts[status] = int(count)
        return {
            "total": total,
            **counts,
            "storage": self.storage_info(),
        }

    def list_feedback(
        self,
        *,
        q: str = "",
        status: str = "",
        category: str = "",
        sort: str = "newest",
        page: int = 1,
        page_size: int = 10,
    ) -> dict[str, Any]:
        db = self._db()
        where: list[str] = []
        params: list[Any] = []
        if status and status != "all":
            where.append("status = ?")
            params.append(status)
        if category and category != "all":
            where.append("category = ?")
            params.append(category)
        if q:
            like = f"%{q}%"
            where.append("(name LIKE ? OR email LIKE ? OR message LIKE ? OR feedback_id LIKE ?)")
            params.extend([like, like, like, like])
        where_sql = f"WHERE {' AND '.join(where)}" if where else ""
        order_sql = {
            "newest": "created_at DESC",
            "oldest": "created_at ASC",
            "status": "CASE status WHEN 'new' THEN 0 WHEN 'pending' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END, created_at DESC",
        }.get(sort, "created_at DESC")

        total = int(db.execute(f"SELECT COUNT(*) FROM feedback {where_sql}", params).fetchone()[0])
        offset = (page - 1) * page_size
        rows = db.execute(
            f"""
            SELECT f.feedback_id, f.user_uid, f.name, f.email, f.category, f.message, f.status,
                   f.created_at, f.updated_at,
                   (SELECT COUNT(*) FROM feedback_notes n WHERE n.feedback_id = f.feedback_id),
                   (SELECT COUNT(*) FROM feedback_replies r WHERE r.feedback_id = f.feedback_id)
            FROM feedback f
            {where_sql}
            ORDER BY {order_sql}
            LIMIT ? OFFSET ?
            """,
            [*params, page_size, offset],
        ).fetchall()
        items = [
            {
                "id": r[0],
                "user_uid": r[1],
                "name": r[2],
                "email": r[3],
                "category": r[4],
                "message": r[5],
                "status": r[6],
                "created_at": _iso_utc(r[7]),
                "updated_at": _iso_utc(r[8]),
                "notes_count": int(r[9]),
                "replies_count": int(r[10]),
            }
            for r in rows
        ]
        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size),
        }

    def get_feedback_detail(self, feedback_id: str) -> Optional[dict[str, Any]]:
        db = self._db()
        row = db.execute(
            """
            SELECT feedback_id, user_uid, name, email, category, message, status, created_at, updated_at
            FROM feedback WHERE feedback_id = ?
            """,
            (feedback_id,),
        ).fetchone()
        if not row:
            return None
        notes = [
            {"id": n[0], "admin_email": n[1], "content": n[2], "created_at": _iso_utc(n[3])}
            for n in db.execute(
                "SELECT note_id, admin_email, content, created_at FROM feedback_notes WHERE feedback_id = ? ORDER BY created_at ASC",
                (feedback_id,),
            ).fetchall()
        ]
        replies = [
            {
                "id": r[0],
                "admin_email": r[1],
                "message": r[2],
                "delivery_status": r[3],
                "created_at": _iso_utc(r[4]),
            }
            for r in db.execute(
                "SELECT reply_id, admin_email, message, delivery_status, created_at FROM feedback_replies WHERE feedback_id = ? ORDER BY created_at ASC",
                (feedback_id,),
            ).fetchall()
        ]
        return {
            "id": row[0],
            "user_uid": row[1],
            "name": row[2],
            "email": row[3],
            "category": row[4],
            "message": row[5],
            "status": row[6],
            "created_at": _iso_utc(row[7]),
            "updated_at": _iso_utc(row[8]),
            "notes": notes,
            "replies": replies,
        }

    def update_feedback_status(self, feedback_id: str, new_status: str) -> bool:
        db = self._db()
        with db:
            cur = db.execute(
                "UPDATE feedback SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE feedback_id = ?",
                (new_status, feedback_id),
            )
            return cur.rowcount > 0

    def add_feedback_note(self, feedback_id: str, admin_email: str, content: str) -> Optional[dict[str, Any]]:
        db = self._db()
        if not db.execute("SELECT 1 FROM feedback WHERE feedback_id = ?", (feedback_id,)).fetchone():
            return None
        with db:
            cursor = db.execute(
                "INSERT INTO feedback_notes (feedback_id, admin_email, content) VALUES (?, ?, ?)",
                (feedback_id, admin_email, content),
            )
            db.execute(
                "UPDATE feedback SET updated_at = CURRENT_TIMESTAMP WHERE feedback_id = ?",
                (feedback_id,),
            )
            note_id = cursor.lastrowid
        row = db.execute(
            "SELECT note_id, admin_email, content, created_at FROM feedback_notes WHERE note_id = ?",
            (note_id,),
        ).fetchone()
        return {"id": row[0], "admin_email": row[1], "content": row[2], "created_at": _iso_utc(row[3])}

    def add_feedback_reply(
        self, feedback_id: str, admin_email: str, message: str, delivery_status: str = "recorded"
    ) -> Optional[dict[str, Any]]:
        db = self._db()
        if not db.execute("SELECT 1 FROM feedback WHERE feedback_id = ?", (feedback_id,)).fetchone():
            return None
        with db:
            cursor = db.execute(
                "INSERT INTO feedback_replies (feedback_id, admin_email, message, delivery_status) VALUES (?, ?, ?, ?)",
                (feedback_id, admin_email, message, delivery_status),
            )
            db.execute(
                "UPDATE feedback SET updated_at = CURRENT_TIMESTAMP WHERE feedback_id = ?",
                (feedback_id,),
            )
            reply_id = cursor.lastrowid
        row = db.execute(
            "SELECT reply_id, admin_email, message, delivery_status, created_at FROM feedback_replies WHERE reply_id = ?",
            (reply_id,),
        ).fetchone()
        return {
            "id": row[0],
            "admin_email": row[1],
            "message": row[2],
            "delivery_status": row[3],
            "created_at": _iso_utc(row[4]),
        }

    # ── Admin Users & Sessions ──
    def count_admins(self) -> int:
        return int(self._db().execute("SELECT COUNT(*) FROM admin_users").fetchone()[0])

    def upsert_admin_user(self, email: str, name: str, password_hash: str) -> dict[str, Any]:
        db = self._db()
        with db:
            existing = db.execute("SELECT admin_id FROM admin_users WHERE email = ?", (email,)).fetchone()
            if existing:
                db.execute(
                    """
                    UPDATE admin_users
                    SET name = ?, password_hash = ?, disabled = 0, updated_at = CURRENT_TIMESTAMP
                    WHERE admin_id = ?
                    """,
                    (name, password_hash, existing[0]),
                )
                db.execute("DELETE FROM admin_sessions WHERE admin_id = ?", (existing[0],))
                return {"admin_id": existing[0], "email": email, "name": name, "updated": True}
            cursor = db.execute(
                """
                INSERT INTO admin_users (email, name, password_hash, role, disabled)
                VALUES (?, ?, ?, 'admin', 0)
                """,
                (email, name, password_hash),
            )
            return {"admin_id": cursor.lastrowid, "email": email, "name": name, "updated": False}

    def get_admin_by_email(self, email: str) -> Optional[dict[str, Any]]:
        row = self._db().execute(
            "SELECT admin_id, email, name, password_hash, role, disabled FROM admin_users WHERE email = ?",
            (email,),
        ).fetchone()
        if not row:
            return None
        return {
            "admin_id": row[0],
            "email": row[1],
            "name": row[2],
            "password_hash": row[3],
            "role": row[4],
            "disabled": bool(row[5]),
        }

    def prune_expired_sessions(self) -> None:
        db = self._db()
        try:
            with db:
                db.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (time.time(),))
        except Exception:
            pass

    def create_admin_session(self, token_hash: str, admin_id: int, expires_at: float) -> None:
        db = self._db()
        with db:
            db.execute(
                "INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)",
                (token_hash, admin_id, expires_at),
            )

    def get_admin_session(self, token_hash: str) -> Optional[dict[str, Any]]:
        row = self._db().execute(
            """
            SELECT u.admin_id, u.email, u.name, u.role, u.disabled, s.expires_at
            FROM admin_sessions s
            JOIN admin_users u ON u.admin_id = s.admin_id
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        return {
            "admin_id": row[0],
            "email": row[1],
            "name": row[2],
            "role": row[3],
            "disabled": bool(row[4]),
            "expires_at": float(row[5]),
        }

    def delete_admin_session(self, token_hash: str) -> None:
        db = self._db()
        with db:
            db.execute("DELETE FROM admin_sessions WHERE token_hash = ?", (token_hash,))

    # ── Notification Reads ──
    def list_notification_reads(self, user_uid: str, limit: int = 200) -> list[str]:
        rows = self._db().execute(
            """
            SELECT notification_id FROM notification_reads
            WHERE user_uid = ? ORDER BY read_at DESC LIMIT ?
            """,
            (user_uid, limit),
        ).fetchall()
        return [r[0] for r in rows]

    def mark_notifications_read(self, user_uid: str, notification_ids: list[str]) -> list[str]:
        db = self._db()
        if notification_ids:
            with db:
                db.executemany(
                    "INSERT OR IGNORE INTO notification_reads (user_uid, notification_id) VALUES (?, ?)",
                    [(user_uid, nid) for nid in notification_ids],
                )
        return self.list_notification_reads(user_uid, limit=500)

    # ── Locker State ──
    def has_locker_password(self, uid: str) -> bool:
        if not uid:
            return False
        row = self._db().execute("SELECT password_hash FROM locker_states WHERE uid = ?", (uid,)).fetchone()
        return bool(row and row[0])

    def set_locker_password_hash(self, uid: str, pw_hash: str) -> None:
        if not uid:
            return
        db = self._db()
        with db:
            db.execute(
                """
                INSERT INTO locker_states (uid, locked, password_hash, updated_at)
                VALUES (?, 0, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(uid) DO UPDATE SET password_hash = excluded.password_hash, updated_at = CURRENT_TIMESTAMP
                """,
                (uid, pw_hash),
            )

    def get_locker_password_hash(self, uid: str) -> Optional[str]:
        if not uid:
            return None
        row = self._db().execute("SELECT password_hash FROM locker_states WHERE uid = ?", (uid,)).fetchone()
        return row[0] if row and row[0] else None

    def is_locker_locked(self, uid: str) -> bool:
        if not uid:
            return False
        row = self._db().execute("SELECT locked FROM locker_states WHERE uid = ?", (uid,)).fetchone()
        return bool(row and row[0])

    def set_locker_locked(self, uid: str, locked: bool) -> None:
        if not uid:
            return
        db = self._db()
        with db:
            db.execute(
                """
                INSERT INTO locker_states (uid, locked, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(uid) DO UPDATE SET locked = excluded.locked, updated_at = CURRENT_TIMESTAMP
                """,
                (uid, 1 if locked else 0),
            )

    # ── Meetings, Transcripts, Summaries & Shares ──
    def create_meeting(self, *, meeting_name: str, video_url: str, owner_uid: str, client_transcript: Optional[str] = None) -> int:
        db = self._db()
        with db:
            cursor = db.execute(
                """
                INSERT INTO meetings (meeting_name, video_url, owner_uid, created_at, date_time)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """,
                (meeting_name, video_url, owner_uid),
            )
            meeting_id = int(cursor.lastrowid)
            if client_transcript:
                db.execute(
                    "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                    (meeting_id, client_transcript),
                )
            return meeting_id

    def is_meeting_owner(self, meeting_id: int, uid: str) -> bool:
        return bool(
            self._db().execute(
                "SELECT 1 FROM meetings WHERE meeting_id = ? AND owner_uid = ?",
                (meeting_id, uid),
            ).fetchone()
        )

    def meeting_exists(self, meeting_id: int) -> bool:
        return bool(self._db().execute("SELECT 1 FROM meetings WHERE meeting_id = ?", (meeting_id,)).fetchone())

    def list_meetings_for_user(self, uid: str) -> list[dict[str, Any]]:
        rows = self._db().execute(
            """
            SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = ?,
                   EXISTS(SELECT 1 FROM transcripts t WHERE t.meeting_id = meetings.meeting_id),
                   EXISTS(SELECT 1 FROM summaries s WHERE s.meeting_id = meetings.meeting_id)
            FROM meetings WHERE owner_uid = ? OR meeting_id IN
            (SELECT meeting_id FROM meeting_shares WHERE recipient_uid = ?)
            ORDER BY COALESCE(created_at, date_time) DESC
            """,
            (uid, uid, uid),
        ).fetchall()
        return [
            {
                "meeting_id": r[0],
                "meeting_name": r[1],
                "video_url": r[2],
                "created_at": _iso_utc(r[3]),
                "is_owner": bool(r[4]),
                "has_transcript": bool(r[5]),
                "has_summary": bool(r[6]),
            }
            for r in rows
        ]

    def get_meeting_for_user(self, meeting_id: int, uid: str) -> Optional[dict[str, Any]]:
        db = self._db()
        row = db.execute(
            """
            SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = ?
            FROM meetings WHERE meeting_id = ? AND (owner_uid = ? OR EXISTS (
                SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
            ))
            """,
            (uid, meeting_id, uid, uid),
        ).fetchone()
        if not row:
            return None
        t_row = db.execute(
            "SELECT content FROM transcripts WHERE meeting_id = ? ORDER BY transcript_id DESC LIMIT 1",
            (meeting_id,),
        ).fetchone()
        s_row = db.execute(
            "SELECT content FROM summaries WHERE meeting_id = ? ORDER BY summary_id DESC LIMIT 1",
            (meeting_id,),
        ).fetchone()
        return {
            "meeting_id": row[0],
            "meeting_name": row[1],
            "video_url": row[2],
            "created_at": _iso_utc(row[3]),
            "is_owner": bool(row[4]),
            "transcript": t_row[0] if t_row else None,
            "summary": s_row[0] if s_row else None,
        }

    def get_meeting_video_for_owner(self, meeting_id: int, uid: str) -> tuple[bool, Optional[str]]:
        row = self._db().execute(
            "SELECT video_url FROM meetings WHERE meeting_id = ? AND owner_uid = ?",
            (meeting_id, uid),
        ).fetchone()
        if not row:
            return (False, None)
        return (True, row[0])

    def delete_meeting_record(self, meeting_id: int, uid: str) -> bool:
        db = self._db()
        with db:
            cur = db.execute(
                "DELETE FROM meetings WHERE meeting_id = ? AND owner_uid = ?",
                (meeting_id, uid),
            )
            return cur.rowcount > 0

    def get_authorized_video_record(
        self, uid: str, *, meeting_id: Optional[int] = None, filename: Optional[str] = None
    ) -> Optional[tuple[int, str]]:
        db = self._db()
        if meeting_id is not None:
            row = db.execute(
                """
                SELECT meeting_id, video_url FROM meetings
                WHERE meeting_id = ? AND (owner_uid = ? OR EXISTS (
                    SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
                ))
                """,
                (meeting_id, uid, uid),
            ).fetchone()
            return (int(row[0]), row[1]) if row else None
        if filename:
            row = db.execute(
                """
                SELECT meeting_id, video_url FROM meetings
                WHERE video_url = ? AND (owner_uid = ? OR EXISTS (
                    SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
                ))
                """,
                (filename, uid, uid),
            ).fetchone()
            return (int(row[0]), row[1]) if row else None
        return None

    def is_video_authorized(self, filename: str, uid: str) -> bool:
        return bool(
            self._db().execute(
                """
                SELECT 1 FROM meetings WHERE video_url = ? AND (owner_uid = ? OR EXISTS (
                    SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
                ))
                """,
                (filename, uid, uid),
            ).fetchone()
        )

    def list_shares(self, meeting_id: int) -> list[str]:
        rows = self._db().execute(
            "SELECT recipient_uid FROM meeting_shares WHERE meeting_id = ? ORDER BY recipient_uid",
            (meeting_id,),
        ).fetchall()
        return [r[0] for r in rows]

    def add_share(self, meeting_id: int, recipient_uid: str) -> None:
        db = self._db()
        with db:
            db.execute(
                "INSERT OR IGNORE INTO meeting_shares (meeting_id, recipient_uid) VALUES (?, ?)",
                (meeting_id, recipient_uid),
            )

    def revoke_share(self, meeting_id: int, recipient_uid: str) -> None:
        db = self._db()
        with db:
            db.execute(
                "DELETE FROM meeting_shares WHERE meeting_id = ? AND recipient_uid = ?",
                (meeting_id, recipient_uid),
            )

    def add_transcript(self, meeting_id: int, content: str) -> None:
        db = self._db()
        with db:
            db.execute("INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)", (meeting_id, content))

    def get_latest_transcript(self, meeting_id: int) -> Optional[str]:
        row = self._db().execute(
            "SELECT content FROM transcripts WHERE meeting_id = ? ORDER BY transcript_id DESC LIMIT 1",
            (meeting_id,),
        ).fetchone()
        return row[0] if row else None

    def upsert_summary(self, meeting_id: int, content: str) -> None:
        db = self._db()
        with db:
            db.execute("DELETE FROM summaries WHERE meeting_id = ?", (meeting_id,))
            db.execute("INSERT INTO summaries (meeting_id, content) VALUES (?, ?)", (meeting_id, content))
            db.execute("UPDATE meeting_history SET has_summary = 1 WHERE saved_meeting_id = ?", (meeting_id,))

    def add_summary(self, meeting_id: int, content: str) -> None:
        db = self._db()
        with db:
            db.execute("INSERT INTO summaries (meeting_id, content) VALUES (?, ?)", (meeting_id, content))
            db.execute("UPDATE meeting_history SET has_summary = 1 WHERE saved_meeting_id = ?", (meeting_id,))

    # ── Meeting History ──
    def record_meeting_attendance(
        self,
        room_id: str,
        user_uid: str,
        meeting_name: str,
        host_name: Optional[str] = None,
        participant_count: int = 1,
        attendance_status: str = "attended",
    ) -> None:
        if not room_id or not user_uid:
            return
        db = self._db()
        with db:
            db.execute(
                """
                INSERT INTO meeting_history (
                    room_id, user_uid, meeting_name, host_name, participant_count, attendance_status
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(room_id, user_uid) DO UPDATE SET
                    meeting_name = COALESCE(excluded.meeting_name, meeting_history.meeting_name),
                    host_name = COALESCE(excluded.host_name, meeting_history.host_name),
                    participant_count = MAX(meeting_history.participant_count, excluded.participant_count),
                    attendance_status = CASE
                        WHEN meeting_history.attendance_status = 'hosted' THEN 'hosted'
                        ELSE excluded.attendance_status
                    END
                """,
                (room_id, user_uid, meeting_name or "Untitled Meeting", host_name, max(1, int(participant_count or 1)), attendance_status),
            )

    def finalize_meeting_attendance(
        self, room_id: str, user_uid: Optional[str] = None, duration_seconds: int = 0
    ) -> None:
        if not room_id:
            return
        secs = max(0, int(duration_seconds or 0))
        db = self._db()
        with db:
            if user_uid:
                db.execute(
                    """
                    UPDATE meeting_history
                    SET ended_at = CURRENT_TIMESTAMP,
                        duration_seconds = MAX(duration_seconds, ?)
                    WHERE room_id = ? AND user_uid = ?
                    """,
                    (secs, room_id, user_uid),
                )
            else:
                db.execute(
                    """
                    UPDATE meeting_history
                    SET ended_at = CURRENT_TIMESTAMP,
                        duration_seconds = MAX(duration_seconds, ?)
                    WHERE room_id = ?
                    """,
                    (secs, room_id),
                )

    def link_saved_meeting_history(
        self,
        room_id: str,
        user_uid: str,
        saved_meeting_id: int,
        has_summary: bool = False,
        meeting_name: Optional[str] = None,
    ) -> None:
        if not room_id or not user_uid or not saved_meeting_id:
            return
        db = self._db()
        with db:
            db.execute(
                """
                INSERT INTO meeting_history (
                    room_id, user_uid, meeting_name, attendance_status, ended_at, saved_meeting_id, has_recording, has_summary
                ) VALUES (?, ?, ?, 'hosted', CURRENT_TIMESTAMP, ?, 1, ?)
                ON CONFLICT(room_id, user_uid) DO UPDATE SET
                    ended_at = CURRENT_TIMESTAMP,
                    saved_meeting_id = excluded.saved_meeting_id,
                    has_recording = 1,
                    has_summary = MAX(meeting_history.has_summary, excluded.has_summary)
                """,
                (room_id, user_uid, meeting_name or "Recorded Meeting", saved_meeting_id, 1 if has_summary else 0),
            )

    def list_meeting_history(self, uid: str, limit: int = 50) -> list[dict[str, Any]]:
        rows = self._db().execute(
            """
            SELECT h.history_id, h.room_id, h.meeting_name, h.host_name, h.participant_count,
                   h.attendance_status, h.started_at, h.ended_at, h.duration_seconds,
                   h.saved_meeting_id,
                   CASE WHEN m.meeting_id IS NOT NULL AND COALESCE(m.video_url, '') != '' THEN 1 ELSE 0 END AS has_rec,
                   CASE WHEN h.has_summary = 1 OR (m.meeting_id IS NOT NULL AND EXISTS(
                       SELECT 1 FROM summaries s WHERE s.meeting_id = m.meeting_id
                   )) THEN 1 ELSE 0 END AS has_sum
            FROM meeting_history h
            LEFT JOIN meetings m ON m.meeting_id = h.saved_meeting_id
            WHERE h.user_uid = ?
            ORDER BY h.started_at DESC
            LIMIT ?
            """,
            (uid, limit),
        ).fetchall()
        return [
            {
                "history_id": r[0],
                "room_id": r[1],
                "meeting_name": r[2],
                "host_name": r[3],
                "participant_count": r[4] or 1,
                "attendance_status": r[5] or "attended",
                "started_at": _iso_utc(r[6]),
                "ended_at": _iso_utc(r[7]),
                "duration_seconds": r[8] or 0,
                "saved_meeting_id": r[9] if r[10] else None,
                "has_recording": bool(r[10]),
                "has_summary": bool(r[11]),
            }
            for r in rows
        ]

    # ── Scheduled Meetings ──
    def _row_to_scheduled(self, r) -> dict[str, Any]:
        return {
            "id": r[0],
            "roomId": r[1],
            "ownerUid": r[2],
            "title": r[3],
            "description": r[4] or "",
            "dateTime": r[5],
            "durationMinutes": int(r[6] or 60),
            "timeZone": r[7] or "UTC",
            "participants": json.loads(r[8] or "[]"),
            "organizer": json.loads(r[9] or "{}"),
            "inviteToken": r[10],
            "inviteTokensByEmail": json.loads(r[11] or "{}"),
            "meetingUrl": r[12],
            "joinUrl": r[13],
            "hostUrl": r[14],
            "loginBase": r[15],
            "emailResults": json.loads(r[16] or "[]"),
            "createdAt": _iso_utc(r[17]),
            "updatedAt": _iso_utc(r[18]),
        }

    def upsert_scheduled_meeting(self, data: dict[str, Any]) -> dict[str, Any]:
        db = self._db()
        with db:
            db.execute(
                """
                INSERT INTO scheduled_meetings (
                    id, room_id, owner_uid, title, description, date_time, duration_minutes,
                    time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                    meeting_url, join_url, host_url, login_base, email_results_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    description = excluded.description,
                    date_time = excluded.date_time,
                    duration_minutes = excluded.duration_minutes,
                    time_zone = excluded.time_zone,
                    participants_json = excluded.participants_json,
                    invite_tokens_json = excluded.invite_tokens_json,
                    email_results_json = excluded.email_results_json,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (
                    data["id"],
                    data["roomId"],
                    data["ownerUid"],
                    data["title"],
                    data.get("description") or "",
                    data["dateTime"],
                    int(data.get("durationMinutes") or 60),
                    data.get("timeZone") or "UTC",
                    json.dumps(data.get("participants") or []),
                    json.dumps(data.get("organizer") or {}),
                    data.get("inviteToken"),
                    json.dumps(data.get("inviteTokensByEmail") or {}),
                    data.get("meetingUrl"),
                    data.get("joinUrl"),
                    data.get("hostUrl"),
                    data.get("loginBase"),
                    json.dumps(data.get("emailResults") or []),
                ),
            )
        return self.get_scheduled_meeting(data["id"]) or data

    def get_scheduled_meeting(self, meeting_id: str) -> Optional[dict[str, Any]]:
        row = self._db().execute(
            """
            SELECT id, room_id, owner_uid, title, description, date_time, duration_minutes,
                   time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                   meeting_url, join_url, host_url, login_base, email_results_json, created_at, updated_at
            FROM scheduled_meetings WHERE id = ?
            """,
            (meeting_id,),
        ).fetchone()
        return self._row_to_scheduled(row) if row else None

    def list_scheduled_meetings_for_user(self, uid: str, email: Optional[str] = None) -> list[dict[str, Any]]:
        rows = self._db().execute(
            """
            SELECT id, room_id, owner_uid, title, description, date_time, duration_minutes,
                   time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                   meeting_url, join_url, host_url, login_base, email_results_json, created_at, updated_at
            FROM scheduled_meetings
            ORDER BY date_time ASC
            """
        ).fetchall()
        normalized_email = (email or "").strip().lower()
        results = []
        for r in rows:
            item = self._row_to_scheduled(r)
            if item["ownerUid"] == uid or (normalized_email and normalized_email in item["participants"]):
                results.append(item)
        return results

    def delete_scheduled_meeting(self, meeting_id: str, owner_uid: str) -> bool:
        db = self._db()
        with db:
            cur = db.execute(
                "DELETE FROM scheduled_meetings WHERE id = ? AND owner_uid = ?",
                (meeting_id, owner_uid),
            )
            return cur.rowcount > 0

    # ── Analytics & Error Monitoring ──
    def get_tracking_started_at(self) -> str:
        db = self._db()
        row = db.execute("SELECT value FROM analytics_meta WHERE key = 'tracking_started_at'").fetchone()
        if row and row[0]:
            return row[0]
        now_iso = iso_utc(datetime.now(timezone.utc))
        with db:
            db.execute(
                "INSERT OR IGNORE INTO analytics_meta (key, value, updated_at) VALUES ('tracking_started_at', ?, ?)",
                (now_iso, sqlite_utc_ts(datetime.now(timezone.utc))),
            )
        row = db.execute("SELECT value FROM analytics_meta WHERE key = 'tracking_started_at'").fetchone()
        return row[0] if row and row[0] else now_iso

    def record_analytics_event(
        self,
        *,
        event_id: str,
        event_type: str,
        app: str,
        page_path: Optional[str] = None,
        visitor_id_hash: Optional[str] = None,
        user_uid_hash: Optional[str] = None,
        session_id_hash: Optional[str] = None,
        feature: Optional[str] = None,
        outcome: str = "success",
        error_code: Optional[str] = None,
        environment: str = "development",
        is_bot: bool = False,
        created_at: Optional[datetime] = None,
    ) -> bool:
        self.get_tracking_started_at()
        db = self._db()
        ts = sqlite_utc_ts(created_at or datetime.now(timezone.utc))
        with db:
            cur = db.execute(
                """
                INSERT OR IGNORE INTO analytics_events (
                    event_id, event_type, app, page_path, visitor_id_hash, user_uid_hash,
                    session_id_hash, feature, outcome, error_code, environment, is_bot, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event_id, event_type, app, page_path, visitor_id_hash, user_uid_hash,
                    session_id_hash, feature, outcome, error_code, environment, 1 if is_bot else 0, ts,
                ),
            )
            return cur.rowcount > 0

    def record_monitoring_error(
        self,
        *,
        error_id: str,
        category: str,
        severity: str,
        message: str,
        fingerprint: str,
        app: str,
        endpoint: Optional[str] = None,
        http_status: Optional[int] = None,
        environment: str = "development",
        feature: Optional[str] = None,
        correlation_id: Optional[str] = None,
        created_at: Optional[datetime] = None,
    ) -> bool:
        self.get_tracking_started_at()
        db = self._db()
        ts = sqlite_utc_ts(created_at or datetime.now(timezone.utc))
        with db:
            cur = db.execute(
                """
                INSERT OR IGNORE INTO monitoring_errors (
                    error_id, category, severity, message, fingerprint, app,
                    endpoint, http_status, environment, feature, correlation_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    error_id, category, severity, message, fingerprint, app,
                    endpoint, http_status, environment, feature, correlation_id, ts,
                ),
            )
            return cur.rowcount > 0

    def count_total_recorded_meetings(self) -> int:
        db = self._db()
        history_rooms = db.execute("SELECT COUNT(DISTINCT room_id) FROM meeting_history").fetchone()[0]
        saved_meetings = db.execute("SELECT COUNT(*) FROM meetings").fetchone()[0]
        return int(max(history_rooms or 0, saved_meetings or 0))

    def get_analytics_summary(self, start_dt: datetime, end_dt: datetime) -> dict[str, Any]:
        db = self._db()
        tracking_started_at = self.get_tracking_started_at()
        start_ts = sqlite_utc_ts(start_dt)
        end_ts = sqlite_utc_ts(end_dt)
        now = datetime.now(timezone.utc)
        today_start = sqlite_utc_ts(now.replace(hour=0, minute=0, second=0, microsecond=0))
        d7_start = sqlite_utc_ts(now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6))
        d30_start = sqlite_utc_ts(now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=29))
        now_ts = sqlite_utc_ts(now)

        events = db.execute(
            """
            SELECT event_type, app, page_path, visitor_id_hash, user_uid_hash, feature, outcome, created_at
            FROM analytics_events
            WHERE is_bot = 0 AND created_at >= ? AND created_at <= ?
            ORDER BY created_at ASC
            """,
            (start_ts, end_ts),
        ).fetchall()
        bot_excluded = int(
            db.execute(
                "SELECT COUNT(*) FROM analytics_events WHERE is_bot = 1 AND created_at >= ? AND created_at <= ?",
                (start_ts, end_ts),
            ).fetchone()[0]
        )
        prior_visitors = {
            r[0] for r in db.execute(
                "SELECT DISTINCT visitor_id_hash FROM analytics_events WHERE is_bot = 0 AND visitor_id_hash IS NOT NULL AND created_at < ?",
                (start_ts,),
            ).fetchall()
        }
        prior_users = {
            r[0] for r in db.execute(
                "SELECT DISTINCT user_uid_hash FROM analytics_events WHERE is_bot = 0 AND user_uid_hash IS NOT NULL AND created_at < ?",
                (start_ts,),
            ).fetchall()
        }

        def _distinct_since(col: str, since_ts: str) -> set[str]:
            return {
                r[0] for r in db.execute(
                    f"SELECT DISTINCT {col} FROM analytics_events WHERE is_bot = 0 AND {col} IS NOT NULL AND created_at >= ? AND created_at <= ?",
                    (since_ts, now_ts),
                ).fetchall()
            }

        errors = db.execute(
            """
            SELECT category, severity, app, created_at
            FROM monitoring_errors
            WHERE created_at >= ? AND created_at <= ?
            """,
            (start_ts, end_ts),
        ).fetchall()

        agg = compute_analytics_aggregates(
            events_in_range=events,
            prior_visitors=prior_visitors,
            prior_users=prior_users,
            active_users_1d=_distinct_since("user_uid_hash", today_start),
            active_users_7d=_distinct_since("user_uid_hash", d7_start),
            active_users_30d=_distinct_since("user_uid_hash", d30_start),
            visitors_1d=_distinct_since("visitor_id_hash", today_start),
            visitors_7d=_distinct_since("visitor_id_hash", d7_start),
            visitors_30d=_distinct_since("visitor_id_hash", d30_start),
            errors_in_range=errors,
            start_dt=start_dt,
            end_dt=end_dt,
            bot_events_excluded=bot_excluded,
        )
        agg["tracking_started_at"] = tracking_started_at
        agg["meetings"]["persisted_meetings_total"] = self.count_total_recorded_meetings()
        agg["storage"] = self.storage_info()
        return agg

    def list_monitoring_errors(
        self,
        *,
        start_dt: datetime,
        end_dt: datetime,
        severity: str = "",
        category: str = "",
        app: str = "",
        q: str = "",
        page: int = 1,
        page_size: int = 20,
    ) -> dict[str, Any]:
        db = self._db()
        start_ts = sqlite_utc_ts(start_dt)
        end_ts = sqlite_utc_ts(end_dt)
        where = ["created_at >= ?", "created_at <= ?"]
        params: list[Any] = [start_ts, end_ts]
        if severity and severity != "all":
            where.append("severity = ?")
            params.append(severity)
        if category and category != "all":
            where.append("category = ?")
            params.append(category)
        if app and app != "all":
            where.append("app = ?")
            params.append(app)
        if q:
            like = f"%{q}%"
            where.append("(message LIKE ? OR endpoint LIKE ? OR correlation_id LIKE ? OR error_id LIKE ?)")
            params.extend([like, like, like, like])
        where_sql = f"WHERE {' AND '.join(where)}"

        total = int(db.execute(f"SELECT COUNT(*) FROM monitoring_errors {where_sql}", params).fetchone()[0])
        offset = (page - 1) * page_size
        rows = db.execute(
            f"""
            SELECT error_id, category, severity, message, fingerprint, app, endpoint,
                   http_status, environment, feature, correlation_id, created_at
            FROM monitoring_errors
            {where_sql}
            ORDER BY created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, page_size, offset],
        ).fetchall()
        top_rows = db.execute(
            """
            SELECT fingerprint, category, severity, app, endpoint, http_status, message,
                   COUNT(*) AS occurrences, MAX(created_at) AS last_seen
            FROM monitoring_errors
            WHERE created_at >= ? AND created_at <= ?
            GROUP BY fingerprint
            ORDER BY occurrences DESC, last_seen DESC
            LIMIT 10
            """,
            (start_ts, end_ts),
        ).fetchall()
        items = [
            {
                "id": r[0],
                "category": r[1],
                "severity": r[2],
                "message": r[3],
                "fingerprint": r[4],
                "app": r[5],
                "endpoint": r[6],
                "http_status": r[7],
                "environment": r[8],
                "feature": r[9],
                "correlation_id": r[10],
                "created_at": _iso_utc(r[11]),
            }
            for r in rows
        ]
        top_errors = [
            {
                "fingerprint": r[0],
                "category": r[1],
                "severity": r[2],
                "app": r[3],
                "endpoint": r[4],
                "http_status": r[5],
                "message": r[6],
                "count": int(r[7]),
                "last_seen": _iso_utc(r[8]),
            }
            for r in top_rows
        ]
        return {
            "items": items,
            "top_errors": top_errors,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size),
        }

    def prune_analytics_data(self, *, event_days: int = 180, error_days: int = 90) -> dict[str, int]:
        db = self._db()
        ev_cutoff = sqlite_utc_ts(datetime.now(timezone.utc) - timedelta(days=max(7, int(event_days))))
        err_cutoff = sqlite_utc_ts(datetime.now(timezone.utc) - timedelta(days=max(7, int(error_days))))
        with db:
            ev_deleted = db.execute("DELETE FROM analytics_events WHERE created_at < ?", (ev_cutoff,)).rowcount
            err_deleted = db.execute("DELETE FROM monitoring_errors WHERE created_at < ?", (err_cutoff,)).rowcount
        return {"events_deleted": int(ev_deleted or 0), "errors_deleted": int(err_deleted or 0)}


class PostgresPlatformStore:
    """Durable Neon / standard PostgreSQL store using psycopg3 ConnectionPool."""

    engine = "postgresql"

    def __init__(self, database_url: str, *, min_size: int = DB_POOL_MIN, max_size: int = DB_POOL_MAX) -> None:
        self._database_url = normalize_postgres_url(database_url, is_production=IS_PRODUCTION)
        self._host_label = _safe_host_label(self._database_url)
        self._min_size = min_size
        self._max_size = max_size
        self._pool = None

    def init(self) -> None:
        if self._pool is not None:
            return
        try:
            from psycopg_pool import ConnectionPool
        except ImportError as exc:
            raise RuntimeError(
                "psycopg[binary,pool] is required when DATABASE_URL is configured. "
                "Install backend dependencies from backend/requirements.txt."
            ) from exc

        last_err: Optional[Exception] = None
        for attempt in range(3):
            try:
                pool = ConnectionPool(
                    conninfo=self._database_url,
                    min_size=self._min_size,
                    max_size=self._max_size,
                    timeout=10.0,
                    max_idle=300.0,
                    max_lifetime=1800.0,
                    check=ConnectionPool.check_connection,
                    open=True,
                )
                pool.wait(timeout=15.0)
                self._pool = pool
                self._run_migrations()
                print(f"[platform_store] Connected to PostgreSQL (host={self._host_label}, pool={self._min_size}-{self._max_size})")
                return
            except Exception as exc:
                last_err = exc
                if self._pool is not None:
                    try:
                        self._pool.close()
                    except Exception:
                        pass
                    self._pool = None
                if attempt < 2:
                    time.sleep(1.5 * (attempt + 1))

        raise RuntimeError(
            f"Could not connect to PostgreSQL host {self._host_label}: {type(last_err).__name__}"
        ) from last_err

    def _run_migrations(self) -> None:
        with self._pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS schema_migrations (
                        version INTEGER PRIMARY KEY,
                        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
                applied = {
                    int(r[0])
                    for r in conn.execute("SELECT version FROM schema_migrations").fetchall()
                }
                if 1 not in applied:
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS feedback (
                            feedback_id TEXT PRIMARY KEY,
                            idempotency_key TEXT UNIQUE,
                            user_uid TEXT,
                            name TEXT NOT NULL,
                            email TEXT NOT NULL,
                            category TEXT NOT NULL DEFAULT 'general',
                            message TEXT NOT NULL,
                            status TEXT NOT NULL DEFAULT 'new',
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_category ON feedback(category, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at DESC)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS feedback_notes (
                            note_id BIGSERIAL PRIMARY KEY,
                            feedback_id TEXT NOT NULL REFERENCES feedback(feedback_id) ON DELETE CASCADE,
                            admin_email TEXT NOT NULL,
                            content TEXT NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_notes_fid ON feedback_notes(feedback_id, created_at ASC)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS feedback_replies (
                            reply_id BIGSERIAL PRIMARY KEY,
                            feedback_id TEXT NOT NULL REFERENCES feedback(feedback_id) ON DELETE CASCADE,
                            admin_email TEXT NOT NULL,
                            message TEXT NOT NULL,
                            delivery_status TEXT NOT NULL DEFAULT 'recorded',
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_replies_fid ON feedback_replies(feedback_id, created_at ASC)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS admin_users (
                            admin_id BIGSERIAL PRIMARY KEY,
                            email TEXT NOT NULL UNIQUE,
                            name TEXT NOT NULL,
                            password_hash TEXT NOT NULL,
                            role TEXT NOT NULL DEFAULT 'admin',
                            disabled BOOLEAN NOT NULL DEFAULT FALSE,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS admin_sessions (
                            token_hash TEXT PRIMARY KEY,
                            admin_id BIGINT NOT NULL REFERENCES admin_users(admin_id) ON DELETE CASCADE,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            expires_at DOUBLE PRECISION NOT NULL
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions(admin_id)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_admin_sessions_exp ON admin_sessions(expires_at)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS notification_reads (
                            user_uid TEXT NOT NULL,
                            notification_id TEXT NOT NULL,
                            read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            PRIMARY KEY (user_uid, notification_id)
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_notification_reads_uid ON notification_reads(user_uid, read_at DESC)")
                    conn.execute(
                        "INSERT INTO schema_migrations (version) VALUES (%s) ON CONFLICT (version) DO NOTHING",
                        (1,),
                    )
                if 2 not in applied:
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS meetings (
                            meeting_id BIGSERIAL PRIMARY KEY,
                            user_id BIGINT,
                            owner_uid TEXT,
                            meeting_name TEXT,
                            date_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            renamed_at TIMESTAMPTZ,
                            video_url TEXT,
                            audio_url TEXT
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_meetings_owner ON meetings(owner_uid)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_meetings_video_url ON meetings(video_url)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS transcripts (
                            transcript_id BIGSERIAL PRIMARY KEY,
                            meeting_id BIGINT NOT NULL REFERENCES meetings(meeting_id) ON DELETE CASCADE,
                            content TEXT
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_transcripts_meeting ON transcripts(meeting_id)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS summaries (
                            summary_id BIGSERIAL PRIMARY KEY,
                            meeting_id BIGINT NOT NULL REFERENCES meetings(meeting_id) ON DELETE CASCADE,
                            content TEXT
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_summaries_meeting ON summaries(meeting_id)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS meeting_shares (
                            meeting_id BIGINT NOT NULL REFERENCES meetings(meeting_id) ON DELETE CASCADE,
                            recipient_uid TEXT NOT NULL,
                            PRIMARY KEY (meeting_id, recipient_uid)
                        )
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS meeting_history (
                            history_id BIGSERIAL PRIMARY KEY,
                            room_id TEXT NOT NULL,
                            user_uid TEXT NOT NULL,
                            meeting_name TEXT NOT NULL,
                            host_name TEXT,
                            participant_count INTEGER NOT NULL DEFAULT 1,
                            attendance_status TEXT NOT NULL DEFAULT 'attended',
                            started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            ended_at TIMESTAMPTZ,
                            duration_seconds INTEGER NOT NULL DEFAULT 0,
                            saved_meeting_id BIGINT,
                            has_recording BOOLEAN NOT NULL DEFAULT FALSE,
                            has_summary BOOLEAN NOT NULL DEFAULT FALSE,
                            UNIQUE(room_id, user_uid)
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_meeting_history_uid ON meeting_history(user_uid, started_at DESC)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS locker_states (
                            uid TEXT PRIMARY KEY,
                            locked BOOLEAN NOT NULL DEFAULT FALSE,
                            password_hash TEXT,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS scheduled_meetings (
                            id TEXT PRIMARY KEY,
                            room_id TEXT NOT NULL UNIQUE,
                            owner_uid TEXT NOT NULL,
                            title TEXT NOT NULL,
                            description TEXT NOT NULL DEFAULT '',
                            date_time TEXT NOT NULL,
                            duration_minutes INTEGER NOT NULL DEFAULT 60,
                            time_zone TEXT NOT NULL DEFAULT 'UTC',
                            participants_json TEXT NOT NULL DEFAULT '[]',
                            organizer_json TEXT NOT NULL DEFAULT '{}',
                            invite_token TEXT,
                            invite_tokens_json TEXT NOT NULL DEFAULT '{}',
                            meeting_url TEXT,
                            join_url TEXT,
                            host_url TEXT,
                            login_base TEXT,
                            email_results_json TEXT NOT NULL DEFAULT '[]',
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_scheduled_owner ON scheduled_meetings(owner_uid, date_time ASC)")
                    conn.execute(
                        "INSERT INTO schema_migrations (version) VALUES (%s) ON CONFLICT (version) DO NOTHING",
                        (2,),
                    )
                if 3 not in applied:
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS analytics_meta (
                            key TEXT PRIMARY KEY,
                            value TEXT NOT NULL,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS analytics_events (
                            event_id TEXT PRIMARY KEY,
                            event_type TEXT NOT NULL,
                            app TEXT NOT NULL,
                            page_path TEXT,
                            visitor_id_hash TEXT,
                            user_uid_hash TEXT,
                            session_id_hash TEXT,
                            feature TEXT,
                            outcome TEXT NOT NULL DEFAULT 'success',
                            error_code TEXT,
                            environment TEXT NOT NULL DEFAULT 'production',
                            is_bot BOOLEAN NOT NULL DEFAULT FALSE,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_visitor ON analytics_events(visitor_id_hash, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_user ON analytics_events(user_uid_hash, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_app ON analytics_events(app, created_at DESC)")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS monitoring_errors (
                            error_id TEXT PRIMARY KEY,
                            category TEXT NOT NULL,
                            severity TEXT NOT NULL,
                            message TEXT NOT NULL,
                            fingerprint TEXT NOT NULL,
                            app TEXT NOT NULL,
                            endpoint TEXT,
                            http_status INTEGER,
                            environment TEXT NOT NULL DEFAULT 'production',
                            feature TEXT,
                            correlation_id TEXT,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_created ON monitoring_errors(created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_severity ON monitoring_errors(severity, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_app ON monitoring_errors(app, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_category ON monitoring_errors(category, created_at DESC)")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_fingerprint ON monitoring_errors(fingerprint, created_at DESC)")
                    conn.execute(
                        "INSERT INTO schema_migrations (version) VALUES (%s) ON CONFLICT (version) DO NOTHING",
                        (3,),
                    )

    def close(self) -> None:
        if self._pool is not None:
            try:
                self._pool.close()
            except Exception:
                pass
            self._pool = None

    def _ensure_pool(self):
        if self._pool is None:
            self.init()
        return self._pool

    def _run(self, fn):
        try:
            pool = self._ensure_pool()
            with pool.connection() as conn:
                return fn(conn)
        except PlatformDatabaseUnavailableError:
            raise
        except Exception as exc:
            print(f"[platform_store] PostgreSQL operation failed: {type(exc).__name__}")
            raise PlatformDatabaseUnavailableError("Database temporarily unavailable. Please retry.") from exc

    def ping(self) -> bool:
        try:
            return bool(self._run(lambda c: c.execute("SELECT 1").fetchone()[0] == 1))
        except Exception:
            return False

    def storage_info(self) -> dict[str, Any]:
        from services.recording_storage import recording_storage

        rec_info = recording_storage.storage_info()
        return {
            "engine": "postgresql",
            "persistent": True,
            "is_production": IS_PRODUCTION,
            "persistent_disk_configured": True,
            "recordings_backend": rec_info["backend"],
            "recordings_persistent": rec_info["persistent"],
            "active_rooms_mode": "in-memory-single-worker",
            "note": (
                "Durable PostgreSQL storage active for feedback, admin accounts, sessions, notification reads, "
                "scheduled meetings, meeting history, transcripts, summaries, shares, and Locker states."
                + (
                    " Recordings are stored durably in S3-compatible object storage."
                    if rec_info["persistent"]
                    else " Warning: video recording blobs still use ephemeral local disk until R2/S3 is configured."
                )
            ),
        }

    # ── Feedback ──
    def create_feedback(
        self,
        *,
        name: str,
        email: str,
        category: str,
        message: str,
        user_uid: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> dict[str, Any]:
        def op(conn):
            with conn.transaction():
                feedback_id = f"fb-{secrets.token_hex(8)}"
                if idempotency_key:
                    row = conn.execute(
                        """
                        INSERT INTO feedback (
                            feedback_id, idempotency_key, user_uid, name, email, category, message, status
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, 'new')
                        ON CONFLICT (idempotency_key) DO NOTHING
                        RETURNING feedback_id, status
                        """,
                        (feedback_id, idempotency_key, user_uid, name, email, category, message),
                    ).fetchone()
                    if row:
                        return {"id": row[0], "status": row[1], "duplicate": False}
                    existing = conn.execute(
                        "SELECT feedback_id, status FROM feedback WHERE idempotency_key = %s",
                        (idempotency_key,),
                    ).fetchone()
                    if existing:
                        return {"id": existing[0], "status": existing[1], "duplicate": True}
                    raise PlatformDatabaseUnavailableError("Could not resolve duplicate feedback.")
                conn.execute(
                    """
                    INSERT INTO feedback (
                        feedback_id, idempotency_key, user_uid, name, email, category, message, status
                    ) VALUES (%s, NULL, %s, %s, %s, %s, %s, 'new')
                    """,
                    (feedback_id, user_uid, name, email, category, message),
                )
                return {"id": feedback_id, "status": "new", "duplicate": False}

        return self._run(op)

    def get_feedback_stats(self) -> dict[str, Any]:
        def op(conn):
            counts = {s: 0 for s in VALID_STATUSES}
            total = 0
            for status, count in conn.execute(
                "SELECT status, COUNT(*) FROM feedback GROUP BY status"
            ).fetchall():
                total += int(count)
                if status in counts:
                    counts[status] = int(count)
            return {"total": total, **counts, "storage": self.storage_info()}

        return self._run(op)

    def list_feedback(
        self,
        *,
        q: str = "",
        status: str = "",
        category: str = "",
        sort: str = "newest",
        page: int = 1,
        page_size: int = 10,
    ) -> dict[str, Any]:
        def op(conn):
            where: list[str] = []
            params: list[Any] = []
            if status and status != "all":
                where.append("status = %s")
                params.append(status)
            if category and category != "all":
                where.append("category = %s")
                params.append(category)
            if q:
                like = f"%{q}%"
                where.append("(name ILIKE %s OR email ILIKE %s OR message ILIKE %s OR feedback_id ILIKE %s)")
                params.extend([like, like, like, like])
            where_sql = f"WHERE {' AND '.join(where)}" if where else ""
            order_sql = {
                "newest": "created_at DESC",
                "oldest": "created_at ASC",
                "status": "CASE status WHEN 'new' THEN 0 WHEN 'pending' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END, created_at DESC",
            }.get(sort, "created_at DESC")
            total = int(conn.execute(f"SELECT COUNT(*) FROM feedback {where_sql}", params).fetchone()[0])
            offset = (page - 1) * page_size
            rows = conn.execute(
                f"""
                SELECT f.feedback_id, f.user_uid, f.name, f.email, f.category, f.message, f.status,
                       f.created_at, f.updated_at,
                       (SELECT COUNT(*) FROM feedback_notes n WHERE n.feedback_id = f.feedback_id),
                       (SELECT COUNT(*) FROM feedback_replies r WHERE r.feedback_id = f.feedback_id)
                FROM feedback f
                {where_sql}
                ORDER BY {order_sql}
                LIMIT %s OFFSET %s
                """,
                [*params, page_size, offset],
            ).fetchall()
            items = [
                {
                    "id": r[0],
                    "user_uid": r[1],
                    "name": r[2],
                    "email": r[3],
                    "category": r[4],
                    "message": r[5],
                    "status": r[6],
                    "created_at": _iso_utc(r[7]),
                    "updated_at": _iso_utc(r[8]),
                    "notes_count": int(r[9]),
                    "replies_count": int(r[10]),
                }
                for r in rows
            ]
            return {
                "items": items,
                "total": total,
                "page": page,
                "page_size": page_size,
                "total_pages": max(1, (total + page_size - 1) // page_size),
            }

        return self._run(op)

    def get_feedback_detail(self, feedback_id: str) -> Optional[dict[str, Any]]:
        def op(conn):
            row = conn.execute(
                """
                SELECT feedback_id, user_uid, name, email, category, message, status, created_at, updated_at
                FROM feedback WHERE feedback_id = %s
                """,
                (feedback_id,),
            ).fetchone()
            if not row:
                return None
            notes = [
                {"id": n[0], "admin_email": n[1], "content": n[2], "created_at": _iso_utc(n[3])}
                for n in conn.execute(
                    "SELECT note_id, admin_email, content, created_at FROM feedback_notes WHERE feedback_id = %s ORDER BY created_at ASC",
                    (feedback_id,),
                ).fetchall()
            ]
            replies = [
                {
                    "id": r[0],
                    "admin_email": r[1],
                    "message": r[2],
                    "delivery_status": r[3],
                    "created_at": _iso_utc(r[4]),
                }
                for r in conn.execute(
                    "SELECT reply_id, admin_email, message, delivery_status, created_at FROM feedback_replies WHERE feedback_id = %s ORDER BY created_at ASC",
                    (feedback_id,),
                ).fetchall()
            ]
            return {
                "id": row[0],
                "user_uid": row[1],
                "name": row[2],
                "email": row[3],
                "category": row[4],
                "message": row[5],
                "status": row[6],
                "created_at": _iso_utc(row[7]),
                "updated_at": _iso_utc(row[8]),
                "notes": notes,
                "replies": replies,
            }

        return self._run(op)

    def update_feedback_status(self, feedback_id: str, new_status: str) -> bool:
        def op(conn):
            with conn.transaction():
                cur = conn.execute(
                    "UPDATE feedback SET status = %s, updated_at = NOW() WHERE feedback_id = %s",
                    (new_status, feedback_id),
                )
                return cur.rowcount > 0

        return self._run(op)

    def add_feedback_note(self, feedback_id: str, admin_email: str, content: str) -> Optional[dict[str, Any]]:
        def op(conn):
            with conn.transaction():
                if not conn.execute("SELECT 1 FROM feedback WHERE feedback_id = %s", (feedback_id,)).fetchone():
                    return None
                row = conn.execute(
                    """
                    INSERT INTO feedback_notes (feedback_id, admin_email, content)
                    VALUES (%s, %s, %s)
                    RETURNING note_id, admin_email, content, created_at
                    """,
                    (feedback_id, admin_email, content),
                ).fetchone()
                conn.execute("UPDATE feedback SET updated_at = NOW() WHERE feedback_id = %s", (feedback_id,))
                return {"id": row[0], "admin_email": row[1], "content": row[2], "created_at": _iso_utc(row[3])}

        return self._run(op)

    def add_feedback_reply(
        self, feedback_id: str, admin_email: str, message: str, delivery_status: str = "recorded"
    ) -> Optional[dict[str, Any]]:
        def op(conn):
            with conn.transaction():
                if not conn.execute("SELECT 1 FROM feedback WHERE feedback_id = %s", (feedback_id,)).fetchone():
                    return None
                row = conn.execute(
                    """
                    INSERT INTO feedback_replies (feedback_id, admin_email, message, delivery_status)
                    VALUES (%s, %s, %s, %s)
                    RETURNING reply_id, admin_email, message, delivery_status, created_at
                    """,
                    (feedback_id, admin_email, message, delivery_status),
                ).fetchone()
                conn.execute("UPDATE feedback SET updated_at = NOW() WHERE feedback_id = %s", (feedback_id,))
                return {
                    "id": row[0],
                    "admin_email": row[1],
                    "message": row[2],
                    "delivery_status": row[3],
                    "created_at": _iso_utc(row[4]),
                }

        return self._run(op)

    # ── Admin Users & Sessions ──
    def count_admins(self) -> int:
        return int(self._run(lambda c: c.execute("SELECT COUNT(*) FROM admin_users").fetchone()[0]))

    def upsert_admin_user(self, email: str, name: str, password_hash: str) -> dict[str, Any]:
        def op(conn):
            with conn.transaction():
                existing = conn.execute("SELECT admin_id FROM admin_users WHERE email = %s", (email,)).fetchone()
                if existing:
                    conn.execute(
                        """
                        UPDATE admin_users
                        SET name = %s, password_hash = %s, disabled = FALSE, updated_at = NOW()
                        WHERE admin_id = %s
                        """,
                        (name, password_hash, existing[0]),
                    )
                    conn.execute("DELETE FROM admin_sessions WHERE admin_id = %s", (existing[0],))
                    return {"admin_id": existing[0], "email": email, "name": name, "updated": True}
                row = conn.execute(
                    """
                    INSERT INTO admin_users (email, name, password_hash, role, disabled)
                    VALUES (%s, %s, %s, 'admin', FALSE)
                    RETURNING admin_id
                    """,
                    (email, name, password_hash),
                ).fetchone()
                return {"admin_id": row[0], "email": email, "name": name, "updated": False}

        return self._run(op)

    def get_admin_by_email(self, email: str) -> Optional[dict[str, Any]]:
        def op(conn):
            row = conn.execute(
                "SELECT admin_id, email, name, password_hash, role, disabled FROM admin_users WHERE email = %s",
                (email,),
            ).fetchone()
            if not row:
                return None
            return {
                "admin_id": row[0],
                "email": row[1],
                "name": row[2],
                "password_hash": row[3],
                "role": row[4],
                "disabled": bool(row[5]),
            }

        return self._run(op)

    def prune_expired_sessions(self) -> None:
        try:
            def op(conn):
                with conn.transaction():
                    conn.execute("DELETE FROM admin_sessions WHERE expires_at <= %s", (time.time(),))

            self._run(op)
        except Exception:
            pass

    def create_admin_session(self, token_hash: str, admin_id: int, expires_at: float) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    "INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (%s, %s, %s)",
                    (token_hash, admin_id, expires_at),
                )

        self._run(op)

    def get_admin_session(self, token_hash: str) -> Optional[dict[str, Any]]:
        def op(conn):
            row = conn.execute(
                """
                SELECT u.admin_id, u.email, u.name, u.role, u.disabled, s.expires_at
                FROM admin_sessions s
                JOIN admin_users u ON u.admin_id = s.admin_id
                WHERE s.token_hash = %s
                """,
                (token_hash,),
            ).fetchone()
            if not row:
                return None
            return {
                "admin_id": row[0],
                "email": row[1],
                "name": row[2],
                "role": row[3],
                "disabled": bool(row[4]),
                "expires_at": float(row[5]),
            }

        return self._run(op)

    def delete_admin_session(self, token_hash: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute("DELETE FROM admin_sessions WHERE token_hash = %s", (token_hash,))

        self._run(op)

    # ── Notification Reads ──
    def list_notification_reads(self, user_uid: str, limit: int = 200) -> list[str]:
        def op(conn):
            rows = conn.execute(
                """
                SELECT notification_id FROM notification_reads
                WHERE user_uid = %s ORDER BY read_at DESC LIMIT %s
                """,
                (user_uid, limit),
            ).fetchall()
            return [r[0] for r in rows]

        return self._run(op)

    def mark_notifications_read(self, user_uid: str, notification_ids: list[str]) -> list[str]:
        def op(conn):
            if notification_ids:
                with conn.transaction():
                    with conn.cursor() as cur:
                        cur.executemany(
                            """
                            INSERT INTO notification_reads (user_uid, notification_id)
                            VALUES (%s, %s)
                            ON CONFLICT (user_uid, notification_id) DO NOTHING
                            """,
                            [(user_uid, nid) for nid in notification_ids],
                        )
            rows = conn.execute(
                """
                SELECT notification_id FROM notification_reads
                WHERE user_uid = %s ORDER BY read_at DESC LIMIT 500
                """,
                (user_uid,),
            ).fetchall()
            return [r[0] for r in rows]

        return self._run(op)

    # ── Locker State ──
    def has_locker_password(self, uid: str) -> bool:
        if not uid:
            return False
        return bool(
            self._run(
                lambda c: (
                    (row := c.execute("SELECT password_hash FROM locker_states WHERE uid = %s", (uid,)).fetchone())
                    and bool(row[0])
                )
            )
        )

    def set_locker_password_hash(self, uid: str, pw_hash: str) -> None:
        if not uid:
            return
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO locker_states (uid, locked, password_hash, updated_at)
                    VALUES (%s, FALSE, %s, NOW())
                    ON CONFLICT(uid) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = NOW()
                    """,
                    (uid, pw_hash),
                )
        self._run(op)

    def get_locker_password_hash(self, uid: str) -> Optional[str]:
        if not uid:
            return None
        return self._run(
            lambda c: (
                row[0]
                if (row := c.execute("SELECT password_hash FROM locker_states WHERE uid = %s", (uid,)).fetchone()) and row[0]
                else None
            )
        )

    def is_locker_locked(self, uid: str) -> bool:
        if not uid:
            return False
        return bool(
            self._run(
                lambda c: (
                    (row := c.execute("SELECT locked FROM locker_states WHERE uid = %s", (uid,)).fetchone())
                    and bool(row[0])
                )
            )
        )

    def set_locker_locked(self, uid: str, locked: bool) -> None:
        if not uid:
            return
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO locker_states (uid, locked, updated_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT(uid) DO UPDATE SET locked = EXCLUDED.locked, updated_at = NOW()
                    """,
                    (uid, bool(locked)),
                )
        self._run(op)

    # ── Meetings, Transcripts, Summaries & Shares ──
    def create_meeting(self, *, meeting_name: str, video_url: str, owner_uid: str, client_transcript: Optional[str] = None) -> int:
        def op(conn):
            with conn.transaction():
                meeting_id = int(
                    conn.execute(
                        """
                        INSERT INTO meetings (meeting_name, video_url, owner_uid, created_at, date_time)
                        VALUES (%s, %s, %s, NOW(), NOW())
                        RETURNING meeting_id
                        """,
                        (meeting_name, video_url, owner_uid),
                    ).fetchone()[0]
                )
                if client_transcript:
                    conn.execute(
                        "INSERT INTO transcripts (meeting_id, content) VALUES (%s, %s)",
                        (meeting_id, client_transcript),
                    )
                return meeting_id
        return self._run(op)

    def is_meeting_owner(self, meeting_id: int, uid: str) -> bool:
        return bool(
            self._run(
                lambda c: c.execute(
                    "SELECT 1 FROM meetings WHERE meeting_id = %s AND owner_uid = %s",
                    (meeting_id, uid),
                ).fetchone()
            )
        )

    def meeting_exists(self, meeting_id: int) -> bool:
        return bool(
            self._run(lambda c: c.execute("SELECT 1 FROM meetings WHERE meeting_id = %s", (meeting_id,)).fetchone())
        )

    def list_meetings_for_user(self, uid: str) -> list[dict[str, Any]]:
        def op(conn):
            rows = conn.execute(
                """
                SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = %s,
                       EXISTS(SELECT 1 FROM transcripts t WHERE t.meeting_id = meetings.meeting_id),
                       EXISTS(SELECT 1 FROM summaries s WHERE s.meeting_id = meetings.meeting_id)
                FROM meetings WHERE owner_uid = %s OR meeting_id IN
                (SELECT meeting_id FROM meeting_shares WHERE recipient_uid = %s)
                ORDER BY COALESCE(created_at, date_time) DESC
                """,
                (uid, uid, uid),
            ).fetchall()
            return [
                {
                    "meeting_id": int(r[0]),
                    "meeting_name": r[1],
                    "video_url": r[2],
                    "created_at": _iso_utc(r[3]),
                    "is_owner": bool(r[4]),
                    "has_transcript": bool(r[5]),
                    "has_summary": bool(r[6]),
                }
                for r in rows
            ]
        return self._run(op)

    def get_meeting_for_user(self, meeting_id: int, uid: str) -> Optional[dict[str, Any]]:
        def op(conn):
            row = conn.execute(
                """
                SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = %s
                FROM meetings WHERE meeting_id = %s AND (owner_uid = %s OR EXISTS (
                    SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = %s
                ))
                """,
                (uid, meeting_id, uid, uid),
            ).fetchone()
            if not row:
                return None
            t_row = conn.execute(
                "SELECT content FROM transcripts WHERE meeting_id = %s ORDER BY transcript_id DESC LIMIT 1",
                (meeting_id,),
            ).fetchone()
            s_row = conn.execute(
                "SELECT content FROM summaries WHERE meeting_id = %s ORDER BY summary_id DESC LIMIT 1",
                (meeting_id,),
            ).fetchone()
            return {
                "meeting_id": int(row[0]),
                "meeting_name": row[1],
                "video_url": row[2],
                "created_at": _iso_utc(row[3]),
                "is_owner": bool(row[4]),
                "transcript": t_row[0] if t_row else None,
                "summary": s_row[0] if s_row else None,
            }
        return self._run(op)

    def get_meeting_video_for_owner(self, meeting_id: int, uid: str) -> tuple[bool, Optional[str]]:
        def op(conn):
            row = conn.execute(
                "SELECT video_url FROM meetings WHERE meeting_id = %s AND owner_uid = %s",
                (meeting_id, uid),
            ).fetchone()
            if not row:
                return (False, None)
            return (True, row[0])
        return self._run(op)

    def delete_meeting_record(self, meeting_id: int, uid: str) -> bool:
        def op(conn):
            with conn.transaction():
                cur = conn.execute(
                    "DELETE FROM meetings WHERE meeting_id = %s AND owner_uid = %s",
                    (meeting_id, uid),
                )
                return cur.rowcount > 0
        return self._run(op)

    def get_authorized_video_record(
        self, uid: str, *, meeting_id: Optional[int] = None, filename: Optional[str] = None
    ) -> Optional[tuple[int, str]]:
        def op(conn):
            if meeting_id is not None:
                row = conn.execute(
                    """
                    SELECT meeting_id, video_url FROM meetings
                    WHERE meeting_id = %s AND (owner_uid = %s OR EXISTS (
                        SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = %s
                    ))
                    """,
                    (meeting_id, uid, uid),
                ).fetchone()
                return (int(row[0]), row[1]) if row else None
            if filename:
                row = conn.execute(
                    """
                    SELECT meeting_id, video_url FROM meetings
                    WHERE video_url = %s AND (owner_uid = %s OR EXISTS (
                        SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = %s
                    ))
                    """,
                    (filename, uid, uid),
                ).fetchone()
                return (int(row[0]), row[1]) if row else None
            return None
        return self._run(op)

    def is_video_authorized(self, filename: str, uid: str) -> bool:
        return bool(
            self._run(
                lambda c: c.execute(
                    """
                    SELECT 1 FROM meetings WHERE video_url = %s AND (owner_uid = %s OR EXISTS (
                        SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = %s
                    ))
                    """,
                    (filename, uid, uid),
                ).fetchone()
            )
        )

    def list_shares(self, meeting_id: int) -> list[str]:
        return self._run(
            lambda c: [
                r[0]
                for r in c.execute(
                    "SELECT recipient_uid FROM meeting_shares WHERE meeting_id = %s ORDER BY recipient_uid",
                    (meeting_id,),
                ).fetchall()
            ]
        )

    def add_share(self, meeting_id: int, recipient_uid: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    "INSERT INTO meeting_shares (meeting_id, recipient_uid) VALUES (%s, %s) ON CONFLICT (meeting_id, recipient_uid) DO NOTHING",
                    (meeting_id, recipient_uid),
                )
        self._run(op)

    def revoke_share(self, meeting_id: int, recipient_uid: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    "DELETE FROM meeting_shares WHERE meeting_id = %s AND recipient_uid = %s",
                    (meeting_id, recipient_uid),
                )
        self._run(op)

    def add_transcript(self, meeting_id: int, content: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute("INSERT INTO transcripts (meeting_id, content) VALUES (%s, %s)", (meeting_id, content))
        self._run(op)

    def get_latest_transcript(self, meeting_id: int) -> Optional[str]:
        return self._run(
            lambda c: (
                row[0]
                if (row := c.execute("SELECT content FROM transcripts WHERE meeting_id = %s ORDER BY transcript_id DESC LIMIT 1", (meeting_id,)).fetchone())
                else None
            )
        )

    def upsert_summary(self, meeting_id: int, content: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute("DELETE FROM summaries WHERE meeting_id = %s", (meeting_id,))
                conn.execute("INSERT INTO summaries (meeting_id, content) VALUES (%s, %s)", (meeting_id, content))
                conn.execute("UPDATE meeting_history SET has_summary = TRUE WHERE saved_meeting_id = %s", (meeting_id,))
        self._run(op)

    def add_summary(self, meeting_id: int, content: str) -> None:
        def op(conn):
            with conn.transaction():
                conn.execute("INSERT INTO summaries (meeting_id, content) VALUES (%s, %s)", (meeting_id, content))
                conn.execute("UPDATE meeting_history SET has_summary = TRUE WHERE saved_meeting_id = %s", (meeting_id,))
        self._run(op)

    # ── Meeting History ──
    def record_meeting_attendance(
        self,
        room_id: str,
        user_uid: str,
        meeting_name: str,
        host_name: Optional[str] = None,
        participant_count: int = 1,
        attendance_status: str = "attended",
    ) -> None:
        if not room_id or not user_uid:
            return
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO meeting_history (
                        room_id, user_uid, meeting_name, host_name, participant_count, attendance_status
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT(room_id, user_uid) DO UPDATE SET
                        meeting_name = COALESCE(EXCLUDED.meeting_name, meeting_history.meeting_name),
                        host_name = COALESCE(EXCLUDED.host_name, meeting_history.host_name),
                        participant_count = GREATEST(meeting_history.participant_count, EXCLUDED.participant_count),
                        attendance_status = CASE
                            WHEN meeting_history.attendance_status = 'hosted' THEN 'hosted'
                            ELSE EXCLUDED.attendance_status
                        END
                    """,
                    (room_id, user_uid, meeting_name or "Untitled Meeting", host_name, max(1, int(participant_count or 1)), attendance_status),
                )
        self._run(op)

    def finalize_meeting_attendance(
        self, room_id: str, user_uid: Optional[str] = None, duration_seconds: int = 0
    ) -> None:
        if not room_id:
            return
        secs = max(0, int(duration_seconds or 0))
        def op(conn):
            with conn.transaction():
                if user_uid:
                    conn.execute(
                        """
                        UPDATE meeting_history
                        SET ended_at = NOW(), duration_seconds = GREATEST(duration_seconds, %s)
                        WHERE room_id = %s AND user_uid = %s
                        """,
                        (secs, room_id, user_uid),
                    )
                else:
                    conn.execute(
                        """
                        UPDATE meeting_history
                        SET ended_at = NOW(), duration_seconds = GREATEST(duration_seconds, %s)
                        WHERE room_id = %s
                        """,
                        (secs, room_id),
                    )
        self._run(op)

    def link_saved_meeting_history(
        self,
        room_id: str,
        user_uid: str,
        saved_meeting_id: int,
        has_summary: bool = False,
        meeting_name: Optional[str] = None,
    ) -> None:
        if not room_id or not user_uid or not saved_meeting_id:
            return
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO meeting_history (
                        room_id, user_uid, meeting_name, attendance_status, ended_at, saved_meeting_id, has_recording, has_summary
                    ) VALUES (%s, %s, %s, 'hosted', NOW(), %s, TRUE, %s)
                    ON CONFLICT(room_id, user_uid) DO UPDATE SET
                        ended_at = NOW(),
                        saved_meeting_id = EXCLUDED.saved_meeting_id,
                        has_recording = TRUE,
                        has_summary = (meeting_history.has_summary OR EXCLUDED.has_summary)
                    """,
                    (room_id, user_uid, meeting_name or "Recorded Meeting", saved_meeting_id, bool(has_summary)),
                )
        self._run(op)

    def list_meeting_history(self, uid: str, limit: int = 50) -> list[dict[str, Any]]:
        def op(conn):
            rows = conn.execute(
                """
                SELECT h.history_id, h.room_id, h.meeting_name, h.host_name, h.participant_count,
                       h.attendance_status, h.started_at, h.ended_at, h.duration_seconds,
                       h.saved_meeting_id,
                       CASE WHEN m.meeting_id IS NOT NULL AND COALESCE(m.video_url, '') != '' THEN TRUE ELSE FALSE END AS has_rec,
                       CASE WHEN h.has_summary = TRUE OR (m.meeting_id IS NOT NULL AND EXISTS(
                           SELECT 1 FROM summaries s WHERE s.meeting_id = m.meeting_id
                       )) THEN TRUE ELSE FALSE END AS has_sum
                FROM meeting_history h
                LEFT JOIN meetings m ON m.meeting_id = h.saved_meeting_id
                WHERE h.user_uid = %s
                ORDER BY h.started_at DESC
                LIMIT %s
                """,
                (uid, limit),
            ).fetchall()
            return [
                {
                    "history_id": int(r[0]),
                    "room_id": r[1],
                    "meeting_name": r[2],
                    "host_name": r[3],
                    "participant_count": int(r[4] or 1),
                    "attendance_status": r[5] or "attended",
                    "started_at": _iso_utc(r[6]),
                    "ended_at": _iso_utc(r[7]),
                    "duration_seconds": int(r[8] or 0),
                    "saved_meeting_id": int(r[9]) if r[10] else None,
                    "has_recording": bool(r[10]),
                    "has_summary": bool(r[11]),
                }
                for r in rows
            ]
        return self._run(op)

    # ── Scheduled Meetings ──
    def _row_to_scheduled(self, r) -> dict[str, Any]:
        return {
            "id": r[0],
            "roomId": r[1],
            "ownerUid": r[2],
            "title": r[3],
            "description": r[4] or "",
            "dateTime": r[5],
            "durationMinutes": int(r[6] or 60),
            "timeZone": r[7] or "UTC",
            "participants": json.loads(r[8] or "[]"),
            "organizer": json.loads(r[9] or "{}"),
            "inviteToken": r[10],
            "inviteTokensByEmail": json.loads(r[11] or "{}"),
            "meetingUrl": r[12],
            "joinUrl": r[13],
            "hostUrl": r[14],
            "loginBase": r[15],
            "emailResults": json.loads(r[16] or "[]"),
            "createdAt": _iso_utc(r[17]),
            "updatedAt": _iso_utc(r[18]),
        }

    def upsert_scheduled_meeting(self, data: dict[str, Any]) -> dict[str, Any]:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO scheduled_meetings (
                        id, room_id, owner_uid, title, description, date_time, duration_minutes,
                        time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                        meeting_url, join_url, host_url, login_base, email_results_json, updated_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT(id) DO UPDATE SET
                        title = EXCLUDED.title,
                        description = EXCLUDED.description,
                        date_time = EXCLUDED.date_time,
                        duration_minutes = EXCLUDED.duration_minutes,
                        time_zone = EXCLUDED.time_zone,
                        participants_json = EXCLUDED.participants_json,
                        invite_tokens_json = EXCLUDED.invite_tokens_json,
                        email_results_json = EXCLUDED.email_results_json,
                        updated_at = NOW()
                    """,
                    (
                        data["id"],
                        data["roomId"],
                        data["ownerUid"],
                        data["title"],
                        data.get("description") or "",
                        data["dateTime"],
                        int(data.get("durationMinutes") or 60),
                        data.get("timeZone") or "UTC",
                        json.dumps(data.get("participants") or []),
                        json.dumps(data.get("organizer") or {}),
                        data.get("inviteToken"),
                        json.dumps(data.get("inviteTokensByEmail") or {}),
                        data.get("meetingUrl"),
                        data.get("joinUrl"),
                        data.get("hostUrl"),
                        data.get("loginBase"),
                        json.dumps(data.get("emailResults") or []),
                    ),
                )
        self._run(op)
        return self.get_scheduled_meeting(data["id"]) or data

    def get_scheduled_meeting(self, meeting_id: str) -> Optional[dict[str, Any]]:
        def op(conn):
            row = conn.execute(
                """
                SELECT id, room_id, owner_uid, title, description, date_time, duration_minutes,
                       time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                       meeting_url, join_url, host_url, login_base, email_results_json, created_at, updated_at
                FROM scheduled_meetings WHERE id = %s
                """,
                (meeting_id,),
            ).fetchone()
            return self._row_to_scheduled(row) if row else None
        return self._run(op)

    def list_scheduled_meetings_for_user(self, uid: str, email: Optional[str] = None) -> list[dict[str, Any]]:
        def op(conn):
            rows = conn.execute(
                """
                SELECT id, room_id, owner_uid, title, description, date_time, duration_minutes,
                       time_zone, participants_json, organizer_json, invite_token, invite_tokens_json,
                       meeting_url, join_url, host_url, login_base, email_results_json, created_at, updated_at
                FROM scheduled_meetings
                ORDER BY date_time ASC
                """
            ).fetchall()
            normalized_email = (email or "").strip().lower()
            results = []
            for r in rows:
                item = self._row_to_scheduled(r)
                if item["ownerUid"] == uid or (normalized_email and normalized_email in item["participants"]):
                    results.append(item)
            return results
        return self._run(op)

    def delete_scheduled_meeting(self, meeting_id: str, owner_uid: str) -> bool:
        def op(conn):
            with conn.transaction():
                cur = conn.execute(
                    "DELETE FROM scheduled_meetings WHERE id = %s AND owner_uid = %s",
                    (meeting_id, owner_uid),
                )
                return cur.rowcount > 0
        return self._run(op)

    # ── Analytics & Error Monitoring ──
    def get_tracking_started_at(self) -> str:
        def op(conn):
            row = conn.execute("SELECT value FROM analytics_meta WHERE key = 'tracking_started_at'").fetchone()
            if row and row[0]:
                return row[0]
            now_iso = iso_utc(datetime.now(timezone.utc))
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO analytics_meta (key, value, updated_at)
                    VALUES ('tracking_started_at', %s, NOW())
                    ON CONFLICT (key) DO NOTHING
                    """,
                    (now_iso,),
                )
            row = conn.execute("SELECT value FROM analytics_meta WHERE key = 'tracking_started_at'").fetchone()
            return row[0] if row and row[0] else now_iso
        return self._run(op)

    def record_analytics_event(
        self,
        *,
        event_id: str,
        event_type: str,
        app: str,
        page_path: Optional[str] = None,
        visitor_id_hash: Optional[str] = None,
        user_uid_hash: Optional[str] = None,
        session_id_hash: Optional[str] = None,
        feature: Optional[str] = None,
        outcome: str = "success",
        error_code: Optional[str] = None,
        environment: str = "production",
        is_bot: bool = False,
        created_at: Optional[datetime] = None,
    ) -> bool:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO analytics_meta (key, value, updated_at)
                    VALUES ('tracking_started_at', %s, NOW())
                    ON CONFLICT (key) DO NOTHING
                    """,
                    (iso_utc(datetime.now(timezone.utc)),),
                )
                cur = conn.execute(
                    """
                    INSERT INTO analytics_events (
                        event_id, event_type, app, page_path, visitor_id_hash, user_uid_hash,
                        session_id_hash, feature, outcome, error_code, environment, is_bot, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (event_id) DO NOTHING
                    """,
                    (
                        event_id, event_type, app, page_path, visitor_id_hash, user_uid_hash,
                        session_id_hash, feature, outcome, error_code, environment, bool(is_bot),
                        created_at or datetime.now(timezone.utc),
                    ),
                )
                return cur.rowcount > 0
        return self._run(op)

    def record_monitoring_error(
        self,
        *,
        error_id: str,
        category: str,
        severity: str,
        message: str,
        fingerprint: str,
        app: str,
        endpoint: Optional[str] = None,
        http_status: Optional[int] = None,
        environment: str = "production",
        feature: Optional[str] = None,
        correlation_id: Optional[str] = None,
        created_at: Optional[datetime] = None,
    ) -> bool:
        def op(conn):
            with conn.transaction():
                conn.execute(
                    """
                    INSERT INTO analytics_meta (key, value, updated_at)
                    VALUES ('tracking_started_at', %s, NOW())
                    ON CONFLICT (key) DO NOTHING
                    """,
                    (iso_utc(datetime.now(timezone.utc)),),
                )
                cur = conn.execute(
                    """
                    INSERT INTO monitoring_errors (
                        error_id, category, severity, message, fingerprint, app,
                        endpoint, http_status, environment, feature, correlation_id, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (error_id) DO NOTHING
                    """,
                    (
                        error_id, category, severity, message, fingerprint, app,
                        endpoint, http_status, environment, feature, correlation_id,
                        created_at or datetime.now(timezone.utc),
                    ),
                )
                return cur.rowcount > 0
        return self._run(op)

    def count_total_recorded_meetings(self) -> int:
        def op(conn):
            history_rooms = conn.execute("SELECT COUNT(DISTINCT room_id) FROM meeting_history").fetchone()[0]
            saved_meetings = conn.execute("SELECT COUNT(*) FROM meetings").fetchone()[0]
            return int(max(history_rooms or 0, saved_meetings or 0))
        return self._run(op)

    def get_analytics_summary(self, start_dt: datetime, end_dt: datetime) -> dict[str, Any]:
        tracking_started_at = self.get_tracking_started_at()
        now = datetime.now(timezone.utc)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        d7_start = today_start - timedelta(days=6)
        d30_start = today_start - timedelta(days=29)

        def op(conn):
            events = conn.execute(
                """
                SELECT event_type, app, page_path, visitor_id_hash, user_uid_hash, feature, outcome, created_at
                FROM analytics_events
                WHERE is_bot = FALSE AND created_at >= %s AND created_at <= %s
                ORDER BY created_at ASC
                """,
                (start_dt, end_dt),
            ).fetchall()
            bot_excluded = int(
                conn.execute(
                    "SELECT COUNT(*) FROM analytics_events WHERE is_bot = TRUE AND created_at >= %s AND created_at <= %s",
                    (start_dt, end_dt),
                ).fetchone()[0]
            )
            prior_visitors = {
                r[0] for r in conn.execute(
                    "SELECT DISTINCT visitor_id_hash FROM analytics_events WHERE is_bot = FALSE AND visitor_id_hash IS NOT NULL AND created_at < %s",
                    (start_dt,),
                ).fetchall()
            }
            prior_users = {
                r[0] for r in conn.execute(
                    "SELECT DISTINCT user_uid_hash FROM analytics_events WHERE is_bot = FALSE AND user_uid_hash IS NOT NULL AND created_at < %s",
                    (start_dt,),
                ).fetchall()
            }

            def _distinct_since(col: str, since_dt: datetime) -> set[str]:
                return {
                    r[0] for r in conn.execute(
                        f"SELECT DISTINCT {col} FROM analytics_events WHERE is_bot = FALSE AND {col} IS NOT NULL AND created_at >= %s AND created_at <= %s",
                        (since_dt, now),
                    ).fetchall()
                }

            errors = conn.execute(
                """
                SELECT category, severity, app, created_at
                FROM monitoring_errors
                WHERE created_at >= %s AND created_at <= %s
                """,
                (start_dt, end_dt),
            ).fetchall()

            agg = compute_analytics_aggregates(
                events_in_range=events,
                prior_visitors=prior_visitors,
                prior_users=prior_users,
                active_users_1d=_distinct_since("user_uid_hash", today_start),
                active_users_7d=_distinct_since("user_uid_hash", d7_start),
                active_users_30d=_distinct_since("user_uid_hash", d30_start),
                visitors_1d=_distinct_since("visitor_id_hash", today_start),
                visitors_7d=_distinct_since("visitor_id_hash", d7_start),
                visitors_30d=_distinct_since("visitor_id_hash", d30_start),
                errors_in_range=errors,
                start_dt=start_dt,
                end_dt=end_dt,
                bot_events_excluded=bot_excluded,
            )
            history_rooms = conn.execute("SELECT COUNT(DISTINCT room_id) FROM meeting_history").fetchone()[0]
            saved_meetings = conn.execute("SELECT COUNT(*) FROM meetings").fetchone()[0]
            agg["tracking_started_at"] = tracking_started_at
            agg["meetings"]["persisted_meetings_total"] = int(max(history_rooms or 0, saved_meetings or 0))
            agg["storage"] = self.storage_info()
            return agg

        return self._run(op)

    def list_monitoring_errors(
        self,
        *,
        start_dt: datetime,
        end_dt: datetime,
        severity: str = "",
        category: str = "",
        app: str = "",
        q: str = "",
        page: int = 1,
        page_size: int = 20,
    ) -> dict[str, Any]:
        def op(conn):
            where = ["created_at >= %s", "created_at <= %s"]
            params: list[Any] = [start_dt, end_dt]
            if severity and severity != "all":
                where.append("severity = %s")
                params.append(severity)
            if category and category != "all":
                where.append("category = %s")
                params.append(category)
            if app and app != "all":
                where.append("app = %s")
                params.append(app)
            if q:
                like = f"%{q}%"
                where.append("(message ILIKE %s OR endpoint ILIKE %s OR correlation_id ILIKE %s OR error_id ILIKE %s)")
                params.extend([like, like, like, like])
            where_sql = f"WHERE {' AND '.join(where)}"

            total = int(conn.execute(f"SELECT COUNT(*) FROM monitoring_errors {where_sql}", params).fetchone()[0])
            offset = (page - 1) * page_size
            rows = conn.execute(
                f"""
                SELECT error_id, category, severity, message, fingerprint, app, endpoint,
                       http_status, environment, feature, correlation_id, created_at
                FROM monitoring_errors
                {where_sql}
                ORDER BY created_at DESC
                LIMIT %s OFFSET %s
                """,
                [*params, page_size, offset],
            ).fetchall()
            top_rows = conn.execute(
                """
                SELECT fingerprint,
                       MAX(category) AS category,
                       MAX(severity) AS severity,
                       MAX(app) AS app,
                       MAX(endpoint) AS endpoint,
                       MAX(http_status) AS http_status,
                       MAX(message) AS message,
                       COUNT(*) AS occurrences,
                       MAX(created_at) AS last_seen
                FROM monitoring_errors
                WHERE created_at >= %s AND created_at <= %s
                GROUP BY fingerprint
                ORDER BY occurrences DESC, last_seen DESC
                LIMIT 10
                """,
                (start_dt, end_dt),
            ).fetchall()
            items = [
                {
                    "id": r[0],
                    "category": r[1],
                    "severity": r[2],
                    "message": r[3],
                    "fingerprint": r[4],
                    "app": r[5],
                    "endpoint": r[6],
                    "http_status": r[7],
                    "environment": r[8],
                    "feature": r[9],
                    "correlation_id": r[10],
                    "created_at": _iso_utc(r[11]),
                }
                for r in rows
            ]
            top_errors = [
                {
                    "fingerprint": r[0],
                    "category": r[1],
                    "severity": r[2],
                    "app": r[3],
                    "endpoint": r[4],
                    "http_status": r[5],
                    "message": r[6],
                    "count": int(r[7]),
                    "last_seen": _iso_utc(r[8]),
                }
                for r in top_rows
            ]
            return {
                "items": items,
                "top_errors": top_errors,
                "total": total,
                "page": page,
                "page_size": page_size,
                "total_pages": max(1, (total + page_size - 1) // page_size),
            }
        return self._run(op)

    def prune_analytics_data(self, *, event_days: int = 180, error_days: int = 90) -> dict[str, int]:
        ev_cutoff = datetime.now(timezone.utc) - timedelta(days=max(7, int(event_days)))
        err_cutoff = datetime.now(timezone.utc) - timedelta(days=max(7, int(error_days)))

        def op(conn):
            with conn.transaction():
                ev_deleted = conn.execute("DELETE FROM analytics_events WHERE created_at < %s", (ev_cutoff,)).rowcount
                err_deleted = conn.execute("DELETE FROM monitoring_errors WHERE created_at < %s", (err_cutoff,)).rowcount
            return {"events_deleted": int(ev_deleted or 0), "errors_deleted": int(err_deleted or 0)}
        return self._run(op)


def create_platform_store(
    *,
    database_url: str = DATABASE_URL,
    is_production: bool = IS_PRODUCTION,
):
    engine, normalized_url = validate_platform_db_config(
        database_url=database_url,
        is_production=is_production,
    )
    if engine == "postgresql":
        assert normalized_url is not None
        return PostgresPlatformStore(normalized_url)
    return SQLitePlatformStore()


# Default singleton initialized safely on FastAPI startup lifespan.
platform_store = create_platform_store()


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
