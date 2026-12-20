"""Persistent feedback submission API backed by platform_store (PostgreSQL in prod / SQLite in dev)."""

import re
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from models.platform_store import (
    VALID_CATEGORIES,
    PlatformDatabaseUnavailableError,
    platform_store,
)
from services.locker_auth import bearer_token, verify_token

router = APIRouter()

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class FeedbackSubmission(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    category: Optional[str] = Field(default="general", max_length=40)
    message: str = Field(min_length=1, max_length=4000)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


def _normalize_category(value: Optional[str]) -> str:
    cat = (value or "general").strip().lower()
    return cat if cat in VALID_CATEGORIES else "general"


async def _optional_firebase_uid(request: Request) -> Optional[str]:
    if "authorization" not in request.headers:
        return None
    try:
        token = bearer_token(request)
        claims = await run_in_threadpool(verify_token, token)
        uid = claims.get("uid")
        return uid if isinstance(uid, str) and uid else None
    except Exception:
        # Anonymous public feedback must still succeed if a stale token is present.
        return None


@router.post("/feedback")
async def submit_feedback(payload: FeedbackSubmission, request: Request):
    if not EMAIL_RE.match(payload.email):
        raise HTTPException(400, "Please provide a valid email address.")

    category = _normalize_category(payload.category)
    idem_key = (
        payload.idempotency_key.strip()
        if isinstance(payload.idempotency_key, str) and payload.idempotency_key.strip()
        else None
    )
    user_uid = await _optional_firebase_uid(request)

    try:
        result = await run_in_threadpool(
            platform_store.create_feedback,
            name=payload.name,
            email=payload.email.lower(),
            category=category,
            message=payload.message,
            user_uid=user_uid,
            idempotency_key=idem_key,
        )
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Feedback storage is temporarily unavailable. Please try again.") from None

    return {
        "ok": True,
        "id": result["id"],
        "status": result["status"],
        "duplicate": bool(result["duplicate"]),
        "message": "Thank you for your feedback!",
    }
