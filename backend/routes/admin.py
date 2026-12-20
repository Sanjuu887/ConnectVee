"""Secure Admin authentication and Feedback Management API.

Admin accounts are completely separate from regular Firebase accounts and must be
provisioned via backend/scripts/provision_admin.py or one-time bootstrap env vars.
All session tokens are opaque random secrets stored strictly as SHA-256 hashes.
Backed by platform_store (Neon PostgreSQL in production, SQLite in local development).
"""

import os
import re
import secrets
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from models.db import hash_locker_password, verify_locker_password_hash
from models.platform_store import (
    VALID_CATEGORIES,
    VALID_STATUSES,
    PlatformDatabaseUnavailableError,
    hash_session_token,
    platform_store,
)

router = APIRouter(prefix="/admin")

ADMIN_SESSION_TTL_SECONDS = 12 * 3600
ADMIN_PASSWORD_MIN_LEN = 10
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# Lightweight in-memory login failure limiter (no external dependency required).
_LOGIN_WINDOW_SECONDS = 15 * 60
_LOGIN_MAX_ATTEMPTS = 8
_failed_attempts: dict[str, deque[float]] = defaultdict(deque)


def _check_login_rate_limit(key: str) -> None:
    now = time.time()
    bucket = _failed_attempts[key]
    while bucket and bucket[0] < now - _LOGIN_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= _LOGIN_MAX_ATTEMPTS:
        raise HTTPException(429, "Too many failed sign-in attempts. Please wait and try again.")


def _record_login_failure(key: str) -> None:
    _failed_attempts[key].append(time.time())


def _clear_login_failures(key: str) -> None:
    _failed_attempts.pop(key, None)


def provision_admin_user(email: str, name: str, password: str) -> dict:
    """Create or update an admin account securely using scrypt password hashing."""
    normalized_email = (email or "").strip().lower()
    if not EMAIL_RE.match(normalized_email):
        raise ValueError("Admin email must be a valid email address.")
    clean_name = (name or "").strip()[:100] or "ConnectVee Admin"
    if not isinstance(password, str) or len(password) < ADMIN_PASSWORD_MIN_LEN:
        raise ValueError(f"Admin password must be at least {ADMIN_PASSWORD_MIN_LEN} characters.")
    if len(password) > 128:
        raise ValueError("Admin password must be 128 characters or fewer.")

    pw_hash = hash_locker_password(password)
    return platform_store.upsert_admin_user(normalized_email, clean_name, pw_hash)


def bootstrap_admin_from_env() -> None:
    """Optional one-time bootstrap from environment variables when no admin exists yet."""
    email = (os.getenv("ADMIN_BOOTSTRAP_EMAIL") or "").strip().lower()
    password = os.getenv("ADMIN_BOOTSTRAP_PASSWORD") or ""
    name = (os.getenv("ADMIN_BOOTSTRAP_NAME") or "ConnectVee Admin").strip()
    if not email or not password:
        return
    if platform_store.count_admins() > 0:
        return
    try:
        provision_admin_user(email, name, password)
        print("[admin] Bootstrapped initial admin account from environment variables.")
    except ValueError as exc:
        print(f"[admin] Skipped admin bootstrap: {exc}")


def _extract_admin_bearer(request: Request) -> str:
    auth_header = request.headers.get("authorization", "")
    parts = auth_header.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(401, "Admin authentication required.")
    token = parts[1].strip()
    # Explicitly reject JWT-shaped Firebase tokens on admin routes.
    if "." in token or len(token) > 256:
        raise HTTPException(401, "Invalid admin session token.")
    return token


async def require_admin(request: Request) -> dict:
    token = _extract_admin_bearer(request)
    token_hash = hash_session_token(token)
    now = time.time()
    try:
        row = await run_in_threadpool(platform_store.get_admin_session, token_hash)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Admin authentication service is temporarily unavailable.") from None
    if not row or row["disabled"] or row["expires_at"] <= now or row["role"] != "admin":
        if row and row["expires_at"] <= now:
            try:
                await run_in_threadpool(platform_store.delete_admin_session, token_hash)
            except Exception:
                pass
        raise HTTPException(401, "Admin session expired or invalid. Please sign in again.")
    return {
        "admin_id": row["admin_id"],
        "email": row["email"],
        "name": row["name"],
        "role": row["role"],
        "expires_at": row["expires_at"],
        "token_hash": token_hash,
    }


class AdminLoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class UpdateFeedbackStatusBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    status: str = Field(min_length=1, max_length=32)


class AdminNoteBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(min_length=1, max_length=2000)


class AdminReplyBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=3000)
    send_email: bool = False


