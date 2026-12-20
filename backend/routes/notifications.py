"""Persistent per-user notification read-state API backed by platform_store."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from models.platform_store import PlatformDatabaseUnavailableError, platform_store
from services.locker_auth import locker_uid

router = APIRouter(prefix="/notifications")


class MarkReadBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notification_ids: list[str] = Field(min_length=1, max_length=200)


def _clean_ids(raw_ids: list[str]) -> list[str]:
    seen = set()
    cleaned = []
    for item in raw_ids:
        if not isinstance(item, str):
            continue
        val = item.strip()[:128]
        if val and val not in seen:
            seen.add(val)
            cleaned.append(val)
    return cleaned


@router.get("/reads")
async def list_notification_reads(
    limit: int = Query(default=200, ge=1, le=500),
    uid: str = Depends(locker_uid),
):
    try:
        read_ids = await run_in_threadpool(platform_store.list_notification_reads, uid, limit)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Notification service is temporarily unavailable.") from None
    return {"read_ids": read_ids}


@router.post("/read")
async def mark_notifications_read(payload: MarkReadBody, uid: str = Depends(locker_uid)):
    ids = _clean_ids(payload.notification_ids)
    try:
        read_ids = await run_in_threadpool(platform_store.mark_notifications_read, uid, ids)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Could not save notification read state. Please retry.") from None
    return {"ok": True, "marked": len(ids), "read_ids": read_ids}


@router.post("/read-all")
async def mark_all_notifications_read(payload: MarkReadBody, uid: str = Depends(locker_uid)):
    return await mark_notifications_read(payload, uid)
