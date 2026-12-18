"""HTTP assets and validation for the meeting's Inclusive Mode."""

from functools import lru_cache
import json
from pathlib import Path
import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from inclusive.capabilities import SIGN_CLIPS_DIR, available_clip_words, local_clip_name
from inclusive.media_assets import request_animated_preview
from inclusive.speech_to_sign import SpeechToSignService

router = APIRouter(prefix="/inclusive")
ASSETS = Path(__file__).resolve().parents[1] / "inclusive" / "sign-to-text"
SIGN_LABELS = frozenset(json.loads((ASSETS / "sign-model/model.json").read_text(encoding="utf-8"))["labels"])


@lru_cache(maxsize=1)
def translator():
    return SpeechToSignService()


class TranslationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@router.get("/capabilities")
def capabilities():
    return {"speech_signs": available_clip_words(), "recognition_labels": sorted(SIGN_LABELS)}


@router.post("/translate")
def translate(request: TranslationRequest):
    text = request.text.strip()
    if not text:
        raise HTTPException(422, "Enter speech text to translate.")
    result = translator().translate(text)
    for token in result["tokens"]:
        for key in ("media_url", "preview_url"):
            if token.get(key):
                token[key] = token[key].replace("/api/sign-assets/", "/inclusive/clips/")
    return result


@router.get("/clips/{filename}")
def clip(filename: str):
    if not re.fullmatch(r"[a-z0-9-]+\.(mp4|gif)", filename):
        raise HTTPException(404)
    word, extension = filename.rsplit(".", 1)
    clip_name = local_clip_name(word)
    if not clip_name:
        raise HTTPException(404)
    source = SIGN_CLIPS_DIR / clip_name
    if extension == "mp4":
        return FileResponse(source, media_type="video/mp4")
    preview, status = request_animated_preview(source.stem, source)
    if preview:
        return FileResponse(preview, media_type="image/gif")
    if status == "processing":
        return JSONResponse({"status": status, "retry_after_ms": 500}, status_code=202)
    raise HTTPException(503, "Avatar preview could not be prepared.")
