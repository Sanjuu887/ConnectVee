import os
import uuid
import importlib
from fastapi import UploadFile


# Resolve UPLOAD_FOLDER whether this module is imported as part of the package
# (`backend.config`) or when running from the `backend/` directory where
# the module is available as `config` at top-level. Try several import
# strategies to be resilient to different working directories / uvicorn invocation.
def _resolve_upload_folder():
    names = ("backend.config", "config")
    for nm in names:
        try:
            cfg = importlib.import_module(nm)
            return getattr(cfg, "UPLOAD_FOLDER")
        except Exception:
            continue
    # As a last resort, try a relative import (works when package is used).
    try:
        # This will work when imported as a package (e.g. `import backend.services.utils`).
        from ..config import UPLOAD_FOLDER as _UP

        return _UP
    except Exception:
        raise RuntimeError(
            "Could not import UPLOAD_FOLDER from backend.config or config. "
            "Make sure to run the app from the project root (`uvicorn backend.main:app`) "
            "or install the package path correctly."
        )


UPLOAD_FOLDER = _resolve_upload_folder()


def save_uploaded_file(uploaded_file: UploadFile):
    """Save an incoming FastAPI UploadFile to the uploads folder and return (file_id, filepath).

    This reads the streaming interface safely and closes the file.
    """
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    file_id = str(uuid.uuid4())
    filepath = os.path.join(UPLOAD_FOLDER, f"{file_id}_{uploaded_file.filename}")
    # UploadedFile exposes .file (a SpooledTemporaryFile) which we should read in chunks
    CHUNK_SIZE = 1024 * 1024
    with open(filepath, "wb") as out_f:
        while True:
            chunk = uploaded_file.file.read(CHUNK_SIZE)
            if not chunk:
                break
            out_f.write(chunk)
    try:
        uploaded_file.file.close()
    except Exception:
        pass
    return file_id, filepath
