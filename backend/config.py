"""Environment and storage paths for the meeting backend."""

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

IS_PRODUCTION = (
    bool(os.getenv("RENDER"))
    or os.getenv("ENVIRONMENT", "").strip().lower() == "production"
)

_raw_data_dir = os.getenv("BACKEND_DATA_DIR", "").strip()
BACKEND_DATA_DIR = Path(_raw_data_dir).resolve() if _raw_data_dir else BACKEND_DIR

_raw_db_file = (os.getenv("DB_FILE") or os.getenv("DATABASE_PATH") or "").strip()
DB_FILE = str(Path(_raw_db_file).resolve() if _raw_db_file else (BACKEND_DATA_DIR / "meetings.db"))

_raw_upload_dir = (os.getenv("UPLOAD_FOLDER") or os.getenv("UPLOADS_DIR") or "").strip()
UPLOAD_FOLDER = str(
    Path(_raw_upload_dir).resolve() if _raw_upload_dir else (BACKEND_DATA_DIR / "uploads")
)

_raw_cache_dir = os.getenv("INCLUSIVE_CACHE_DIR", "").strip()
INCLUSIVE_CACHE_DIR = str(
    Path(_raw_cache_dir).resolve() if _raw_cache_dir else (BACKEND_DATA_DIR / ".inclusive-cache")
)

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "whisper-large-v3-turbo")
GROQ_API_KEY = (os.getenv("GROQ_API_KEY") or "").strip().strip('"').strip("'")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")


def _positive_int(env_name: str, default: int, minimum: int = 1, maximum: int | None = None) -> int:
    raw = os.getenv(env_name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    if value < minimum:
        return minimum
    if maximum is not None and value > maximum:
        return maximum
    return value


MAX_UPLOAD_MB = _positive_int("MAX_UPLOAD_MB", 100, minimum=1, maximum=1024)
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

GROQ_MAX_AUDIO_MB = _positive_int("GROQ_MAX_AUDIO_MB", 25, minimum=1, maximum=100)
GROQ_MAX_AUDIO_BYTES = GROQ_MAX_AUDIO_MB * 1024 * 1024

LOCKER_MEDIA_TICKET_TTL_SECONDS = _positive_int(
    "LOCKER_MEDIA_TICKET_TTL_SECONDS", 300, minimum=30, maximum=3600
)

# Durable PostgreSQL connection (Neon / standard Postgres) for feedback, admin auth,
# admin sessions, and notification read states. Local dev falls back to SQLite only
# when IS_PRODUCTION is False and DATABASE_URL is unset.
DATABASE_URL = (os.getenv("PLATFORM_DATABASE_URL") or os.getenv("DATABASE_URL") or "").strip().strip('"').strip("'")
DB_POOL_MIN = _positive_int("DB_POOL_MIN", 1, minimum=1, maximum=10)
DB_POOL_MAX = _positive_int("DB_POOL_MAX", 5, minimum=1, maximum=20)
if DB_POOL_MAX < DB_POOL_MIN:
    DB_POOL_MAX = DB_POOL_MIN
