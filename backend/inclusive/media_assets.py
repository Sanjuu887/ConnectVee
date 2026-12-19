"""Asynchronous browser-compatible previews and duration metadata for reference sign clips."""

from __future__ import annotations

import importlib.util
import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

import cv2
from PIL import Image

logger = logging.getLogger(__name__)
try:
    from config import INCLUSIVE_CACHE_DIR as _INCLUSIVE_CACHE_DIR
    GIF_CACHE_DIR = Path(_INCLUSIVE_CACHE_DIR)
except Exception:
    GIF_CACHE_DIR = Path(__file__).resolve().parent.parent / ".inclusive-cache"
MAX_GIF_FRAMES = 48
PREVIEW_WIDTH = 480
SAMPLE_FPS = 12
DEFAULT_CLIP_DURATION_MS = 1650
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="connectvee-assets")
_prewarm_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="connectvee-prewarm")
_lock = threading.RLock()
_jobs: dict[str, Future] = {}
_errors: dict[str, str] = {}
_durations_ms: dict[str, int] = {}
_codecs: dict[str, str] = {}


def pillow_available() -> bool:
    return importlib.util.find_spec("PIL") is not None


def clip_metadata(source: Path) -> tuple[int, str]:
    """Return cached (duration_ms, fourcc_codec) for a local MP4 clip."""
    key = str(source)
    with _lock:
        cached_dur = _durations_ms.get(key)
        cached_codec = _codecs.get(key)
    if cached_dur is not None and cached_codec is not None:
        return cached_dur, cached_codec

    duration_ms = DEFAULT_CLIP_DURATION_MS
    codec = ""
    if source.is_file():
        capture = cv2.VideoCapture(key)
        try:
            if capture.isOpened():
                frames = capture.get(cv2.CAP_PROP_FRAME_COUNT)
                fps = capture.get(cv2.CAP_PROP_FPS)
                if frames > 0 and fps > 0:
                    duration_ms = max(950, min(3600, round(1000.0 * frames / fps)))
                fourcc = int(capture.get(cv2.CAP_PROP_FOURCC))
                codec = "".join(chr((fourcc >> (8 * i)) & 0xFF) for i in range(4)).strip().lower()
        finally:
            capture.release()
    with _lock:
        _durations_ms[key] = duration_ms
        _codecs[key] = codec
    return duration_ms, codec


def clip_duration_ms(source: Path) -> int:
    """Return cached playback duration in milliseconds for a local MP4 clip."""
    duration_ms, _ = clip_metadata(source)
    return duration_ms


def prewarm_animated_previews(clip_items: list[tuple[str, Path]]) -> None:
    """Queue missing animated previews in the background without blocking live requests."""
    if not pillow_available():
        return
    for stem, source in clip_items:
        clip_duration_ms(source)
        request_animated_preview(stem, source, prewarm=True)


def request_animated_preview(word: str, source: Path, prewarm: bool = False) -> tuple[Path | None, str]:
    """Return a ready GIF path, or queue the conversion without blocking the request."""
    cache_path = GIF_CACHE_DIR / f"{word}.gif"
    if cache_path.is_file():
        return cache_path, "ready"
    if not source.is_file():
        return None, "source-missing"
    if not pillow_available():
        return None, "preview-dependencies-missing"
    with _lock:
        if cache_path.is_file():
            return cache_path, "ready"
        future = _jobs.get(word)
        if future and future.done():
            try:
                future.result()
            except Exception as exc:
                _errors[word] = f"{exc.__class__.__name__}: {exc}"
                logger.exception("Could not prepare sign preview for %s", word)
                return None, "conversion-failed"
            if cache_path.is_file():
                return cache_path, "ready"
        elif future:
            if not prewarm and not future.running() and future.cancel():
                _jobs[word] = _executor.submit(_convert_video, word, source, cache_path)
            return None, "processing"
        _errors.pop(word, None)
        pool = _prewarm_executor if prewarm else _executor
        _jobs[word] = pool.submit(_convert_video, word, source, cache_path)
    return None, "processing"


def _convert_video(word: str, source: Path, destination: Path) -> None:
    GIF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError("The reference video could not be decoded.")
    fps = capture.get(cv2.CAP_PROP_FPS)
    total_frames = capture.get(cv2.CAP_PROP_FRAME_COUNT)
    sample_every = max(1, round(fps / SAMPLE_FPS)) if fps > 0 else 3
    if total_frames > 0 and total_frames / sample_every > MAX_GIF_FRAMES:
        sample_every = max(1, int(total_frames // MAX_GIF_FRAMES) + 1)
    effective_fps = (fps / sample_every) if fps > 0 else SAMPLE_FPS
    frame_duration_ms = max(50, min(200, round(1000.0 / max(1.0, effective_fps))))

    frames: list[Image.Image] = []
    frame_index = 0
    try:
        while len(frames) < MAX_GIF_FRAMES:
            success, frame = capture.read()
            if not success:
                break
            if frame_index % sample_every == 0:
                height, width = frame.shape[:2]
                if width > PREVIEW_WIDTH:
                    resized_height = round(height * PREVIEW_WIDTH / width)
                    frame = cv2.resize(frame, (PREVIEW_WIDTH, resized_height))
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                frames.append(Image.fromarray(rgb, mode="RGB"))
            frame_index += 1
    finally:
        capture.release()
    if not frames:
        raise RuntimeError("The reference video contained no decodable frames.")
    temporary_path = destination.with_suffix(".gif.tmp")
    frames[0].save(
        temporary_path,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=frame_duration_ms,
        loop=0,
        optimize=True,
    )
    temporary_path.replace(destination)
    logger.info("Prepared cached animated sign preview: %s (%d frames)", word, len(frames))
