import os
import uuid
import importlib
from pathlib import PureWindowsPath
from fastapi import HTTPException, UploadFile


def _resolve_config_values():
    names = ("backend.config", "config")
    for nm in names:
        try:
            cfg = importlib.import_module(nm)
            return getattr(cfg, "UPLOAD_FOLDER"), getattr(cfg, "MAX_UPLOAD_BYTES", 100 * 1024 * 1024)
        except Exception:
            continue
    try:
        from ..config import UPLOAD_FOLDER as _UP, MAX_UPLOAD_BYTES as _MAX

        return _UP, _MAX
    except Exception:
        raise RuntimeError(
            "Could not import UPLOAD_FOLDER from backend.config or config. "
            "Make sure to run the app from the configured root directory."
        )


UPLOAD_FOLDER, MAX_UPLOAD_BYTES = _resolve_config_values()


def save_uploaded_file(uploaded_file: UploadFile, max_bytes: int | None = None):
    """Save an incoming FastAPI UploadFile to the uploads folder and return (file_id, filepath).

    Streams chunks safely, enforces max_bytes, removes partial files on overflow, and closes input.
    """
    limit = MAX_UPLOAD_BYTES if max_bytes is None else max_bytes
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    file_id = str(uuid.uuid4())
    extension = PureWindowsPath(uploaded_file.filename or "").suffix.lower()
    filepath = os.path.join(UPLOAD_FOLDER, file_id + (".mp4" if extension == ".mp4" else ".webm"))
    CHUNK_SIZE = 1024 * 1024
    total_bytes = 0
    try:
        with open(filepath, "wb") as out_f:
            while True:
                chunk = uploaded_file.file.read(CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > limit:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Recording exceeds the maximum upload size of {limit // (1024 * 1024)} MB.",
                    )
                out_f.write(chunk)
    except Exception:
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
        except OSError:
            pass
        raise
    finally:
        try:
            uploaded_file.file.close()
        except Exception:
            pass
    return file_id, filepath
