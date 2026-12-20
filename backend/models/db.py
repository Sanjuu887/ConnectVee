
import base64
import hashlib
import hmac
import os
import sqlite3
from pathlib import Path
from config import DB_FILE, IS_PRODUCTION

Path(DB_FILE).parent.mkdir(parents=True, exist_ok=True)
conn = sqlite3.connect(DB_FILE, check_same_thread=False)
conn.execute("PRAGMA busy_timeout = 5000")
if IS_PRODUCTION or os.getenv("SQLITE_WAL", "0") == "1":
    try:
        conn.execute("PRAGMA journal_mode = WAL")
    except sqlite3.OperationalError:
        pass
conn.execute("PRAGMA foreign_keys = ON")
cur = conn.cursor()

# Users table
cur.execute("""
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT UNIQUE,
    password_hash TEXT
)
""")

# Meetings table
cur.execute("""
CREATE TABLE IF NOT EXISTS meetings (
    meeting_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    meeting_name TEXT,
    date_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    renamed_at DATETIME,
    video_url TEXT,
    audio_url TEXT,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
)
""")

# Transcripts table
cur.execute("""
CREATE TABLE IF NOT EXISTS transcripts (
    transcript_id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id INTEGER,
    content TEXT,
    FOREIGN KEY (meeting_id) REFERENCES meetings(meeting_id) ON DELETE CASCADE
)
""")

# Summaries table
cur.execute("""
CREATE TABLE IF NOT EXISTS summaries (
    summary_id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id INTEGER,
    content TEXT,
    FOREIGN KEY (meeting_id) REFERENCES meetings(meeting_id) ON DELETE CASCADE
)
""")

# Notes table - AI-assisted personalized notes linked to timestamps
cur.execute("""
CREATE TABLE IF NOT EXISTS notes (
    note_id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id INTEGER,
    user_id INTEGER,
    content TEXT,
    timestamp_seconds REAL,
    ai_suggested BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (meeting_id) REFERENCES meetings(meeting_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
)
""")

# Create indexes for faster note search
cur.execute("CREATE INDEX IF NOT EXISTS idx_notes_meeting ON notes(meeting_id)")
cur.execute("CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id)")
cur.execute("CREATE INDEX IF NOT EXISTS idx_notes_content ON notes(content)")

