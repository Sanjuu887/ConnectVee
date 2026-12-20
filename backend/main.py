from contextlib import asynccontextmanager
from fastapi import Depends, HTTPException, Request, Form
from fastapi.responses import FileResponse, JSONResponse

from fastapi import FastAPI, UploadFile, File, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from models.db import (
    conn,
    cur,
    finalize_meeting_attendance,
    has_locker_password,
    is_locker_locked,
    link_saved_meeting_history,
    set_locker_locked,
    set_locker_password,
    validate_locker_password,
    verify_locker_password,
)
from urllib.parse import quote
from pydantic import BaseModel, ConfigDict, Field
from services.locker_auth import bearer_token, firebase_app, issue_media_ticket, locker_uid, media_uid, verify_token


def unlocked_locker_uid(uid: str = Depends(locker_uid)) -> str:
    if is_locker_locked(uid):
        raise HTTPException(
            423,
            "Smart Meeting Locker is locked. Unlock with your ConnectVee identity to access private content.",
        )
    return uid


def unlocked_media_uid(uid: str = Depends(media_uid)) -> str:
    if is_locker_locked(uid):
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
from models.platform_store import platform_store
from routes.admin import bootstrap_admin_from_env, router as admin_router
from routes.feedback import router as feedback_router
from routes.inclusive import ASSETS as INCLUSIVE_TRACKER, router as inclusive_router
from routes.notifications import router as notifications_router
from routes.rooms import active_rooms, router as rooms_router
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
            video_path = os.path.join(uploads_dir, video_filename)
            if not os.path.exists(video_path):
                print(f"[Summarize] Video file not found: {video_path}")
                return
            file_size = os.path.getsize(video_path)
            if file_size > GROQ_MAX_AUDIO_BYTES:
                print(
                    f"[Summarize] Recording {video_filename} ({file_size} bytes) exceeds "
                    f"GROQ_MAX_AUDIO_BYTES ({GROQ_MAX_AUDIO_BYTES} bytes); skipping Whisper fallback."
                )
                return

            ext = Path(video_filename).suffix.lower()
            mime = "video/mp4" if ext == ".mp4" else "audio/wav" if ext == ".wav" else "audio/webm"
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
                    db = sqlite3.connect(DB_FILE)
                    db.execute("PRAGMA busy_timeout = 5000")
                    db.execute("PRAGMA foreign_keys = ON")
                    db.execute(
                        "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                        (meeting_id, transcript),
                    )
                    db.commit()
                    db.close()
                    print(f"[Summarize] Transcribed via Groq Whisper ({len(transcript)} chars)")
                else:
                    print("[Summarize] Whisper returned empty transcript.")
                    return
            else:
                print(f"[Summarize] Groq Whisper API failed: {resp.text}")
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

        # Save to DB using a separate connection (thread-safe)
        db = sqlite3.connect(DB_FILE)
        db.execute("PRAGMA busy_timeout = 5000")
        db.execute("PRAGMA foreign_keys = ON")
        db.execute(
            "INSERT INTO summaries (meeting_id, content) VALUES (?, ?)",
            (meeting_id, summary),
        )
        db.execute(
            "UPDATE meeting_history SET has_summary = 1 WHERE saved_meeting_id = ?",
            (meeting_id,),
        )
        db.commit()
        db.close()
        print(f"[Summarize] Summary saved for meeting {meeting_id} ({len(summary)} chars)")
    except Exception as e:
        print(f"[Summarize] Error for meeting {meeting_id}: {e}")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    platform_store.init()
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
    expose_headers=["Accept-Ranges", "Content-Range", "Content-Length", "Content-Type"],
)

app.include_router(rooms_router)
app.include_router(inclusive_router)
app.include_router(feedback_router)
app.include_router(admin_router)
app.include_router(notifications_router)
app.mount("/inclusive/tracker", StaticFiles(directory=INCLUSIVE_TRACKER), name="inclusive-tracker")


# ========================
# Save / List / Delete Meetings (Smart Locker)
# ========================

def require_owner(meeting_id, uid):
    if not conn.execute(
        "SELECT 1 FROM meetings WHERE meeting_id = ? AND owner_uid = ?", (meeting_id, uid)
    ).fetchone():
        raise HTTPException(404, "Meeting not found")


