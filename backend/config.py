"""Environment and storage paths for the meeting backend."""

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

DB_FILE = str(BACKEND_DIR / "meetings.db")
UPLOAD_FOLDER = str(BACKEND_DIR / "uploads")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "whisper-large-v3-turbo")
GROQ_API_KEY = (os.getenv("GROQ_API_KEY") or "").strip().strip('"').strip("'")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