with conn:
    conn.execute("BEGIN IMMEDIATE")
    if "owner_uid" not in {column[1] for column in conn.execute("PRAGMA table_info(meetings)")}:
        conn.execute("ALTER TABLE meetings ADD COLUMN owner_uid TEXT")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_meetings_owner ON meetings(owner_uid)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS meeting_shares (
            meeting_id INTEGER NOT NULL REFERENCES meetings(meeting_id) ON DELETE CASCADE,
            recipient_uid TEXT NOT NULL,
            PRIMARY KEY (meeting_id, recipient_uid)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS meeting_history (
            history_id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_id TEXT NOT NULL,
            user_uid TEXT NOT NULL,
            meeting_name TEXT NOT NULL,
            host_name TEXT,
            participant_count INTEGER DEFAULT 1,
            attendance_status TEXT DEFAULT 'attended',
            started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            ended_at DATETIME,
            duration_seconds INTEGER DEFAULT 0,
            saved_meeting_id INTEGER,
            has_recording BOOLEAN DEFAULT 0,
            has_summary BOOLEAN DEFAULT 0,
            UNIQUE(room_id, user_uid)
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_meeting_history_uid ON meeting_history(user_uid, started_at DESC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS locker_states (
            uid TEXT PRIMARY KEY,
            locked BOOLEAN NOT NULL DEFAULT 0,
            password_hash TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    if "password_hash" not in {column[1] for column in conn.execute("PRAGMA table_info(locker_states)")}:
        conn.execute("ALTER TABLE locker_states ADD COLUMN password_hash TEXT")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS feedback (
            feedback_id TEXT PRIMARY KEY,
            idempotency_key TEXT UNIQUE,
            user_uid TEXT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'general',
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'new',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_category ON feedback(category, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at DESC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS feedback_notes (
            note_id INTEGER PRIMARY KEY AUTOINCREMENT,
            feedback_id TEXT NOT NULL REFERENCES feedback(feedback_id) ON DELETE CASCADE,
            admin_email TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_notes_fid ON feedback_notes(feedback_id, created_at ASC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS feedback_replies (
            reply_id INTEGER PRIMARY KEY AUTOINCREMENT,
            feedback_id TEXT NOT NULL REFERENCES feedback(feedback_id) ON DELETE CASCADE,
            admin_email TEXT NOT NULL,
            message TEXT NOT NULL,
            delivery_status TEXT NOT NULL DEFAULT 'recorded',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_replies_fid ON feedback_replies(feedback_id, created_at ASC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS admin_users (
            admin_id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'admin',
            disabled BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS admin_sessions (
            token_hash TEXT PRIMARY KEY,
            admin_id INTEGER NOT NULL REFERENCES admin_users(admin_id) ON DELETE CASCADE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            expires_at REAL NOT NULL
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions(admin_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_admin_sessions_exp ON admin_sessions(expires_at)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS notification_reads (
            user_uid TEXT NOT NULL,
            notification_id TEXT NOT NULL,
            read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_uid, notification_id)
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_notification_reads_uid ON notification_reads(user_uid, read_at DESC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS scheduled_meetings (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL UNIQUE,
            owner_uid TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            date_time TEXT NOT NULL,
            duration_minutes INTEGER DEFAULT 60,
            time_zone TEXT DEFAULT 'UTC',
            participants_json TEXT NOT NULL DEFAULT '[]',
            organizer_json TEXT NOT NULL DEFAULT '{}',
            invite_token TEXT,
            invite_tokens_json TEXT NOT NULL DEFAULT '{}',
            meeting_url TEXT,
            join_url TEXT,
            host_url TEXT,
            login_base TEXT,
            email_results_json TEXT NOT NULL DEFAULT '[]',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_scheduled_owner ON scheduled_meetings(owner_uid, date_time ASC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS analytics_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("""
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
            environment TEXT NOT NULL DEFAULT 'development',
            is_bot BOOLEAN NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_visitor ON analytics_events(visitor_id_hash, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_user ON analytics_events(user_uid_hash, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_analytics_events_app ON analytics_events(app, created_at DESC)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS monitoring_errors (
            error_id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            message TEXT NOT NULL,
            fingerprint TEXT NOT NULL,
            app TEXT NOT NULL,
            endpoint TEXT,
            http_status INTEGER,
            environment TEXT NOT NULL DEFAULT 'development',
            feature TEXT,
            correlation_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_created ON monitoring_errors(created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_severity ON monitoring_errors(severity, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_app ON monitoring_errors(app, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_category ON monitoring_errors(category, created_at DESC)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_monitoring_errors_fingerprint ON monitoring_errors(fingerprint, created_at DESC)")


LOCKER_PASSWORD_MIN_LEN = 6
LOCKER_PASSWORD_MAX_LEN = 128


def validate_locker_password(password: str):
    if not isinstance(password, str) or not password or not password.strip():
        return "Password cannot be empty."
    if len(password) < LOCKER_PASSWORD_MIN_LEN:
        return f"Password must be at least {LOCKER_PASSWORD_MIN_LEN} characters."
    if len(password) > LOCKER_PASSWORD_MAX_LEN:
        return f"Password must be {LOCKER_PASSWORD_MAX_LEN} characters or fewer."
    return None


def hash_locker_password(password: str) -> str:
    salt = os.urandom(16)
    n, r, p = 16384, 8, 1
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=32)
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    hash_b64 = base64.urlsafe_b64encode(derived).decode("ascii")
    return f"scrypt${n}${r}${p}${salt_b64}${hash_b64}"


def verify_locker_password_hash(password: str, stored_hash: str) -> bool:
    if not isinstance(password, str) or not password or not isinstance(stored_hash, str):
        return False
    try:
        parts = stored_hash.split("$")
        if len(parts) != 6 or parts[0] != "scrypt":
            return False
        n, r, p = int(parts[1]), int(parts[2]), int(parts[3])
        salt = base64.urlsafe_b64decode(parts[4].encode("ascii"))
        expected = base64.urlsafe_b64decode(parts[5].encode("ascii"))
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=len(expected))
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def has_locker_password(uid: str) -> bool:
    if not uid:
        return False
    row = conn.execute("SELECT password_hash FROM locker_states WHERE uid = ?", (uid,)).fetchone()
    return bool(row and row[0])


def set_locker_password(uid: str, password: str) -> None:
    if not uid:
        return
    pw_hash = hash_locker_password(password)
    with conn:
        conn.execute(
            """
            INSERT INTO locker_states (uid, locked, password_hash, updated_at)
            VALUES (?, 0, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(uid) DO UPDATE SET password_hash = excluded.password_hash, updated_at = CURRENT_TIMESTAMP
            """,
            (uid, pw_hash),
        )


def verify_locker_password(uid: str, password: str) -> bool:
    if not uid:
        return False
    row = conn.execute("SELECT password_hash FROM locker_states WHERE uid = ?", (uid,)).fetchone()
    if not row or not row[0]:
        return False
    return verify_locker_password_hash(password, row[0])


def is_locker_locked(uid: str) -> bool:
    if not uid:
        return False
    row = conn.execute("SELECT locked FROM locker_states WHERE uid = ?", (uid,)).fetchone()
    return bool(row and row[0])


def set_locker_locked(uid: str, locked: bool) -> None:
    if not uid:
        return
    with conn:
        conn.execute(
            """
            INSERT INTO locker_states (uid, locked, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(uid) DO UPDATE SET locked = excluded.locked, updated_at = CURRENT_TIMESTAMP
            """,
            (uid, 1 if locked else 0),
        )


def record_meeting_attendance(
    room_id: str,
    user_uid: str,
    meeting_name: str,
    host_name: str = None,
    participant_count: int = 1,
    attendance_status: str = "attended",
) -> None:
    if not room_id or not user_uid:
        return
    with conn:
        conn.execute(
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


def finalize_meeting_attendance(room_id: str, user_uid: str = None, duration_seconds: int = 0) -> None:
    if not room_id:
        return
    secs = max(0, int(duration_seconds or 0))
    with conn:
        if user_uid:
            conn.execute(
                """
                UPDATE meeting_history
                SET ended_at = CURRENT_TIMESTAMP,
                    duration_seconds = MAX(duration_seconds, ?)
                WHERE room_id = ? AND user_uid = ?
                """,
                (secs, room_id, user_uid),
            )
        else:
            conn.execute(
                """
                UPDATE meeting_history
                SET ended_at = CURRENT_TIMESTAMP,
                    duration_seconds = MAX(duration_seconds, ?)
                WHERE room_id = ?
                """,
                (secs, room_id),
            )


def link_saved_meeting_history(
    room_id: str,
    user_uid: str,
    saved_meeting_id: int,
    has_summary: bool = False,
    meeting_name: str = None,
) -> None:
    if not room_id or not user_uid or not saved_meeting_id:
        return
    with conn:
        conn.execute(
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
