"""Explicit vocabulary and reference asset discovery for Speech-to-Avatar."""

from __future__ import annotations

import os
from pathlib import Path

TEXT_WORDS = (
    "age", "book", "call", "car", "day", "egypt", "english", "enjoy", "every",
    "excuse", "football", "forget", "fun", "good", "hate", "have", "hello",
    "help", "holiday", "i", "iam", "love", "meet", "month", "morning", "my",
    "name", "nice", "no", "not", "number", "okay", "picture", "play", "read",
    "ride", "run", "sorry", "speak", "sport", "take", "thanks", "time", "today",
    "understand", "what", "when", "where", "year", "yes", "you", "your",
)

_PROJECT_ROOT = Path(__file__).resolve().parent
_DEFAULT_CLIPS = _PROJECT_ROOT / "assets" / "signs"
_CONFIGURED_CLIPS = os.environ.get("CONNECTVEE_SIGN_ASSET_DIR") or os.environ.get("SIGNBRIDGE_SIGN_ASSET_DIR")
SIGN_CLIPS_DIR = Path(_CONFIGURED_CLIPS).expanduser() if _CONFIGURED_CLIPS else _DEFAULT_CLIPS


def local_clip_name(word: str) -> str | None:
    """Return a known reference filename only when that local clip exists."""
    normalized = word.strip().lower()
    if normalized == "ok":
        if (SIGN_CLIPS_DIR / "ok.mp4").is_file():
            return "ok.mp4"
        normalized = "okay"
    if normalized not in TEXT_WORDS:
        return None
    if normalized == "okay" and (SIGN_CLIPS_DIR / "ok.mp4").is_file():
        return "ok.mp4"
    filename = f"{normalized}.mp4"
    if (SIGN_CLIPS_DIR / filename).is_file():
        return filename
    return None


def available_clip_words() -> list[str]:
    return [word for word in TEXT_WORDS if local_clip_name(word)]


def available_clip_items() -> list[tuple[str, Path]]:
    items: list[tuple[str, Path]] = []
    seen: set[str] = set()
    for word in TEXT_WORDS:
        clip_name = local_clip_name(word)
        if not clip_name:
            continue
        stem = clip_name.rsplit(".", 1)[0]
        if stem in seen:
            continue
        seen.add(stem)
        items.append((stem, SIGN_CLIPS_DIR / clip_name))
    return items


def capability_payload(*, slt_available: bool = False) -> dict:
    clip_words = available_clip_words()
    return {
        "room_capacity": 4,
        "mode": "speech-to-avatar",
        "speech_to_sign": {
            "source": "AmalEltelbany/sign_language_translator deploy.py valid_words",
            "words": list(TEXT_WORDS),
            "aliases": {
                "i am": "iam",
                "thank you": "thanks",
                "excuse me": "excuse",
                "ok": "okay",
            },
            "grammar": "sentence-level Time-Topic-Comment / SOV / Wh-final sequencing",
            "unknown_word_behavior": "explicitly marked unknown; no invented gloss or clip",
            "asset_source": (
                "local assets/signs reference clips directory"
                if clip_words
                else "built-in gloss cards; reference clips unavailable"
            ),
            "available_clip_words": clip_words,
            "missing_clip_words": [word for word in TEXT_WORDS if word not in clip_words],
        },
        "sign_language_translator": {
            "installed_and_ready": slt_available,
            "source": "built-in sentence grammar sequencer"
            + (" + sign-language-translator" if slt_available else ""),
            "note": (
                "Sentence-level sign sequencing with local asset caching; "
                "no remote assets are downloaded during meeting requests."
            ),
        },
    }
