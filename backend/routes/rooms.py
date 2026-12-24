"""Server-owned meeting admission and signaling. Room credentials are opaque,
scoped to one room, and never derived from display names or URL roles."""
import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import urllib.request
import uuid
from time import monotonic, time
from datetime import datetime

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool
from config import GROQ_API_KEY, GROQ_MODEL
from models.platform_store import platform_store
from routes.inclusive import SIGN_LABELS
from inclusive.speech_to_text import (
    MAX_AUDIO_BYTES,
    LANGUAGES,
    TRANSLATION_LANG_NAMES,
    validate_wav,
    transcribe_wav,
)
from services.collab_invites import (
    build_collab_payload,
    clear_collab_presence,
    handle_collab_presence,
    is_collab_revoked,
    publish_collab_state,
    respond_collab_invite,
    start_collab_invite,
    sync_late_joiner_collab,
    update_collab_member_access,
)
from services.locker_auth import bearer_token, verify_token
from services.recording_consent import handle_recording_message, invalidate_recording, publish_recording_state

router = APIRouter()
active_rooms = {}
# Kept in memory, as in the existing meeting runtime. No persistence migration.
GUEST_TTL = 12 * 3600
TICKET_TTL = 30

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def room_for(room_id):
    room = active_rooms.get(room_id)
    if not room:
        raise HTTPException(404, "Room not found")
    return room

async def firebase_identity(request, required=False):
    if "authorization" not in request.headers:
        if required:
            raise HTTPException(401, "Firebase sign-in required")
        return None, None
    token = bearer_token(request)
    claims = await run_in_threadpool(verify_token, token)
    if not isinstance(claims.get("uid"), str) or not claims["uid"]:
        raise HTTPException(401, "Invalid identity")
    return claims, token

def new_member(room, name, uid=None, host=False, email=None):
    member_id = ("host-" if host else "guest-") + secrets.token_hex(12)
    member = {"id": member_id, "name": name[:100], "firebase_uid": uid, "email": email,
              "role": "host" if host else "participant", "status": "approved" if host else "pending",
              "mode": "normal", "mode_locked": False, "requested_at": datetime.now().isoformat(timespec="seconds"),
              "expires": float("inf") if uid else monotonic() + GUEST_TTL}
    room["members"][member_id] = member
    return member

async def resolve_member(request, room, *, approved=True):
    claims, token = await firebase_identity(request)
    member = None
    if claims:
        member = next((m for m in room["members"].values() if m["firebase_uid"] == claims["uid"]), None)
    else:
        guest = request.headers.get("x-meeting-guest", "")
        if guest and len(guest) <= 128:
            member = room["members"].get(room["guests"].get(digest(guest)))
    if not member or monotonic() >= member["expires"]:
        raise HTTPException(403, "Meeting admission required")
    if approved and member["status"] != "approved":
        raise HTTPException(403, "Meeting admission denied")
    return member, token

async def require_host(request, room):
    member, _ = await resolve_member(request, room)
    if member["role"] != "host":
        raise HTTPException(403, "Host permission required")
    return member

def public_member(member):
    return {
        "user_id": member["id"],
        "name": member["name"],
        "email": member.get("email"),
        "role": member["role"],
        "status": member["status"],
        "mode": member.get("mode", "normal"),
        "mode_locked": bool(member.get("mode_locked")),
    }


