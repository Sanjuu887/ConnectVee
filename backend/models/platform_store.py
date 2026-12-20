"""Dual-mode durable storage for Feedback, Admin Auth, Admin Sessions & Notification Reads.

- Production (IS_PRODUCTION=True): Requires a valid PostgreSQL DATABASE_URL (e.g. Neon)
  with SSL enforced. Refuses to start rather than silently falling back to ephemeral SQLite.
- Local development (IS_PRODUCTION=False): Uses local SQLite (sharing models.db.conn)
  when DATABASE_URL is unset, or PostgreSQL when DATABASE_URL is provided.
"""

from __future__ import annotations

import hashlib
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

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
_MIGRATION_VERSION = 1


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
        return {
            "engine": "sqlite",
            "persistent": custom_data_dir or not IS_PRODUCTION,
            "is_production": IS_PRODUCTION,
            "persistent_disk_configured": custom_data_dir,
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
                if _MIGRATION_VERSION not in applied:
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
                        (_MIGRATION_VERSION,),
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
        return {
            "engine": "postgresql",
            "persistent": True,
            "is_production": IS_PRODUCTION,
            "persistent_disk_configured": True,
            "note": (
                "Durable PostgreSQL storage active for feedback, admin accounts, "
                "admin sessions, and notification read states. Meeting recordings and "
                "legacy Locker tables still use local storage until migrated separately."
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
