import os

DB_FILE = "meetings.db"
UPLOAD_FOLDER = "uploads"
WHISPER_MODEL = "large-v2"
# PLACEHOLDER: Load your OpenAI/OpenRouter API Key from environment variables
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