def parse_iso_timestamp(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        normalized = value.strip().replace("Z", "+00:00")
        return datetime.fromisoformat(normalized).timestamp()
    except ValueError:
        return None


def room_is_expired(room):
    scheduled_ts = room.get("scheduled_ts")
    if scheduled_ts is None:
        return False
    duration_min = room.get("duration_minutes") or 60
    # Allow joining until scheduled end + 2 hours grace window.
    return time() > scheduled_ts + max(30, duration_min) * 60 + 7200


@router.post("/create-room")
async def create_room(request: Request):
    claims, _ = await firebase_identity(request, required=True)
    body = await request.json()
    name = body.get("meeting_name", "Untitled Meeting")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(400, "Invalid meeting name")
    room_id = secrets.token_hex(8)
    host_name = claims.get("name") or "Host"
    host_email = claims.get("email") if claims.get("email_verified") is True else claims.get("email")
    scheduled_at = body.get("scheduled_at") if isinstance(body.get("scheduled_at"), str) else None
    scheduled_ts = parse_iso_timestamp(scheduled_at)
    raw_duration = body.get("duration_minutes")
    duration_minutes = int(raw_duration) if isinstance(raw_duration, (int, float)) and 5 <= raw_duration <= 480 else 60
    raw_invited = body.get("invited_emails") if isinstance(body.get("invited_emails"), list) else []
    invited_emails = {
        e.strip().lower() for e in raw_invited if isinstance(e, str) and "@" in e
    }
    # Every room created through the API requires authenticated Firebase admission.
    require_auth = True
    invite_token = None
    invite_tokens = {}
    raw_tokens = body.get("invite_tokens") if isinstance(body.get("invite_tokens"), list) else []
    for entry in raw_tokens:
        if isinstance(entry, str) and entry.strip():
            invite_tokens[digest(entry.strip())] = {"email": None}
        elif isinstance(entry, dict) and isinstance(entry.get("token"), str) and entry["token"].strip():
            invite_tokens[digest(entry["token"].strip())] = {
                "email": entry.get("email").strip().lower() if isinstance(entry.get("email"), str) else None
            }
    if require_auth and not invite_tokens:
        invite_token = secrets.token_urlsafe(24)
        invite_tokens[digest(invite_token)] = {"email": None}

    room = {"name": name[:200], "host": str(host_name)[:100], "host_uid": claims["uid"],
            "scheduled_at": scheduled_at, "scheduled_ts": scheduled_ts, "duration_minutes": duration_minutes,
            "invited_emails": invited_emails, "invite_tokens": invite_tokens, "require_auth": require_auth,
            "participants": {}, "members": {}, "guests": {}, "tickets": {}, "collaboration": {}}
    host = new_member(room, room["host"], claims["uid"], host=True, email=host_email)
    room["recording_host"] = host["id"]
    active_rooms[room_id] = room
    return {
        "room_id": room_id, "meeting_name": room["name"], **public_member(host),
        "account_uid": claims["uid"],
        "account_email": claims.get("email") if claims.get("email_verified") is True else None,
        "invite_token": invite_token,
        "requires_auth": require_auth,
    }

@router.get("/meeting-identity")
async def meeting_identity(request: Request):
    claims, _ = await firebase_identity(request, required=True)
    return {"uid": claims["uid"], "email": claims.get("email") if claims.get("email_verified") is True else None}

@router.delete("/room/{room_id}")
async def close_room(room_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    for member in room["members"].values():
        member["status"] = "rejected"
    platform_store.finalize_meeting_attendance(room_id)
    invalidate_recording(room)
    active_rooms.pop(room_id, None)
    for socket in list(room["participants"].values()):
        try:
            await socket.close(code=1008)
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass
    return {"status": "closed"}

@router.patch("/room/{room_id}/schedule")
async def update_room_schedule(room_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    body = await request.json()
    if isinstance(body.get("meeting_name"), str) and body["meeting_name"].strip():
        room["name"] = body["meeting_name"].strip()[:200]
    if isinstance(body.get("scheduled_at"), str):
        room["scheduled_at"] = body["scheduled_at"]
        room["scheduled_ts"] = parse_iso_timestamp(body["scheduled_at"])
    if isinstance(body.get("duration_minutes"), (int, float)) and 5 <= body["duration_minutes"] <= 480:
        room["duration_minutes"] = int(body["duration_minutes"])
    if isinstance(body.get("invited_emails"), list):
        room["invited_emails"] = {
            e.strip().lower() for e in body["invited_emails"] if isinstance(e, str) and "@" in e
        }
    if isinstance(body.get("invite_tokens"), list):
        for entry in body["invite_tokens"]:
            if isinstance(entry, dict) and isinstance(entry.get("token"), str) and entry["token"].strip():
                room["invite_tokens"][digest(entry["token"].strip())] = {
                    "email": entry.get("email").strip().lower() if isinstance(entry.get("email"), str) else None
                }
    return {"status": "updated", "room_id": room_id}


@router.get("/room/{room_id}")
async def check_room(room_id: str, invite: str = ""):
    room = active_rooms.get(room_id)
    if not room:
        return {"exists": False}
    expired = room_is_expired(room)
    invite_tokens = room.get("invite_tokens") or {}
    invite_valid = True
    if invite_tokens:
        if invite.strip():
            invite_valid = digest(invite.strip()) in invite_tokens
        else:
            invite_valid = True
    return {
        "exists": True,
        "room_id": room_id,
        "meeting_name": room["name"],
        "host": room["host"],
        "participant_count": len(room["participants"]),
        "scheduled_at": room.get("scheduled_at"),
        "duration_minutes": room.get("duration_minutes"),
        "requires_auth": bool(room.get("require_auth")),
        "expired": expired,
        "invite_valid": invite_valid,
    }


async def _finalize_departed_participant(room, room_id, member, *, joined_at=None, emit_leave=True, recording_changed=False):
    user_id = member["id"]
    if member.get("firebase_uid") and joined_at is not None:
        platform_store.finalize_meeting_attendance(
            room_id=room_id,
            user_uid=member["firebase_uid"],
            duration_seconds=max(1, int(monotonic() - joined_at)),
        )
    if recording_changed:
        await publish_recording_state(room)
    if emit_leave:
        for uid, ws in list(room["participants"].items()):
            try:
                await ws.send_json({
                    "type": "user-left",
                    "userId": user_id
                })
            except (RuntimeError, WebSocketDisconnect, OSError):
                pass
        if "collab_invite" in room and room["collab_invite"].get("active"):
            await publish_collab_state(room)
        await clear_collab_presence(room, room_id, member)


def _remove_member_recording_vote(room, user_id):
    if "recording" not in room:
        return False
    room["recording"]["votes"].pop(user_id, None)
    if user_id == room.get("recording_host") or not any(
        room["recording"]["votes"].get(peer) is True for peer in room["participants"]
    ):
        invalidate_recording(room)
    else:
        room["recording"]["revision"] += 1
    return True


@router.post("/room/{room_id}/request-join")
async def request_join(room_id: str, request: Request):
    room = room_for(room_id)
    if room_is_expired(room):
        raise HTTPException(410, "This meeting invitation has expired.")
    claims, _ = await firebase_identity(request)
    if room.get("require_auth") and not claims:
        raise HTTPException(401, "Sign in with your invited ConnectVee account to join this meeting.")
    body = await request.json()
    invite_token = body.get("invite_token") or request.headers.get("x-meeting-invite") or ""
    invite_token = invite_token.strip() if isinstance(invite_token, str) else ""
    invited_emails = room.get("invited_emails") or set()
    invite_tokens = room.get("invite_tokens") or {}
    token_entry = invite_tokens.get(digest(invite_token)) if invite_token else None

    if room.get("require_auth") and claims and claims["uid"] != room["host_uid"]:
        caller_email = (claims.get("email") or "").strip().lower()
        if invite_token and not token_entry and not invited_emails:
            raise HTTPException(403, "This invitation link is invalid or has expired.")
        if invited_emails:
            token_matches = bool(
                token_entry and (token_entry.get("email") is None or token_entry.get("email") == caller_email)
            )
            email_matches = bool(caller_email and caller_email in invited_emails)
            if not (token_matches or email_matches):
                raise HTTPException(403, "Your account email is not invited to this scheduled meeting.")

    member = None
    guest_secret = None
    if claims:
        member = next((m for m in room["members"].values() if m["firebase_uid"] == claims["uid"]), None)
    elif request.headers.get("x-meeting-guest"):
        member, _ = await resolve_member(request, room, approved=False)

    requested_name = body.get("user_name")
    resolved_user_name = (
        requested_name.strip()[:100]
        if isinstance(requested_name, str) and len(requested_name.strip()) >= 2
        else None
    )
    requested_mode = "inclusive" if body.get("mode") == "inclusive" else "normal"
    rejoin = body.get("rejoin") is True
    evicted_socket = None
    evicted_joined_at = None
    recording_changed = False

    if member is None:
        name = resolved_user_name or ((claims.get("name") or "Participant") if claims else "Guest")
        email = claims.get("email") if claims else None
        member = new_member(room, name, claims["uid"] if claims else None, email=email)
        if not claims:
            guest_secret = secrets.token_urlsafe(32)
            room["guests"][digest(guest_secret)] = member["id"]
        member["mode"] = requested_mode
    elif member["status"] == "rejected" and member["role"] != "host":
        # Rejected non-hosts cannot alter room mode/name or regain access via rejoin.
        pass
    elif member["id"] not in room["participants"] or rejoin:
        # Re-entering via Pre-Join Lobby allows editing display name and selecting mode before room connect.
        # Perform eviction, ticket revocation, consent clearing, and mode reset synchronously before awaiting
        # so the previous socket can never process a frame under the new mode or inherit old session state.
        evicted_socket = room["participants"].pop(member["id"], None)
        room["tickets"] = {k: v for k, v in room["tickets"].items() if v["member"] != member["id"]}
        room["collaboration"] = {k: v for k, v in room["collaboration"].items() if v["member"] != member["id"]}
        if evicted_socket is not None:
            evicted_joined_at = member.pop("joined_at", None)
            recording_changed = _remove_member_recording_vote(room, member["id"])
        if resolved_user_name:
            member["name"] = resolved_user_name
        member["mode"] = requested_mode
        member["mode_locked"] = False
        if member["status"] == "rejected" and member["role"] == "host":
            member["status"] = "approved"

    if evicted_socket is not None:
        try:
            await evicted_socket.close(code=1000)
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass
        await _finalize_departed_participant(
            room,
            room_id,
            member,
            joined_at=evicted_joined_at,
            emit_leave=member["id"] not in room["participants"],
            recording_changed=recording_changed,
        )

    if member["status"] == "pending":
        host = room["participants"].get(room["recording_host"])
        if host:
            try:
                await host.send_json({
                    "type": "join-request",
                    "userId": member["id"],
                    "userName": member["name"],
                    "userEmail": member.get("email"),
                    "meetingName": room["name"],
                    "mode": member["mode"],
                    "requestedAt": member["requested_at"],
                })
            except (RuntimeError, WebSocketDisconnect, OSError):
                pass
    result = public_member(member)
    if guest_secret:
        result["guest_credential"] = guest_secret
    return result


@router.post("/room/{room_id}/cancel-join")
async def cancel_join(room_id: str, request: Request):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room, approved=False)
    if member["status"] == "pending":
        room["members"].pop(member["id"], None)
        host = room["participants"].get(room["recording_host"])
        if host:
            try:
                await host.send_json({"type": "join-request-cancelled", "userId": member["id"]})
            except (RuntimeError, WebSocketDisconnect, OSError):
                pass
    return {"status": "cancelled"}


@router.post("/room/{room_id}/mode")
async def set_member_mode(room_id: str, request: Request):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    body = await request.json()
    requested_mode = "inclusive" if body.get("mode") == "inclusive" else "normal"
    lock_requested = bool(body.get("lock"))
    if member.get("mode_locked"):
        if requested_mode != member.get("mode"):
            raise HTTPException(
                423,
                "To change your meeting mode, leave this meeting and rejoin through the lobby.",
            )
        return {"mode": member["mode"], "mode_locked": True}
    member["mode"] = requested_mode
    if lock_requested or member["id"] in room["participants"]:
        member["mode_locked"] = True
    return {"mode": member["mode"], "mode_locked": bool(member["mode_locked"])}

@router.get("/room/{room_id}/pending")
async def get_pending_requests(room_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    return {"requests": [{**public_member(m), "mode": m["mode"], "meetingName": room["name"], "requested_at": m["requested_at"]}
                         for m in room["members"].values() if m["status"] == "pending"]}

@router.post("/room/{room_id}/approve/{user_id}")
async def approve_join(room_id: str, user_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    member = room["members"].get(user_id)
    if not member or member["status"] != "pending":
        raise HTTPException(409, "No pending admission")
    member["status"] = "approved"
    return {"status": "approved"}

@router.post("/room/{room_id}/reject/{user_id}")
async def reject_join(room_id: str, user_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    member = room["members"].get(user_id)
    if not member or member["role"] == "host":
        raise HTTPException(403, "Cannot revoke this participant")
    member["status"] = "rejected"
    # Invalidate immediately even if the socket is still closing.
    invalidate_recording(room)
    socket = room["participants"].get(user_id)
    if socket:
        await socket.close(code=1008)
    if room["participants"]:
        await publish_recording_state(room)
    return {"status": "rejected"}

@router.get("/room/{room_id}/check-approval/{user_id}")
async def check_approval(room_id: str, user_id: str, request: Request):
    member, _ = await resolve_member(request, room_for(room_id), approved=False)
    if member["id"] != user_id:
        raise HTTPException(403, "Not your admission request")
    return {"status": member["status"], "mode": member["mode"]}

@router.get("/room/{room_id}/membership")
async def membership(room_id: str, request: Request):
    member, _ = await resolve_member(request, room_for(room_id))
    return public_member(member)

@router.post("/room/{room_id}/signaling-ticket")
async def signaling_ticket(room_id: str, request: Request):
    room = room_for(room_id)
    member, token = await resolve_member(request, room)
    now = monotonic()
    room["tickets"] = {k: v for k, v in room["tickets"].items() if v["expires"] > now}
    ticket = secrets.token_urlsafe(32)
    room["tickets"][digest(ticket)] = {"member": member["id"], "expires": now + TICKET_TTL, "firebase_token": token}
    return {"ticket": ticket}

@router.post("/room/{room_id}/collaboration-ticket")
async def collaboration_ticket(room_id: str, request: Request):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    if member["id"] not in room["participants"]:
        raise HTTPException(403, "Join the meeting first")
    if is_collab_revoked(room, member["id"]):
        raise HTTPException(403, "Collaboration access revoked by the host")
    ticket = secrets.token_urlsafe(32)
    # One current bridge credential per participant, never usable by another room.
    room["collaboration"] = {k: v for k, v in room["collaboration"].items() if v["member"] != member["id"]}
    room["collaboration"][digest(ticket)] = {
        "member": member["id"],
        "expires": monotonic() + GUEST_TTL,
        "room_id": room_id,
        "purpose": "collaboration-embed",
    }
    return {"ticket": ticket}


@router.get("/room/{room_id}/collaboration-state")
async def collaboration_state(room_id: str, request: Request):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    return build_collab_payload(room, member["id"])


@router.post("/room/{room_id}/collaboration-share")
async def collaboration_share(room_id: str, request: Request):
    room = room_for(room_id)
    host = await require_host(request, room)
    body = await request.json()
    document_title = body.get("document_title", "")
    file_id = body.get("file_id")
    share_type = body.get("share_type", "document")
    if not isinstance(share_type, str) or share_type not in ("document", "whiteboard"):
        share_type = "document"
    if not isinstance(document_title, str) or not document_title.strip():
        raise HTTPException(400, "Document title is required")
    state = await start_collab_invite(room, host, document_title, file_id=file_id, share_type=share_type)
    return {
        "active": state["active"],
        "revision": state["revision"],
        "shareType": state.get("shareType", "document"),
        "documentTitle": state["documentTitle"],
    }


@router.post("/room/{room_id}/collaboration-respond")
async def collaboration_respond(room_id: str, request: Request):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    body = await request.json()
    action = body.get("action")
    if not isinstance(action, str):
        raise HTTPException(400, "Invalid collaboration response")
    return await respond_collab_invite(room, member, action.strip().lower())


@router.post("/room/{room_id}/collaboration-access")
async def collaboration_access(room_id: str, request: Request):
    room = room_for(room_id)
    await require_host(request, room)
    body = await request.json()
    member_id = body.get("member_id")
    action = body.get("action")
    if not isinstance(member_id, str) or not isinstance(action, str):
        raise HTTPException(400, "Invalid collaboration access request")
    members = await update_collab_member_access(room, member_id, action.strip().lower())
    return {"members": members}

@router.post("/room/{room_id}/collaboration-verify")
async def collaboration_verify(room_id: str, request: Request):
    secret = os.getenv("CONNECTVEE_COLLAB_BRIDGE_SECRET", "")
    supplied = request.headers.get("x-collab-bridge", "")
    if len(secret) < 32 or not secrets.compare_digest(secret.encode(), supplied.encode()):
        raise HTTPException(403, "Bridge authorization required")
    room = room_for(room_id)
    body = await request.json()
    ticket = body.get("ticket")
    clerk = body.get("clerk_subject")
    auth_mode = body.get("auth_mode")
    ticket_only = auth_mode == "ticket" and not clerk
    if not isinstance(ticket, str) or not ticket or len(ticket) > 128:
        raise HTTPException(403, "Invalid collaboration ticket")
    if not ticket_only and (not isinstance(clerk, str) or not clerk):
        raise HTTPException(403, "Invalid collaboration identity")
    entry = room["collaboration"].get(digest(ticket))
    member = room["members"].get(entry["member"]) if entry else None
    if (
        not entry
        or entry.get("room_id", room_id) != room_id
        or entry.get("purpose", "collaboration-embed") != "collaboration-embed"
        or entry["expires"] <= monotonic()
        or not member
        or member["status"] != "approved"
        or member["expires"] <= monotonic()
        or member["id"] not in room["participants"]
        or is_collab_revoked(room, member["id"])
    ):
        raise HTTPException(403, "Meeting membership no longer active")
    if ticket_only:
        subject = member.get("clerk_subject") or f"cv:{room_id}:{member['id']}"
    else:
        # A single Clerk account may be linked to each admitted participant; prevent
        # linking the same Clerk identity to two competing meeting roles.
        if member.get("clerk_subject") not in (None, clerk) or any(
            m["id"] != member["id"] and m.get("clerk_subject") == clerk for m in room["members"].values()
        ):
            raise HTTPException(403, "Collaboration identity already linked")
        member["clerk_subject"] = clerk
        subject = clerk
    assertion = json.dumps(
        {
            "room": room_id,
            "member": member["id"],
            "name": member["name"],
            "role": member["role"],
            "clerk": subject,
            "purpose": "collaboration-admission",
            "exp": int(time() * 1000) + 10_000,
        },
        separators=(",", ":"),
        ensure_ascii=False,
    )
    signature = hmac.new(secret.encode(), assertion.encode(), hashlib.sha256).hexdigest()
    return {**public_member(member), "subject": subject, "assertion": assertion, "signature": signature}

@router.post("/room/{room_id}/speech-audio")
async def speech_audio(room_id: str, request: Request, language: str = "en-US"):
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    socket = room["participants"].get(member["id"])
    if socket is None:
        raise HTTPException(403, "Connected meeting membership required")
    if language not in LANGUAGES:
        raise HTTPException(400, "Unsupported speech language")
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "audio/wav":
        raise HTTPException(415, "Expected PCM WAV")
    if member.get("speech_busy") or monotonic() - member.get("speech_last", float("-inf")) < 1:
        raise HTTPException(429, "Speech request already in progress")
    member["speech_busy"] = True
    member["speech_last"] = monotonic()
    try:
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > MAX_AUDIO_BYTES:
                raise HTTPException(413, "Speech audio too large")
            data.extend(chunk)
        try:
            validate_wav(data)
            text = await run_in_threadpool(transcribe_wav, bytes(data), language)
        except ValueError:
            raise HTTPException(422, "Invalid PCM WAV utterance") from None
        except RuntimeError:
            raise HTTPException(503, "Speech transcription unavailable") from None
        # A rejoin, rejection, closure, token revocation, or expiry invalidates
        # a result even if the external transcription was already in flight.
        current, _ = await resolve_member(request, room)
        if (current is not member or active_rooms.get(room_id) is not room
                or room["participants"].get(member["id"]) is not socket):
            raise HTTPException(403, "Meeting membership changed")
        return {"text": text}
    finally:
        member["speech_busy"] = False


_UTTERANCE_ID_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
_CAPTION_LANG_SOURCES = frozenset({"detected", "selected", "preserved"})
_GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"


def _translate_caption_with_groq(text: str, source_name: str, target_name: str) -> str:
    payload = json.dumps({
        "model": GROQ_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    f"Translate the following live meeting caption from {source_name} to {target_name}. "
                    "Output ONLY the translated caption text with no quotes, labels, or explanations."
                ),
            },
            {"role": "user", "content": text},
        ],
        "max_tokens": 512,
        "temperature": 0.2,
    })
    req = urllib.request.Request(
        _GROQ_API_URL,
        data=payload.encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ConnectVee App",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    return body["choices"][0]["message"]["content"].strip()


@router.post("/room/{room_id}/translate-caption")
async def translate_caption(room_id: str, request: Request):
    """Room-scoped optional text translation for live meeting captions (no audio/TTS)."""
    room = room_for(room_id)
    member, _ = await resolve_member(request, room)
    socket = room["participants"].get(member["id"])
    if socket is None:
        raise HTTPException(403, "Connected meeting membership required")
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Invalid translation request") from None
    if not isinstance(body, dict):
        raise HTTPException(400, "Invalid translation request")

    text = body.get("text", "")
    raw_source = str(body.get("source_language", "auto") or "auto").strip().lower()
    raw_target = str(body.get("target_language", "") or "").strip().lower()
    source_code = raw_source.split("-")[0]
    target_code = raw_target.split("-")[0]

    if not isinstance(text, str) or not text.strip():
        raise HTTPException(400, "Caption text is required")
    text = text.strip()
    if len(text) > 1000:
        raise HTTPException(413, "Caption text too long")
    if target_code not in TRANSLATION_LANG_NAMES:
        raise HTTPException(400, "Unsupported target language")
    if source_code != "auto" and source_code not in TRANSLATION_LANG_NAMES:
        raise HTTPException(400, "Unsupported source language")
    if source_code == target_code:
        return {"translated_text": text, "source_language": source_code, "target_language": target_code}
    if not GROQ_API_KEY:
        raise HTTPException(503, "Caption translation service is not configured")

    now = monotonic()
    if now - member.get("translate_last", float("-inf")) < 0.25:
        raise HTTPException(429, "Translation rate limit reached")
    member["translate_last"] = now

    source_name = TRANSLATION_LANG_NAMES.get(source_code, "the detected spoken language")
    target_name = TRANSLATION_LANG_NAMES[target_code]
    try:
        translated = await run_in_threadpool(_translate_caption_with_groq, text, source_name, target_name)
    except Exception:
        raise HTTPException(502, "Caption translation provider unavailable") from None
    return {
        "translated_text": translated[:2000],
        "source_language": source_code,
        "target_language": target_code,
    }


@router.websocket("/ws")
async def websocket_signaling(websocket: WebSocket):
    room_id = websocket.query_params.get("room_id")
    ticket = websocket.query_params.get("ticket", "")
    room = active_rooms.get(room_id)
    admission = room["tickets"].pop(digest(ticket), None) if room and ticket and len(ticket) <= 128 else None
    member = room["members"].get(admission["member"]) if admission else None
    if (not admission or admission["expires"] <= monotonic() or not member
            or member["status"] != "approved" or member["expires"] <= monotonic()):
        await websocket.close(code=1008)
        return
    user_id = member["id"]
    firebase_token = admission["firebase_token"]
    if firebase_token:
        try:
            claims = await run_in_threadpool(verify_token, firebase_token)
            if claims["uid"] != member["firebase_uid"]:
                raise HTTPException(401)
        except HTTPException:
            await websocket.close(code=1008)
            return
    await websocket.accept()
    existing_users = [uid for uid in room["participants"] if uid != user_id]

    previous_socket = room["participants"].get(user_id)
    if previous_socket is not None:
        await websocket.close(code=4001)
        return
    room["participants"][user_id] = websocket
    member["mode_locked"] = True
    joined_at = monotonic()
    member["joined_at"] = joined_at
    participant_total = max(1, len(room["participants"]))
    if member.get("firebase_uid"):
        platform_store.record_meeting_attendance(
            room_id=room_id,
            user_uid=member["firebase_uid"],
            meeting_name=room["name"],
            host_name=room["host"],
            participant_count=participant_total,
            attendance_status="hosted" if member.get("role") == "host" else "attended",
        )
    for active_uid in list(room["participants"]):
        active_member = room["members"].get(active_uid)
        if active_member and active_member.get("firebase_uid"):
            platform_store.record_meeting_attendance(
                room_id=room_id,
                user_uid=active_member["firebase_uid"],
                meeting_name=room["name"],
                host_name=room["host"],
                participant_count=participant_total,
                attendance_status="hosted" if active_member.get("role") == "host" else "attended",
            )
    # New participant starts unconsented (excluded from recording until they opt in)
    if "recording" in room:
        room["recording"]["revision"] += 1
        await publish_recording_state(room)
    if sync_late_joiner_collab(room, user_id):
        await publish_collab_state(room)

    for uid, ws in list(room["participants"].items()):

        if uid != user_id:

            try:
                await ws.send_json({
                    "type": "user-joined",
                    "userId": user_id,
                    "userName": member["name"],
                    "mode": member.get("mode", "normal"),
                })
            except:
                pass

    await websocket.send_json({
        "type": "room-users",
        "users": existing_users,
        "names": {uid: room["members"][uid]["name"] for uid in existing_users if uid in room["members"]},
        "modes": {uid: room["members"][uid].get("mode", "normal") for uid in existing_users if uid in room["members"]},
        "roomName": room["name"],
        "mode": member.get("mode", "normal"),
        "modeLocked": True,
    })

    next_verify = monotonic() + 60
    sign_enabled = False
    last_sign_at = float("-inf")
    last_sign = None
    try:

        while True:

            try:
                message = await asyncio.wait_for(websocket.receive_json(), timeout=60)
            except asyncio.TimeoutError:
                message = None
            if monotonic() >= next_verify:
                try:
                    if firebase_token:
                        claims = await run_in_threadpool(verify_token, firebase_token)
                        if claims["uid"] != member["firebase_uid"]:
                            raise HTTPException(401)
                    if member["status"] != "approved" or monotonic() >= member["expires"]:
                        raise HTTPException(403)
                except HTTPException:
                    await websocket.close(code=1008)
                    break
                next_verify = monotonic() + 60
            if message is None:
                continue

            if member["status"] != "approved" or room["participants"].get(user_id) is not websocket:
                break
            if not isinstance(message, dict):
                continue

            app_type = message.get("appType")
            if app_type in ("room-recording-state", "recording-sync", "recording-stopped", "room-collaboration-state", "room-collaboration-presence"):
                continue
            if app_type == "collaboration-presence":
                if message.get("type") == "app-message" and not is_collab_revoked(room, user_id):
                    state = message.get("state")
                    if isinstance(state, str):
                        await handle_collab_presence(room, room_id, member, state.strip().lower())
                continue
            if app_type in ("recording-status-request", "recording-vote", "recording-start", "recording-finish", "recording-cancel"):
                if message.get("type") == "app-message":
                    await handle_recording_message(room, user_id, app_type, message)
                continue
            if app_type == "inclusive-sign-state":
                if member.get("mode") != "inclusive":
                    if message.get("enabled") is True:
                        await websocket.send_json({
                            "type": "app-message",
                            "appType": "mode-locked-error",
                            "mode": member.get("mode", "normal"),
                            "message": "To change your meeting mode, leave this meeting and rejoin through the lobby.",
                        })
                    continue
                sign_enabled = message.get("type") == "app-message" and message.get("enabled") is True
                continue
            if app_type == "inclusive-sign-caption":
                if member.get("mode") != "inclusive":
                    continue
                label = message.get("text")
                if (message.get("type") != "app-message" or not sign_enabled
                        or not isinstance(label, str) or label not in SIGN_LABELS):
                    continue
                now = monotonic()
                if now - last_sign_at < (2.0 if label == last_sign else 0.35):
                    continue
                last_sign_at, last_sign = now, label
                caption = {
                    "type": "app-message",
                    "appType": "inclusive-sign-caption",
                    "sender": user_id,
                    "senderName": member["name"],
                    "text": label,
                    "id": uuid.uuid4().hex,
                }
                for participant in list(room["participants"].values()):
                    try:
                        await participant.send_json(caption)
                    except (RuntimeError, WebSocketDisconnect, OSError):
                        pass
                continue

            # Never forward client-forged server events or identities.
            if message.get("type") not in ("offer", "answer", "ice-candidate", "app-message"):
                continue
            if message.get("type") == "app-message" and app_type not in {
                "media-update", "media-state-request", "speech", "chat-message",
                "emoji-reaction", "assistant-share", "ai-assistant-share", "assistant-shared-answer",
                "host-mute-all",
            }:
                continue
            if app_type == "host-mute-all" and member["role"] != "host":
                continue
            message["sender"] = user_id
            if app_type in {"media-update", "host-mute-all"}:
                message["senderName"] = member["name"]
            if app_type in {"speech", "chat-message"}:
                text = message.get("text")
                if not isinstance(text, str) or not text.strip() or len(text) > 2000:
                    continue
                sanitized = {
                    "type": "app-message",
                    "appType": app_type,
                    "sender": user_id,
                    "senderName": member["name"],
                    "text": text.strip(),
                    "serverTs": int(time() * 1000),
                }
                if isinstance(message.get("target"), str) and message["target"]:
                    sanitized["target"] = message["target"]
                if app_type == "speech":
                    sanitized["isFinal"] = bool(message.get("isFinal", True))
                    utterance_id = message.get("utteranceId")
                    if isinstance(utterance_id, str) and _UTTERANCE_ID_RE.match(utterance_id):
                        sanitized["utteranceId"] = utterance_id
                    lang = message.get("language")
                    if isinstance(lang, str) and lang in LANGUAGES:
                        sanitized["language"] = lang
                    lang_src = message.get("languageSource")
                    if isinstance(lang_src, str) and lang_src in _CAPTION_LANG_SOURCES:
                        sanitized["languageSource"] = lang_src
                message = sanitized


            target = message.get("target")

            if target:

                if target in room["participants"]:

                    try:
                        await room["participants"][target].send_json(message)
                    except:
                        pass

            else:

                for uid, ws in list(room["participants"].items()):

                    if uid != user_id:

                        try:
                            await ws.send_json(message)
                        except:
                            pass

    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass

    finally:

        if room["participants"].get(user_id) is websocket:
            del room["participants"][user_id]
            departed_joined_at = member.pop("joined_at", joined_at)
            recording_changed = _remove_member_recording_vote(room, user_id)
            await _finalize_departed_participant(
                room,
                room_id,
                member,
                joined_at=departed_joined_at,
                emit_leave=True,
                recording_changed=recording_changed,
            )

            # Keep admitted membership for reconnect; never promote a guest.