class MeetingShare(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    recipient_uid: str = Field(min_length=1, max_length=128)


@app.get("/meeting/{meeting_id}/shares")
async def list_shares(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    require_owner(meeting_id, uid)
    rows = conn.execute(
        "SELECT recipient_uid FROM meeting_shares WHERE meeting_id = ? ORDER BY recipient_uid",
        (meeting_id,),
    )
    return {"recipients": [row[0] for row in rows]}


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
    with conn:
        conn.execute(
            "INSERT OR IGNORE INTO meeting_shares (meeting_id, recipient_uid) VALUES (?, ?)",
            (meeting_id, recipient.uid),
        )
    return {"recipient_uid": recipient.uid, "permission": "view"}


@app.delete("/meeting/{meeting_id}/shares")
async def revoke_share(meeting_id: int, share: MeetingShare, uid: str = Depends(unlocked_locker_uid)):
    require_owner(meeting_id, uid)
    with conn:
        conn.execute(
            "DELETE FROM meeting_shares WHERE meeting_id = ? AND recipient_uid = ?",
            (meeting_id, share.recipient_uid),
        )
    return {"status": "revoked"}


def _cookie_options():
    secure = IS_PRODUCTION or os.getenv("LOCKER_SECURE_COOKIE", "1") == "1"
    samesite = "none" if IS_PRODUCTION else "lax"
    return {"httponly": True, "secure": secure, "samesite": samesite}


def _authorized_video_record(uid: str, *, meeting_id: int | None = None, filename: str | None = None):
    if meeting_id is not None:
        return conn.execute(
            """
            SELECT meeting_id, video_url FROM meetings
            WHERE meeting_id = ? AND (owner_uid = ? OR EXISTS (
                SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
            ))
            """,
            (meeting_id, uid, uid),
        ).fetchone()
    if filename:
        return conn.execute(
            """
            SELECT meeting_id, video_url FROM meetings
            WHERE video_url = ? AND (owner_uid = ? OR EXISTS (
                SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
            ))
            """,
            (filename, uid, uid),
        ).fetchone()
    return None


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
    filepath = recording_path(video_filename)
    if not filepath or not os.path.isfile(filepath):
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
                set_locker_locked(claims["uid"], True)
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
            "locked": is_locker_locked(uid),
            "has_password": has_locker_password(uid),
            "account_uid": uid,
        },
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/locker/lock")
async def lock_locker(request: Request, uid: str = Depends(locker_uid)):
    body = await _optional_json_body(request)
    password = body.get("password")
    has_pw = has_locker_password(uid)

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
        set_locker_password(uid, password)
        has_pw = True

    set_locker_locked(uid, True)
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
    has_pw = has_locker_password(uid)

    if has_pw:
        if not isinstance(password, str) or not password:
            raise HTTPException(400, "Enter your Smart Locker password to unlock.")
        if not verify_locker_password(uid, password):
            raise HTTPException(403, "Incorrect Smart Locker password. Please try again.")

    set_locker_locked(uid, False)
    return JSONResponse(
        {"locked": False, "has_password": has_pw, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/locker/password")
async def update_locker_password(payload: LockerPasswordUpdate, uid: str = Depends(locker_uid)):
    has_pw = has_locker_password(uid)
    err = validate_locker_password(payload.new_password)
    if err:
        raise HTTPException(422, err)

    if has_pw:
        if not payload.current_password:
            raise HTTPException(400, "Enter your current Smart Locker password.")
        if not verify_locker_password(uid, payload.current_password):
            raise HTTPException(403, "Current Smart Locker password is incorrect.")
        if payload.new_password == payload.current_password:
            raise HTTPException(422, "New password must be different from your current password.")

    set_locker_password(uid, payload.new_password)
    return JSONResponse(
        {
            "has_password": True,
            "locked": is_locker_locked(uid),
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

    set_locker_password(uid, payload.new_password)
    return JSONResponse(
        {
            "has_password": True,
            "locked": is_locker_locked(uid),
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
    _, filepath = await run_in_threadpool(save_uploaded_file, file)
    try:
        if active_rooms.get(room_id) is not room or room.get("host_uid") != uid:
            raise HTTPException(403, "Meeting ownership changed")
        require_recording_grant(room, recording_grant, ready_to_save=True)
    except HTTPException:
        os.remove(filepath)
        raise
    try:
        # Store just the filename so the /video/<filename> endpoint can serve it
        video_filename = os.path.basename(filepath)

        cursor = conn.execute(
            """INSERT INTO meetings (meeting_name, video_url, owner_uid, created_at, date_time)
               VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)""",
            (meeting_name, video_filename, uid),
        )
        meeting_id = cursor.lastrowid

        # Persist the client-side transcript if provided
        if client_transcript:
            conn.execute(
                "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                (meeting_id, client_transcript),
            )

        conn.commit()
        if room_id:
            link_saved_meeting_history(
                room_id=room_id,
                user_uid=uid,
                saved_meeting_id=meeting_id,
                has_summary=False,
                meeting_name=meeting_name,
            )
    except Exception as e:
        print(f"[save-meeting] Error: {type(e).__name__}: {e}")
        conn.rollback()
        Path(filepath).unlink(missing_ok=True)
        return JSONResponse(status_code=500, content={"detail": "Could not save the recording."})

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
    cur.execute(
        """SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = ?,
                  EXISTS(SELECT 1 FROM transcripts t WHERE t.meeting_id = meetings.meeting_id),
                  EXISTS(SELECT 1 FROM summaries s WHERE s.meeting_id = meetings.meeting_id)
           FROM meetings WHERE owner_uid = ? OR meeting_id IN
           (SELECT meeting_id FROM meeting_shares WHERE recipient_uid = ?)
           ORDER BY COALESCE(created_at, date_time) DESC""", (uid, uid, uid)
    )
    rows = cur.fetchall()
    meetings = [
        {
            "meeting_id": r[0],
            "meeting_name": r[1],
            "video_url": r[2],
            "created_at": r[3],
            "is_owner": bool(r[4]),
            "has_transcript": bool(r[5]),
            "has_summary": bool(r[6]),
        }
        for r in rows
    ]
    return JSONResponse(
        {"meetings": meetings, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.get("/meeting-history")
async def list_meeting_history(uid: str = Depends(unlocked_locker_uid)):
    """Return real attended meeting history for the authenticated user (distinct from saved recordings)."""
    rows = conn.execute(
        """
        SELECT h.history_id, h.room_id, h.meeting_name, h.host_name, h.participant_count,
               h.attendance_status, h.started_at, h.ended_at, h.duration_seconds,
               h.saved_meeting_id,
               CASE WHEN m.meeting_id IS NOT NULL AND COALESCE(m.video_url, '') != '' THEN 1 ELSE 0 END AS has_rec,
               CASE WHEN h.has_summary = 1 OR (m.meeting_id IS NOT NULL AND EXISTS(
                   SELECT 1 FROM summaries s WHERE s.meeting_id = m.meeting_id
               )) THEN 1 ELSE 0 END AS has_sum
        FROM meeting_history h
        LEFT JOIN meetings m ON m.meeting_id = h.saved_meeting_id
        WHERE h.user_uid = ?
        ORDER BY h.started_at DESC
        LIMIT 50
        """,
        (uid,),
    ).fetchall()
    history = [
        {
            "history_id": r[0],
            "room_id": r[1],
            "meeting_name": r[2],
            "host_name": r[3],
            "participant_count": r[4] or 1,
            "attendance_status": r[5] or "attended",
            "started_at": r[6],
            "ended_at": r[7],
            "duration_seconds": r[8] or 0,
            "saved_meeting_id": r[9] if r[10] else None,
            "has_recording": bool(r[10]),
            "has_summary": bool(r[11]),
        }
        for r in rows
    ]
    return JSONResponse(
        {"history": history, "account_uid": uid},
        headers={"Cache-Control": "private, no-store"},
    )


@app.delete("/delete-meeting/{meeting_id}")
async def delete_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Delete a meeting and its associated files from the locker."""
    cur.execute("SELECT video_url FROM meetings WHERE meeting_id = ? AND owner_uid = ?", (meeting_id, uid))
    row = cur.fetchone()
    if not row:
        return Response(status_code=404, content="Meeting not found")

    # Remove underlying video file
    video_path = recording_path(row[0])
    if video_path:
        try:
            os.remove(video_path)
        except FileNotFoundError:
            pass
        except PermissionError:
            return JSONResponse(
                status_code=409,
                content={"detail": "The recording is in use. Try deleting it again shortly."},
            )
        except OSError as error:
            print(f"[delete-meeting] Could not remove file: {error}")
            return JSONResponse(status_code=500, content={"detail": "Could not remove the recording."})

    # Cascade deletes transcripts, summaries, notes via FK ON DELETE CASCADE
    cur.execute("DELETE FROM meetings WHERE meeting_id = ?", (meeting_id,))
    conn.commit()
    return {"status": "deleted", "meeting_id": meeting_id}


@app.get("/meeting/{meeting_id}")
async def get_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Return full details of a single meeting (video, transcript, summary)."""
    cur.execute(
        """SELECT meeting_id, meeting_name, video_url, COALESCE(created_at, date_time), owner_uid = ?
           FROM meetings WHERE meeting_id = ? AND (owner_uid = ? OR EXISTS (
               SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
           ))""", (uid, meeting_id, uid, uid),
    )
    row = cur.fetchone()
    if not row:
        return Response(status_code=404, content="Meeting not found")

    result = {
        "meeting_id": row[0],
        "meeting_name": row[1],
        "video_url": row[2],
        "created_at": row[3],
        "is_owner": bool(row[4]),
        "transcript": None,
        "summary": None,
    }

    # Fetch transcript
    cur.execute(
        "SELECT content FROM transcripts WHERE meeting_id = ? ORDER BY transcript_id DESC LIMIT 1",
        (meeting_id,),
    )
    t_row = cur.fetchone()
    if t_row:
        result["transcript"] = t_row[0]

    # Fetch summary
    cur.execute(
        "SELECT content FROM summaries WHERE meeting_id = ? ORDER BY summary_id DESC LIMIT 1",
        (meeting_id,),
    )
    s_row = cur.fetchone()
    if s_row:
        result["summary"] = s_row[0]

    return JSONResponse(result, headers={"Cache-Control": "private, no-store"})


@app.post("/summarize/{meeting_id}")
async def summarize_meeting(meeting_id: int, uid: str = Depends(unlocked_locker_uid)):
    """Manually (re)generate AI summary for a meeting."""
    require_owner(meeting_id, uid)
    cur.execute("SELECT content FROM transcripts WHERE meeting_id = ? ORDER BY transcript_id DESC LIMIT 1", (meeting_id,))
    row = cur.fetchone()
    if not row or not row[0] or not row[0].strip():
        return JSONResponse(status_code=400, content={"error": "Summary cannot be generated because no usable transcript is available."})

    transcript = row[0]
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
        if not conn.execute("SELECT 1 FROM meetings WHERE meeting_id = ?", (meeting_id,)).fetchone():
            return JSONResponse(status_code=404, content={"error": "Meeting not found"})
        summary = re.sub(r"<[^>]+>", "", summary).strip()

        # Upsert summary
        cur.execute("DELETE FROM summaries WHERE meeting_id = ?", (meeting_id,))
        cur.execute("INSERT INTO summaries (meeting_id, content) VALUES (?, ?)", (meeting_id, summary))
        conn.execute("UPDATE meeting_history SET has_summary = 1 WHERE saved_meeting_id = ?", (meeting_id,))
        conn.commit()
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
        conn.execute("SELECT 1").fetchone()
    except Exception:
        return JSONResponse(status_code=503, content={"status": "unhealthy", "legacy_db": "error"})
    platform_ok = platform_store.ping()
    if not platform_ok:
        return JSONResponse(
            status_code=503,
            content={"status": "unhealthy", "platform_db": platform_store.engine},
        )
    return {"status": "healthy", "platform_db": platform_store.engine}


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
async def stream_video(filename: str, uid: str = Depends(unlocked_media_uid)):
    filepath = recording_path(filename)
    if not filepath:
        return Response(status_code=404)
    allowed = conn.execute("""
        SELECT 1 FROM meetings WHERE video_url = ? AND (owner_uid = ? OR EXISTS (
            SELECT 1 FROM meeting_shares WHERE meeting_id = meetings.meeting_id AND recipient_uid = ?
        ))
    """, (filename, uid, uid)).fetchone()
    if not allowed or not os.path.isfile(filepath):
        return Response(status_code=404)
    media_type = "video/mp4" if filename.lower().endswith(".mp4") else "video/webm"
    return FileResponse(filepath, media_type=media_type, headers={"Cache-Control": "private, no-store"})




if __name__ == "__main__":

    import uvicorn

    host = os.environ.get("BACKEND_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT") or os.environ.get("BACKEND_PORT", 8000))

    print(f"[main.py] running on {host}:{port}")

    default_reload = "0" if IS_PRODUCTION else "1"
    reload_enabled = os.environ.get("BACKEND_RELOAD", default_reload) == "1"
    uvicorn.run("main:app", host=host, port=port, reload=reload_enabled, ws="websockets")
