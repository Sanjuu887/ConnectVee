"""Durable scheduled-meetings persistence endpoints backed by platform_store."""

from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from models.platform_store import PlatformDatabaseUnavailableError, platform_store
from services.locker_auth import bearer_token, verify_token

router = APIRouter(prefix="/scheduled-meetings")


async def _verified_identity(request: Request) -> dict:
    token = bearer_token(request)
    if not token:
        raise HTTPException(401, "Sign in required.")
    claims = await run_in_threadpool(verify_token, token)
    uid = claims.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(401, "Invalid identity")
    email = claims.get("email")
    return {
        "uid": uid,
        "email": email.strip().lower() if isinstance(email, str) and email.strip() else None,
    }


@router.get("")
async def list_scheduled(identity: dict = Depends(_verified_identity)):
    try:
        items = await run_in_threadpool(
            platform_store.list_scheduled_meetings_for_user,
            identity["uid"],
            identity.get("email"),
        )
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Schedule storage temporarily unavailable.") from None
    return {"meetings": items}


@router.post("")
async def upsert_scheduled(request: Request, identity: dict = Depends(_verified_identity)):
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(400, "Invalid JSON payload.") from None
    if not isinstance(body, dict) or not body.get("id") or not body.get("roomId") or not body.get("title") or not body.get("dateTime"):
        raise HTTPException(400, "Missing required scheduled meeting fields.")
    if body.get("ownerUid") and body.get("ownerUid") != identity["uid"]:
        raise HTTPException(403, "Cannot modify another user's scheduled meeting.")

    existing = await run_in_threadpool(platform_store.get_scheduled_meeting, str(body["id"]))
    if existing and existing["ownerUid"] != identity["uid"]:
        raise HTTPException(403, "Cannot modify another user's scheduled meeting.")

    record = {**body, "ownerUid": identity["uid"]}
    try:
        saved = await run_in_threadpool(platform_store.upsert_scheduled_meeting, record)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Schedule storage temporarily unavailable.") from None
    return {"ok": True, "meeting": saved}


@router.delete("/{meeting_id}")
async def delete_scheduled(meeting_id: str, identity: dict = Depends(_verified_identity)):
    try:
        deleted = await run_in_threadpool(
            platform_store.delete_scheduled_meeting,
            meeting_id,
            identity["uid"],
        )
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Schedule storage temporarily unavailable.") from None
    if not deleted:
        raise HTTPException(404, "Meeting not found")
    return {"ok": True, "id": meeting_id}
