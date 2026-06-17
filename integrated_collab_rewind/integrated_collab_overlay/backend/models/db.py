
import sqlite3
from config import DB_FILE

conn = sqlite3.connect(DB_FILE, check_same_thread=False)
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

conn.commit()
