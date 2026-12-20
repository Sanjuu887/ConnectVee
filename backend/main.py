from contextlib import asynccontextmanager
from fastapi import Depends, HTTPException, Request, Form
from fastapi.responses import FileResponse, JSONResponse

from fastapi import FastAPI, UploadFile, File, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from models.db import (
    conn,
    cur,
    hash_locker_password,
    validate_locker_password,
    verify_locker_password_hash,
)
from urllib.parse import quote
from pydantic import BaseModel, ConfigDict, Field
from services.locker_auth import bearer_token, firebase_app, issue_media_ticket, locker_uid, media_uid, verify_token
from services.recording_storage import recording_storage


def _has_locker_pw(uid: str) -> bool:
    return platform_store.has_locker_password(uid)


def _set_locker_pw(uid: str, password: str) -> None:
    platform_store.set_locker_password_hash(uid, hash_locker_password(password))


def _verify_locker_pw(uid: str, password: str) -> bool:
    stored = platform_store.get_locker_password_hash(uid)
    return bool(stored and verify_locker_password_hash(password, stored))


def unlocked_locker_uid(uid: str = Depends(locker_uid)) -> str:
    if platform_store.is_locker_locked(uid):
        raise HTTPException(
            423,
            "Smart Meeting Locker is locked. Unlock with your ConnectVee identity to access private content.",
        )
    return uid


def unlocked_media_uid(uid: str = Depends(media_uid)) -> str:
    if platform_store.is_locker_locked(uid):
        raise HTTPException(
            423,
            "Smart Meeting Locker is locked. Unlock with your ConnectVee identity to play recordings.",
        )
    return uid
from services.utils import save_uploaded_file

import sys
import os
import json
import threading
import sqlite3
import re
from pathlib import Path

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from config import (
    DB_FILE,
    GROQ_API_KEY,
    GROQ_MAX_AUDIO_BYTES,
    GROQ_MODEL,
    IS_PRODUCTION,
    LOCKER_MEDIA_TICKET_TTL_SECONDS,
    UPLOAD_FOLDER,
)
from models.platform_store import PlatformDatabaseUnavailableError, platform_store
from routes.admin import bootstrap_admin_from_env, router as admin_router
from routes.analytics import admin_analytics_router, public_router as analytics_public_router
from routes.feedback import router as feedback_router
from routes.inclusive import ASSETS as INCLUSIVE_TRACKER, router as inclusive_router
from routes.notifications import router as notifications_router
from routes.rooms import active_rooms, router as rooms_router
from routes.scheduled import router as scheduled_router
from services.analytics import (
    hash_identifier,
    safe_record_error,
    safe_record_event,
    sanitize_path,
    validate_analytics_config,
)
from services.recording_consent import invalidate_recording, publish_recording_state, require_recording_grant

# ── Groq API (same key as ai-backend) ──
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"