@router.post("/login")
async def admin_login(payload: AdminLoginBody, request: Request):
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    email = payload.email.lower()
    rate_key = f"{client_ip}:{email}"
    _check_login_rate_limit(rate_key)
    _check_login_rate_limit(f"ip:{client_ip}")

    try:
        user = await run_in_threadpool(platform_store.get_admin_by_email, email)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None

    if not user or user["disabled"] or user["role"] != "admin" or not verify_locker_password_hash(payload.password, user["password_hash"]):
        _record_login_failure(rate_key)
        _record_login_failure(f"ip:{client_ip}")
        raise HTTPException(401, "Invalid admin email or password.")

    _clear_login_failures(rate_key)
    await run_in_threadpool(platform_store.prune_expired_sessions)
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_session_token(raw_token)
    expires_at = time.time() + ADMIN_SESSION_TTL_SECONDS
    try:
        await run_in_threadpool(platform_store.create_admin_session, token_hash, user["admin_id"], expires_at)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Could not create admin session. Please retry.") from None
    return {
        "token": raw_token,
        "admin": {
            "admin_id": user["admin_id"],
            "email": user["email"],
            "name": user["name"],
            "role": user["role"],
        },
        "expires_at": expires_at,
    }


@router.get("/session")
async def admin_session(admin: dict = Depends(require_admin)):
    return {
        "admin": {
            "admin_id": admin["admin_id"],
            "email": admin["email"],
            "name": admin["name"],
            "role": admin["role"],
        },
        "expires_at": admin["expires_at"],
    }


@router.post("/logout")
async def admin_logout(admin: dict = Depends(require_admin)):
    try:
        await run_in_threadpool(platform_store.delete_admin_session, admin["token_hash"])
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Could not revoke session right now. Please retry.") from None
    return {"ok": True}


@router.get("/feedback/stats")
async def admin_feedback_stats(_admin: dict = Depends(require_admin)):
    try:
        return await run_in_threadpool(platform_store.get_feedback_stats)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None


@router.get("/feedback")
async def admin_list_feedback(
    q: str = Query(default="", max_length=120),
    status: str = Query(default="", max_length=32),
    category: str = Query(default="", max_length=40),
    sort: str = Query(default="newest", max_length=20),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=10, ge=1, le=50),
    _admin: dict = Depends(require_admin),
):
    clean_status = status.strip().lower()
    if clean_status and clean_status != "all" and clean_status not in VALID_STATUSES:
        raise HTTPException(400, "Invalid status filter.")

    clean_category = category.strip().lower()
    if clean_category and clean_category != "all" and clean_category not in VALID_CATEGORIES:
        raise HTTPException(400, "Invalid category filter.")

    try:
        return await run_in_threadpool(
            platform_store.list_feedback,
            q=q.strip(),
            status=clean_status,
            category=clean_category,
            sort=sort.strip().lower(),
            page=page,
            page_size=page_size,
        )
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None


@router.get("/feedback/{feedback_id}")
async def admin_feedback_detail(feedback_id: str, _admin: dict = Depends(require_admin)):
    try:
        detail = await run_in_threadpool(platform_store.get_feedback_detail, feedback_id)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
    if not detail:
        raise HTTPException(404, "Feedback not found.")
    return detail


@router.patch("/feedback/{feedback_id}")
async def admin_update_feedback_status(
    feedback_id: str,
    payload: UpdateFeedbackStatusBody,
    _admin: dict = Depends(require_admin),
):
    new_status = payload.status.strip().lower()
    if new_status not in VALID_STATUSES:
        raise HTTPException(400, f"Status must be one of: {', '.join(VALID_STATUSES)}.")
    try:
        updated = await run_in_threadpool(platform_store.update_feedback_status, feedback_id, new_status)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
    if not updated:
        raise HTTPException(404, "Feedback not found.")
    return {"ok": True, "id": feedback_id, "status": new_status}


@router.post("/feedback/{feedback_id}/notes")
async def admin_add_feedback_note(
    feedback_id: str,
    payload: AdminNoteBody,
    admin: dict = Depends(require_admin),
):
    try:
        note = await run_in_threadpool(platform_store.add_feedback_note, feedback_id, admin["email"], payload.content)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
    if not note:
        raise HTTPException(404, "Feedback not found.")
    return {"ok": True, "note": note}


@router.post("/feedback/{feedback_id}/replies")
async def admin_add_feedback_reply(
    feedback_id: str,
    payload: AdminReplyBody,
    admin: dict = Depends(require_admin),
):
    try:
        reply = await run_in_threadpool(platform_store.add_feedback_reply, feedback_id, admin["email"], payload.message, "recorded")
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
    if not reply:
        raise HTTPException(404, "Feedback not found.")
    return {"ok": True, "reply": reply}