def _call_groq(messages: list, max_tokens: int = 1024, temperature: float = 0.5) -> str:
    """Call Groq chat completion API and return the text response."""
    import urllib.request

    if not GROQ_API_KEY:
        raise RuntimeError("Set GROQ_API_KEY for meeting AI requests")

    payload = json.dumps({
        "model": GROQ_MODEL,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
    })
    req = urllib.request.Request(
        GROQ_API_URL,
        data=payload.encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ConnectVee App",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    return body["choices"][0]["message"]["content"].strip()


def _generate_summary_background(meeting_id: int, client_transcript: str, video_filename: str):
    """Run in a background thread: generated AI transcript if needed, then AI summary."""
    import httpx
    
    transcript = client_transcript
    try:
        if not GROQ_API_KEY:
            raise RuntimeError("Set GROQ_API_KEY for meeting transcription and summaries")

        # 1. Fallback to AI Transcription if live browser transcript is missing
        if not transcript or not transcript.strip():
            print(f"[Summarize] No live transcript. Transcribing video {video_filename} via Groq...")
            local_info = recording_storage.read_local_path_for_transcription(video_filename)
            if not local_info:
                print(f"[Summarize] Video file not found: {video_filename}")
                return
            video_path_obj, cleanup_tmp = local_info
            video_path = str(video_path_obj)
            file_size = os.path.getsize(video_path)
            if file_size > GROQ_MAX_AUDIO_BYTES:
                print(
                    f"[Summarize] Recording {video_filename} ({file_size} bytes) exceeds "
                    f"GROQ_MAX_AUDIO_BYTES ({GROQ_MAX_AUDIO_BYTES} bytes); skipping Whisper fallback."
                )
                if cleanup_tmp:
                    video_path_obj.unlink(missing_ok=True)
                return

            ext = Path(video_filename).suffix.lower()
            mime = "video/mp4" if ext == ".mp4" else "audio/wav" if ext == ".wav" else "audio/webm"
            try:
                with open(video_path, "rb") as f:
                    files = {"file": (video_filename, f, mime)}
                    data = {
                        "model": "whisper-large-v3-turbo",
                        "response_format": "verbose_json"
                    }
                    headers = {"Authorization": f"Bearer {GROQ_API_KEY}"}

                    resp = httpx.post(
                        "https://api.groq.com/openai/v1/audio/transcriptions",
                        headers=headers,
                        files=files,
                        data=data,
                        timeout=180.0
                    )
            finally:
                if cleanup_tmp:
                    video_path_obj.unlink(missing_ok=True)

            if resp.status_code == 200:
                resp_json = resp.json()
                segments = resp_json.get("segments", [])
                lines = []
                for s in segments:
                    start = s.get("start", 0)
                    h = int(start // 3600)
                    m = int((start % 3600) // 60)
                    sec = int(start % 60)
                    text = s.get("text", "").strip()
                    lines.append(f"[{h:02d}:{m:02d}:{sec:02d}] Speaker: {text}")

                transcript = "\n".join(lines) if lines else resp_json.get("text", "")

                if transcript.strip():
                    platform_store.add_transcript(meeting_id, transcript)
                    print(f"[Summarize] Transcribed via Groq Whisper ({len(transcript)} chars)")
                else:
                    print("[Summarize] Whisper returned empty transcript.")
                    return
            else:
                print(f"[Summarize] Groq Whisper API failed: {resp.status_code}")
                return

        if not transcript or not transcript.strip():
            return

        # 2. Generate AI Summary using LLM
        print(f"[Summarize] Generating summary for meeting {meeting_id}...")
        messages = [
            {
                "role": "system",
                "content": (
                    "You are an expert meeting assistant. Analyze the following meeting "
                    "transcript and provide a clear, structured summary in clean Markdown.\n\n"
                    "Include these sections:\n"
                    "## Summary\nA concise 2-3 sentence overview.\n\n"
                    "## Key Points\n- Important points discussed\n\n"
                    "## Decisions Made\n- Any decisions agreed upon\n\n"
                    "## Action Items\n- Follow-up tasks identified\n\n"
                    "## Next Steps\nBrief note on what happens next.\n\n"
                    "If a section has no content, write \"None identified\".\n"
                    "Be professional and concise. Remove filler/small talk."
                ),
            },
            {"role": "user", "content": f"Here is the transcript:\n---\n{transcript[:5000]}\n---"},
        ]
        summary = _call_groq(messages)
        # Clean any residual HTML-like tags
        summary = re.sub(r"<[^>]+>", "", summary).strip()

        # Save via platform_store (PostgreSQL pool-safe / SQLite thread-safe)
        platform_store.add_summary(meeting_id, summary)
        print(f"[Summarize] Summary saved for meeting {meeting_id} ({len(summary)} chars)")
    except Exception as e:
        print(f"[Summarize] Error for meeting {meeting_id}: {e}")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    platform_store.init()
    validate_analytics_config()
    bootstrap_admin_from_env()
    try:
        yield
    finally:
        platform_store.close()


app = FastAPI(lifespan=lifespan)

from fastapi.staticfiles import StaticFiles

_DEFAULT_DEV_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def _resolve_cors_settings():
    raw = os.environ.get("CORS_ORIGINS", "").strip()
    regex = os.environ.get("CORS_ORIGIN_REGEX", "").strip() or None
    if not raw:
        if IS_PRODUCTION:
            print(
                "[main.py] WARNING: CORS_ORIGINS is not set in production. "
                "Set explicit comma-separated Portal and Meeting URLs."
            )
            return [], regex, False
        return _DEFAULT_DEV_ORIGINS, regex, True

    parsed = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    if "*" in parsed:
        if IS_PRODUCTION:
            print(
                "[main.py] ERROR: Wildcard CORS_ORIGINS='*' is disallowed in production with credentials. "
                "Set explicit Portal and Meeting origins."
            )
            explicit = [o for o in parsed if o != "*"]
            return explicit, regex, bool(explicit)
        # Never combine wildcard '*' with allow_credentials=True.
        return ["*"], None, False

    return parsed, regex, bool(parsed)


ALLOWED_ORIGINS, ALLOWED_ORIGIN_REGEX, ALLOW_CREDENTIALS = _resolve_cors_settings()

print(
    f"[main.py] CORS allowed_origins={ALLOWED_ORIGINS} "
    f"allow_origin_regex={ALLOWED_ORIGIN_REGEX!r} allow_credentials={ALLOW_CREDENTIALS}"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_credentials=ALLOW_CREDENTIALS,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Accept-Ranges", "Content-Range", "Content-Length", "Content-Type", "X-Request-ID"],
)

import secrets as _secrets


def _observe_http_analytics(method: str, path: str, status_code: int, corr_id: str) -> None:
    if method == "OPTIONS" or path == "/health" or path.startswith("/analytics") or path.startswith("/admin/analytics"):
        return
    clean_path = sanitize_path(path)
    # Server-authoritative platform activity counters (never trust clients for these).
    if method == "POST" and clean_path == "/create-room" and status_code == 200:
        safe_record_event(event_type="meeting_created", app="backend", page_path=clean_path, feature="meetings")
    elif method == "POST" and clean_path == "/room/:roomId/signaling-ticket" and status_code == 200:
        safe_record_event(event_type="meeting_join_success", app="backend", page_path=clean_path, feature="meetings")
    elif method == "POST" and clean_path == "/room/:roomId/request-join" and status_code >= 400:
        safe_record_event(
            event_type="meeting_join_failed",
            app="backend",
            page_path=clean_path,
            feature="meetings",
            outcome="failure",
            error_code=f"http_{status_code}",
        )
    elif method == "POST" and clean_path == "/room/:roomId/collaboration-ticket" and status_code == 200:
        safe_record_event(event_type="collaboration_used", app="backend", page_path=clean_path, feature="collaboration")
    elif method == "POST" and clean_path == "/save-meeting" and status_code == 200:
        safe_record_event(event_type="recording_created", app="backend", page_path=clean_path, feature="recording")
    elif method == "GET" and clean_path == "/video/:file" and status_code in (200, 206):
        safe_record_event(event_type="recording_playback", app="backend", page_path=clean_path, feature="recording")
    elif method == "POST" and clean_path in ("/translate", "/summarize/:id") and status_code == 200:
        safe_record_event(event_type="assistant_used", app="backend", page_path=clean_path, feature="ai_assistant")

    if status_code >= 400 and not clean_path.startswith("/inclusive/tracker"):
        if status_code == 503 and "database" in clean_path:
            category = "db_failure"
        elif clean_path in ("/save-meeting", "/video/:file") and status_code >= 500:
            category = "recording_failure"
        elif status_code in (401, 403):
            category = "auth_failure"
        elif status_code >= 500:
            category = "http_5xx"
        else:
            category = "http_4xx"
        feature = (
            "recording" if clean_path in ("/save-meeting", "/video/:file", "/meetings")
            else "collaboration" if "collaboration" in clean_path
            else "ai_assistant" if clean_path in ("/translate", "/summarize/:id")
            else "meetings" if clean_path.startswith("/room") or clean_path == "/create-room"
            else "auth" if status_code in (401, 403)
            else "api"
        )
        safe_record_error(
            category=category,
            message=f"{method} {clean_path} returned HTTP {status_code}",
            app="backend",
            endpoint=clean_path,
            http_status=status_code,
            feature=feature,
            correlation_id=corr_id,
        )


from starlette.background import BackgroundTask, BackgroundTasks


def _schedule_background(response: Response, func, *args) -> None:
    def _safe_runner():
        try:
            func(*args)
        except Exception as exc:
            print(f"[monitoring] Background analytics task failed: {type(exc).__name__}", file=sys.stderr)

    new_task = BackgroundTask(_safe_runner)
    existing = response.background
    if existing is None:
        response.background = new_task
    elif isinstance(existing, BackgroundTasks):
        existing.tasks.append(new_task)
    else:
        combined = BackgroundTasks()
        combined.tasks.append(existing)
        combined.tasks.append(new_task)
        response.background = combined


@app.middleware("http")
async def request_monitoring_middleware(request: Request, call_next):
    corr_id = (request.headers.get("x-request-id") or "").strip()[:64] or f"req-{_secrets.token_hex(6)}"
    request.state.correlation_id = corr_id
    path = request.url.path
    try:
        response = await call_next(request)
    except PlatformDatabaseUnavailableError:
        resp = JSONResponse(
            status_code=503,
            content={"detail": "Service temporarily unavailable. Please retry.", "request_id": corr_id},
            headers={"X-Request-ID": corr_id},
        )
        _schedule_background(
            resp,
            lambda: safe_record_error(
                category="db_failure",
                message=f"Database unavailable during {request.method} {sanitize_path(path)}",
                app="backend",
                endpoint=path,
                http_status=503,
                feature="database",
                correlation_id=corr_id,
            ),
        )
        return resp
    except Exception as exc:
        resp = JSONResponse(
            status_code=500,
            content={"detail": "An unexpected server error occurred.", "request_id": corr_id},
            headers={"X-Request-ID": corr_id},
        )
        _schedule_background(
            resp,
            lambda: safe_record_error(
                category="api_exception",
                message=f"Unhandled {type(exc).__name__} on {request.method} {sanitize_path(path)}",
                app="backend",
                endpoint=path,
                http_status=500,
                feature="api",
                correlation_id=corr_id,
            ),
        )
        return resp
    response.headers["X-Request-ID"] = corr_id
    if request.method != "OPTIONS" and path != "/health" and not path.startswith("/analytics") and not path.startswith("/admin/analytics"):
        _schedule_background(response, _observe_http_analytics, request.method, path, response.status_code, corr_id)
    return response


app.include_router(rooms_router)
app.include_router(inclusive_router)
app.include_router(feedback_router)
app.include_router(admin_router)
app.include_router(analytics_public_router)
app.include_router(admin_analytics_router)
app.include_router(notifications_router)
app.include_router(scheduled_router)
app.mount("/inclusive/tracker", StaticFiles(directory=INCLUSIVE_TRACKER), name="inclusive-tracker")


# ========================
# Save / List / Delete Meetings (Smart Locker)
# ========================

def require_owner(meeting_id, uid):
    if not platform_store.is_meeting_owner(meeting_id, uid):
        raise HTTPException(404, "Meeting not found")


class MeetingShare(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    recipient_uid: str = Field(min_length=1, max_length=128)


@app.get("/meeting/{meeting_id}/shares")
async def list_shares(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    require_owner(meeting_id, uid)
    return {"recipients": platform_store.list_shares(meeting_id)}


@app.post("/meeting/{meeting_id}/shares")
async def share_meeting(meeting_id: int, share: MeetingShare, uid: str = Depends(unlocked_locker_uid)):
    require_owner(meeting_id, uid)
    try:
        from firebase_admin import auth
    except ImportError:
        raise HTTPException(503, "Recipient lookup requires firebase-admin and service credentials") from None

    try:
        recipient = await run_in_threadpool(auth.get_user, share.recipient_uid, app=firebase_app())
    except auth.UserNotFoundError:
        raise HTTPException(404, "Recipient account not found") from None
    except Exception:
        raise HTTPException(503, "Recipient lookup unavailable") from None
    if recipient.disabled or recipient.uid == uid:
        raise HTTPException(422, "Recipient must be another active account")
    require_owner(meeting_id, uid)
    platform_store.add_share(meeting_id, recipient.uid)
    return {"recipient_uid": recipient.uid, "permission": "view"}


@app.delete("/meeting/{meeting_id}/shares")
async def revoke_share(meeting_id: int, share: MeetingShare, uid: str = Depends(unlocked_locker_uid)):
    require_owner(meeting_id, uid)
    platform_store.revoke_share(meeting_id, share.recipient_uid)
    return {"status": "revoked"}


def _cookie_options():
    secure = IS_PRODUCTION or os.getenv("LOCKER_SECURE_COOKIE", "1") == "1"
    samesite = "none" if IS_PRODUCTION else "lax"
    return {"httponly": True, "secure": secure, "samesite": samesite}


def _authorized_video_record(uid: str, *, meeting_id: int | None = None, filename: str | None = None):
    return platform_store.get_authorized_video_record(uid, meeting_id=meeting_id, filename=filename)


@app.post("/locker/media-session")
async def media_session(request: Request, uid: str = Depends(unlocked_locker_uid)):
    """Issue a short-lived signed playback ticket bound to the user and recording."""
    body = await _optional_json_body(request)
    raw_meeting_id = body.get("meeting_id")
    if raw_meeting_id is None:
        raw_meeting_id = request.query_params.get("meeting_id")
    raw_filename = body.get("filename") or request.query_params.get("filename")

    meeting_id = None
    if raw_meeting_id is not None and str(raw_meeting_id).strip() != "":
        try:
            meeting_id = int(raw_meeting_id)
        except (TypeError, ValueError):
            raise HTTPException(422, "Invalid meeting_id") from None

    filename = str(raw_filename).strip() if isinstance(raw_filename, str) and raw_filename.strip() else None
    if meeting_id is None and not filename:
        raise HTTPException(422, "Provide meeting_id or filename to authorize playback")

    row = _authorized_video_record(uid, meeting_id=meeting_id, filename=filename)
    if not row or not row[1]:
        raise HTTPException(404, "Recording not found")

    resolved_meeting_id, video_filename = row[0], os.path.basename(str(row[1]).replace("\\", "/"))
    if not await run_in_threadpool(recording_storage.exists, video_filename):
        raise HTTPException(404, "Recording not found")

    ticket_data = issue_media_ticket(
        uid=uid,
        filename=video_filename,
        meeting_id=resolved_meeting_id,
        ttl_seconds=LOCKER_MEDIA_TICKET_TTL_SECONDS,
    )
    video_url = f"/video/{quote(video_filename)}?ticket={quote(ticket_data['ticket'], safe='')}"
    return JSONResponse(
        {**ticket_data, "meeting_id": resolved_meeting_id, "video_url": video_url},
        headers={"Cache-Control": "private, no-store"},
    )


@app.delete("/locker/media-session")
async def clear_media_session(request: Request):
    token = bearer_token(request)
    if token:
        try:
            claims = await run_in_threadpool(verify_token, token)
            if claims.get("uid"):
                platform_store.set_locker_locked(claims["uid"], True)
        except HTTPException:
            pass
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    cookie_opts = _cookie_options()
    response.delete_cookie("connectvee_locker_media", path="/api/video/", **cookie_opts)
    response.delete_cookie("connectvee_locker_media", path="/video/", **cookie_opts)
    return response


async def _optional_json_body(request: Request) -> dict:
    raw = await request.body()
    if not raw or not raw.strip():
        return {}
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except Exception:
        raise HTTPException(400, "Invalid JSON request body") from None
    if not isinstance(parsed, dict):
        raise HTTPException(400, "Request body must be a JSON object")
    return parsed


class LockerPasswordUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str | None = None
    new_password: str = Field(min_length=1, max_length=128)


class LockerPasswordReset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_password: str = Field(min_length=1, max_length=128)


@app.get("/locker/status")
async def get_locker_status(uid: str = Depends(locker_uid)):
    return JSONResponse(
        {
            "locked": platform_store.is_locker_locked(uid),
            "has_password": _has_locker_pw(uid),
            "account_uid": uid,
        },
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/locker/lock")
async def lock_locker(request: Request, uid: str = Depends(locker_uid)):
    body = await _optional_json_body(request)
    password = body.get("password")
    has_pw = _has_locker_pw(uid)

    if password is not None:
        if not isinstance(password, str):
            raise HTTPException(422, "Password must be a string.")
        if has_pw:
            raise HTTPException(
                409,
                "A Smart Locker password is already set. Use Settings to change your password.",
            )
        err = validate_locker_password(password)
        if err:
            raise HTTPException(422, err)
        _set_locker_pw(uid, password)
        has_pw = True

    platform_store.set_locker_locked(uid, True)
    response = JSONResponse(
        {"locked": True, "has_password": has_pw, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )
    cookie_opts = _cookie_options()
    response.delete_cookie("connectvee_locker_media", path="/api/video/", **cookie_opts)
    response.delete_cookie("connectvee_locker_media", path="/video/", **cookie_opts)
    return response


@app.post("/locker/unlock")
async def unlock_locker(request: Request, uid: str = Depends(locker_uid)):
    body = await _optional_json_body(request)
    password = body.get("password")
    has_pw = _has_locker_pw(uid)

    if has_pw:
        if not isinstance(password, str) or not password:
            raise HTTPException(400, "Enter your Smart Locker password to unlock.")
        if not _verify_locker_pw(uid, password):
            raise HTTPException(403, "Incorrect Smart Locker password. Please try again.")

    platform_store.set_locker_locked(uid, False)
    return JSONResponse(
        {"locked": False, "has_password": has_pw, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/locker/password")
async def update_locker_password(payload: LockerPasswordUpdate, uid: str = Depends(locker_uid)):
    has_pw = _has_locker_pw(uid)
    err = validate_locker_password(payload.new_password)
    if err:
        raise HTTPException(422, err)

    if has_pw:
        if not payload.current_password:
            raise HTTPException(400, "Enter your current Smart Locker password.")
        if not _verify_locker_pw(uid, payload.current_password):
            raise HTTPException(403, "Current Smart Locker password is incorrect.")
        if payload.new_password == payload.current_password:
            raise HTTPException(422, "New password must be different from your current password.")

    _set_locker_pw(uid, payload.new_password)
    return JSONResponse(
        {
            "has_password": True,
            "locked": platform_store.is_locker_locked(uid),
            "message": "Smart Locker password updated." if has_pw else "Smart Locker password set.",
        },
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/locker/password/reset")
async def reset_locker_password(payload: LockerPasswordReset, request: Request):
    """Reset the Smart Locker password after fresh main-account Firebase re-authentication.

    Only replaces the scrypt hash in locker_states; existing recordings, transcripts,
    summaries, and share grants are never deleted or altered.
    """
    import time

    token = bearer_token(request)
    claims = await run_in_threadpool(verify_token, token)
    uid = claims.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(401, "Invalid Firebase token identity")

    auth_time = claims.get("auth_time")
    if not isinstance(auth_time, (int, float)) or (time.time() - auth_time) > 300:
        raise HTTPException(
            403,
            "Verify your main ConnectVee account password again before resetting your Smart Locker password.",
        )

    err = validate_locker_password(payload.new_password)
    if err:
        raise HTTPException(422, err)

    _set_locker_pw(uid, payload.new_password)
    return JSONResponse(
        {
            "has_password": True,
            "locked": platform_store.is_locker_locked(uid),
            "message": "Smart Locker password reset. Your existing recordings and transcripts are preserved.",
        },
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/save-meeting")
async def save_meeting(
    file: UploadFile = File(...),
    meeting_name: str = Form("Untitled Meeting"),
    client_transcript: str = Form(None),
    room_id: str = Form(""),
    recording_grant: str = Form(""),
    uid: str = Depends(unlocked_locker_uid),
):
    """Save a recorded meeting video + optional transcript to the locker."""
    room = active_rooms.get(room_id)
    if not room or room.get("host_uid") != uid:
        raise HTTPException(403, "Only the authenticated meeting host may save")
    require_recording_grant(room, recording_grant, ready_to_save=True)
    video_filename, filepath = await run_in_threadpool(recording_storage.save_upload, file)
    is_remote_object = recording_storage.backend == "s3"
    try:
        if active_rooms.get(room_id) is not room or room.get("host_uid") != uid:
            raise HTTPException(403, "Meeting ownership changed")
        require_recording_grant(room, recording_grant, ready_to_save=True)
    except HTTPException:
        Path(filepath).unlink(missing_ok=True)
        if is_remote_object:
            try:
                await run_in_threadpool(recording_storage.delete, video_filename)
            except Exception:
                pass
        raise
    try:
        meeting_id = await run_in_threadpool(
            platform_store.create_meeting,
            meeting_name=meeting_name,
            video_url=video_filename,
            owner_uid=uid,
            client_transcript=client_transcript,
        )
        if room_id:
            await run_in_threadpool(
                platform_store.link_saved_meeting_history,
                room_id,
                uid,
                meeting_id,
                False,
                meeting_name,
            )
    except Exception as e:
        print(f"[save-meeting] Error: {type(e).__name__}")
        Path(filepath).unlink(missing_ok=True)
        if is_remote_object:
            try:
                await run_in_threadpool(recording_storage.delete, video_filename)
            except Exception:
                pass
        return JSONResponse(status_code=500, content={"detail": "Could not save the recording."})
    finally:
        if is_remote_object:
            Path(filepath).unlink(missing_ok=True)

    invalidate_recording(room)
    try:
        threading.Thread(
            target=_generate_summary_background,
            args=(meeting_id, client_transcript, video_filename),
            daemon=True,
        ).start()
    except RuntimeError as error:
        print(f"[save-meeting] Could not start summary worker: {error}")
    await publish_recording_state(room)
    return {"status": "ok", "meeting_id": meeting_id, "video_url": video_filename}


@app.get("/meetings")
async def list_meetings(uid: str = Depends(unlocked_locker_uid)):
    """Return all saved meetings for the Meeting Locker page."""
    try:
        meetings = await run_in_threadpool(platform_store.list_meetings_for_user, uid)
    except PlatformDatabaseUnavailableError:
        return JSONResponse(status_code=503, content={"detail": "Database temporarily unavailable."})
    return JSONResponse(
        {"meetings": meetings, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.get("/meeting-history")
async def list_meeting_history(uid: str = Depends(unlocked_locker_uid)):
    """Return real attended meeting history for the authenticated user (distinct from saved recordings)."""
    try:
        history = await run_in_threadpool(platform_store.list_meeting_history, uid, 50)
    except PlatformDatabaseUnavailableError:
        return JSONResponse(status_code=503, content={"detail": "Database temporarily unavailable."})
    return JSONResponse(
        {"history": history, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.delete("/delete-meeting/{meeting_id}")
async def delete_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Delete a meeting and its associated files from the locker."""
    found, video_filename = await run_in_threadpool(platform_store.get_meeting_video_for_owner, meeting_id, uid)
    if not found:
        return Response(status_code=404, content="Meeting not found")

    if video_filename:
        try:
            await run_in_threadpool(recording_storage.delete, video_filename)
        except FileNotFoundError:
            pass
        except PermissionError:
            return JSONResponse(
                status_code=409,
                content={"detail": "The recording is in use. Try deleting it again shortly."},
            )
        except Exception as error:
            print(f"[delete-meeting] Could not remove file: {type(error).__name__}")
            return JSONResponse(status_code=500, content={"detail": "Could not remove the recording."})

    await run_in_threadpool(platform_store.delete_meeting_record, meeting_id, uid)
    return {"status": "deleted", "meeting_id": meeting_id}


@app.get("/meeting/{meeting_id}")
async def get_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Return full details of a single meeting (video, transcript, summary)."""
    result = await run_in_threadpool(platform_store.get_meeting_for_user, meeting_id, uid)
    if not result:
        return Response(status_code=404, content="Meeting not found")
    return JSONResponse(result, headers={"Cache-Control": "private, no-store"})


@app.post("/summarize/{meeting_id}")
async def summarize_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Manually (re)generate AI summary for a meeting."""
    require_owner(meeting_id, uid)
    transcript = await run_in_threadpool(platform_store.get_latest_transcript, meeting_id)
    if not transcript or not transcript.strip():
        return JSONResponse(status_code=400, content={"error": "Summary cannot be generated because no usable transcript is available."})

    try:
        messages = [
            {
                "role": "system",
                "content": (
                    "You are an expert meeting assistant. Analyze the following meeting "
                    "transcript and provide a clear, structured summary in clean Markdown.\n\n"
                    "Include these sections:\n"
                    "## Summary\nA concise 2-3 sentence overview.\n\n"
                    "## Key Points\n- Important points discussed\n\n"
                    "## Decisions Made\n- Any decisions agreed upon\n\n"
                    "## Action Items\n- Follow-up tasks identified\n\n"
                    "## Next Steps\nBrief note on what happens next.\n\n"
                    "If a section has no content, write \"None identified\".\n"
                    "Be professional and concise. Remove filler/small talk."
                ),
            },
            {"role": "user", "content": f"Here is the transcript:\n---\n{transcript[:5000]}\n---"},
        ]
        summary = await run_in_threadpool(_call_groq, messages)
        if not await run_in_threadpool(platform_store.meeting_exists, meeting_id):
            return JSONResponse(status_code=404, content={"error": "Meeting not found"})
        summary = re.sub(r"<[^>]+>", "", summary).strip()
        await run_in_threadpool(platform_store.upsert_summary, meeting_id, summary)
        return {"status": "ok", "summary": summary}
    except Exception as e:
        print(f"[summarize] Error: {type(e).__name__}")
        return JSONResponse(status_code=500, content={"error": "Failed to generate meeting summary."})


@app.post("/translate")
async def translate_text(request: Request, uid: str = Depends(locker_uid)):
    """Translate text to a target language using Groq LLM."""
    try:
        body = await request.json()
    except ValueError:
        return JSONResponse(status_code=400, content={"error": "Invalid translation request"})
    if not isinstance(body, dict):
        return JSONResponse(status_code=400, content={"error": "Invalid translation request"})
    text = body.get("text", "")
    target_language = body.get("target_language", "en")
    source_language = body.get("source_language", "en")

    if not isinstance(text, str) or not text.strip():
        return JSONResponse(status_code=400, content={"error": "No text provided"})
    if len(text) > 20000:
        return JSONResponse(status_code=413, content={"error": "Text is too long to translate"})
    if not isinstance(target_language, str) or not isinstance(source_language, str):
        return JSONResponse(status_code=400, content={"error": "Invalid language"})
    if target_language == source_language:
        return {"translated_text": text}

    # Map language codes to full names for better LLM output
    LANG_NAMES = {
        "en": "English", "ta": "Tamil", "te": "Telugu", "hi": "Hindi",
        "ja": "Japanese", "ko": "Korean", "zh": "Chinese", "es": "Spanish",
        "fr": "French", "de": "German", "ar": "Arabic", "pt": "Portuguese",
        "ru": "Russian",
    }
    if target_language not in LANG_NAMES or source_language not in LANG_NAMES:
        return JSONResponse(status_code=400, content={"error": "Unsupported language"})
    if not GROQ_API_KEY:
        return JSONResponse(status_code=503, content={"error": "Translation service is not configured"})
    target_name = LANG_NAMES[target_language]

    try:
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are a professional translator. Translate the following text to {target_name}. "
                    "Output ONLY the translated text, nothing else. Preserve all formatting including "
                    "markdown headers (##), bullet points (-), and line breaks."
                ),
            },
            {"role": "user", "content": text},
        ]
        translated = await run_in_threadpool(_call_groq, messages, max_tokens=2048, temperature=0.3)
        return {"translated_text": translated}
    except Exception as e:
        print(f"[translate] Provider failure: {type(e).__name__}")
        return JSONResponse(status_code=502, content={"error": "Translation provider unavailable"})


# ========================
# Health Check
# ========================

@app.get("/health")
async def health_check():
    try:
        platform_ok = await run_in_threadpool(platform_store.ping)
    except Exception:
        platform_ok = False
    rec_info = recording_storage.storage_info()
    if not platform_ok:
        return JSONResponse(
            status_code=503,
            content={
                "status": "unhealthy",
                "platform_db": platform_store.engine,
                "recordings_storage": rec_info["backend"],
            },
        )
    return {
        "status": "healthy",
        "platform_db": platform_store.engine,
        "recordings_storage": rec_info["backend"],
        "recordings_persistent": rec_info["persistent"],
        "active_rooms_mode": "in-memory-single-worker",
        "active_rooms": len(active_rooms),
    }


# ========================
# Video Streaming
# ========================

uploads_dir = UPLOAD_FOLDER
os.makedirs(uploads_dir, exist_ok=True)


def recording_path(filename):
    if not filename or filename in (".", "..") or "/" in filename or "\\" in filename or ":" in filename:
        return None
    root = Path(uploads_dir).resolve()
    path = root / filename
    return path if path.resolve().parent == root and not path.is_symlink() else None


@app.api_route("/video/{filename}", methods=["GET", "HEAD"])
async def stream_video(filename: str, request: Request, uid: str = Depends(unlocked_media_uid)):
    if not await run_in_threadpool(platform_store.is_video_authorized, filename, uid):
        return Response(status_code=404)
    return await run_in_threadpool(
        recording_storage.stream_response,
        filename,
        method=request.method,
        range_header=request.headers.get("range", ""),
    )




if __name__ == "__main__":

    import uvicorn

    host = os.environ.get("BACKEND_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT") or os.environ.get("BACKEND_PORT", 8000))

    print(f"[main.py] running on {host}:{port}")

    default_reload = "0" if IS_PRODUCTION else "1"
    reload_enabled = os.environ.get("BACKEND_RELOAD", default_reload) == "1"
    uvicorn.run("main:app", host=host, port=port, reload=reload_enabled, ws="websockets")
