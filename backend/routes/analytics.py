"""First-party Analytics ingestion and Admin-only Analytics & Error Monitoring APIs.

Security & privacy design:
- Public ingestion endpoints (/analytics/event, /analytics/error) are strictly allowlisted,
  rate-limited using hashed client addresses (no raw IPs stored), sanitized server-side,
  and never accept server-authoritative admin metrics like meeting_created or recording_created.
- Admin traffic (requests carrying a valid admin Bearer session or targeting /admin paths)
  is excluded from visitor/user analytics.
- All read/query/cleanup endpoints under /admin/analytics/* strictly require `require_admin`.
"""

from __future__ import annotations

import secrets
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from models.platform_store import (
    PlatformDatabaseUnavailableError,
    hash_session_token,
    platform_store,
)
from routes.admin import require_admin
from services.analytics import (
    ALL_ERROR_CATEGORIES,
    CLIENT_ERROR_CATEGORIES,
    CLIENT_EVENT_TYPES,
    VALID_APPS,
    VALID_SEVERITIES,
    clear_analytics_cache,
    error_rate_limiter,
    event_rate_limiter,
    get_cached,
    get_firebase_user_metrics,
    hash_identifier,
    is_bot_user_agent,
    resolve_date_range,
    safe_record_error,
    safe_record_event,
    sanitize_path,
    set_cached,
)
from services.locker_auth import bearer_token, verify_token

public_router = APIRouter(prefix="/analytics")
admin_analytics_router = APIRouter(prefix="/admin/analytics")


def _client_rate_key(request: Request) -> str:
    # Only used in memory for rate limiting (hashed before storage in SlidingWindowRateLimiter).
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    host = request.client.host if request.client else "unknown"
    return forwarded or host or "unknown"


def _is_valid_admin_request(request: Request) -> bool:
    auth_header = request.headers.get("authorization", "")
    parts = auth_header.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return False
    token = parts[1].strip()
    if "." in token or len(token) > 256 or not token:
        return False
    try:
        row = platform_store.get_admin_session(hash_session_token(token))
        return bool(row and not row["disabled"] and row["expires_at"] > time.time() and row["role"] == "admin")
    except Exception:
        return False


def _optional_verified_uid_hash(request: Request) -> Optional[str]:
    """Derive user_uid_hash strictly from a verified Firebase ID token, never from request body."""
    auth_header = request.headers.get("authorization", "")
    parts = auth_header.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    if token.count(".") != 2:
        return None
    try:
        token = bearer_token(request)
        claims = verify_token(token)
        uid = claims.get("uid")
        return hash_identifier("uid", uid) if isinstance(uid, str) and uid else None
    except Exception:
        return None


class ClientEventBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    event_id: Optional[str] = Field(default=None, max_length=64)
    event_type: str = Field(min_length=2, max_length=40)
    app: str = Field(default="portal", max_length=24)
    page_path: Optional[str] = Field(default=None, max_length=200)
    visitor_id: Optional[str] = Field(default=None, max_length=128)
    session_id: Optional[str] = Field(default=None, max_length=128)
    feature: Optional[str] = Field(default=None, max_length=48)
    outcome: Optional[str] = Field(default="success", max_length=16)
    error_code: Optional[str] = Field(default=None, max_length=64)


class ClientErrorBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    error_id: Optional[str] = Field(default=None, max_length=64)
    category: str = Field(min_length=2, max_length=32)
    message: str = Field(min_length=1, max_length=600)
    app: str = Field(default="portal", max_length=24)
    endpoint: Optional[str] = Field(default=None, max_length=200)
    http_status: Optional[int] = Field(default=None, ge=100, le=599)
    feature: Optional[str] = Field(default=None, max_length=48)
    correlation_id: Optional[str] = Field(default=None, max_length=64)


@public_router.post("/event")
async def ingest_client_event(payload: ClientEventBody, request: Request):
    if not event_rate_limiter.allow(_client_rate_key(request)):
        raise HTTPException(429, "Too many analytics events.")

    event_type = payload.event_type.strip().lower()
    if event_type not in CLIENT_EVENT_TYPES:
        raise HTTPException(400, "Unsupported analytics event type.")

    app = payload.app.strip().lower()
    if app not in VALID_APPS:
        raise HTTPException(400, "Unsupported application identifier.")

    clean_path = sanitize_path(payload.page_path) if payload.page_path else "/"
    # Exclude admin dashboard traffic from normal user/website analytics.
    if clean_path.startswith("/admin"):
        return {"ok": True, "ignored": "admin_path"}
    if await run_in_threadpool(_is_valid_admin_request, request):
        return {"ok": True, "ignored": "admin_session"}

    is_bot = is_bot_user_agent(request.headers.get("user-agent", ""))
    visitor_hash = hash_identifier("vid", payload.visitor_id) if payload.visitor_id else None
    session_hash = hash_identifier("sid", payload.session_id) if payload.session_id else None
    uid_hash = await run_in_threadpool(_optional_verified_uid_hash, request)

    outcome = "failure" if event_type.endswith("_failed") or payload.outcome == "failure" else "success"
    stored = await run_in_threadpool(
        safe_record_event,
        event_id=payload.event_id,
        event_type=event_type,
        app=app,
        page_path=clean_path,
        visitor_id_hash=visitor_hash,
        user_uid_hash=uid_hash,
        session_id_hash=session_hash,
        feature=payload.feature,
        outcome=outcome,
        error_code=payload.error_code,
        is_bot=is_bot,
    )
    return {"ok": True, "stored": bool(stored), "bot": is_bot}


@public_router.post("/error")
async def ingest_client_error(payload: ClientErrorBody, request: Request):
    if not error_rate_limiter.allow(_client_rate_key(request)):
        raise HTTPException(429, "Too many error reports.")

    category = payload.category.strip().lower()
    if category not in CLIENT_ERROR_CATEGORIES:
        raise HTTPException(400, "Unsupported error category.")

    app = payload.app.strip().lower()
    if app not in VALID_APPS:
        raise HTTPException(400, "Unsupported application identifier.")

    corr = payload.correlation_id or request.headers.get("x-request-id") or f"req-{secrets.token_hex(6)}"
    stored = await run_in_threadpool(
        safe_record_error,
        error_id=payload.error_id,
        category=category,
        message=payload.message,
        app=app,
        endpoint=payload.endpoint or "/",
        http_status=payload.http_status,
        feature=payload.feature,
        correlation_id=corr,
    )
    return {"ok": True, "stored": bool(stored)}


async def _load_summary_bundle(range_key: str, start: str, end: str) -> dict:
    start_dt, end_dt, resolved_range = resolve_date_range(range_key, start, end)
    cache_key = f"summary:{resolved_range}:{start_dt.date().isoformat()}:{end_dt.date().isoformat()}"
    cached = get_cached(cache_key, ttl_seconds=30)
    if cached is not None:
        return cached
    try:
        summary = await run_in_threadpool(platform_store.get_analytics_summary, start_dt, end_dt)
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
    firebase_metrics = await run_in_threadpool(get_firebase_user_metrics, start_dt, end_dt)
    bundle = {
        "range": {
            "key": resolved_range,
            "start": start_dt.isoformat().replace("+00:00", "Z"),
            "end": end_dt.isoformat().replace("+00:00", "Z"),
        },
        "tracking_started_at": summary["tracking_started_at"],
        "website": summary["website"],
        "users": {
            **summary["users"],
            "firebase": firebase_metrics,
        },
        "meetings": summary["meetings"],
        "errors": summary["errors"],
        "trends": summary["trends"],
        "storage": summary["storage"],
    }
    return set_cached(cache_key, bundle, ttl_seconds=30)


@admin_analytics_router.get("/overview")
async def analytics_overview(
    range_key: str = Query(default="7d", alias="range", max_length=16),
    start: str = Query(default="", max_length=40),
    end: str = Query(default="", max_length=40),
    _admin: dict = Depends(require_admin),
):
    return await _load_summary_bundle(range_key, start, end)


@admin_analytics_router.get("/website")
async def analytics_website(
    range_key: str = Query(default="7d", alias="range", max_length=16),
    start: str = Query(default="", max_length=40),
    end: str = Query(default="", max_length=40),
    _admin: dict = Depends(require_admin),
):
    bundle = await _load_summary_bundle(range_key, start, end)
    return {
        "range": bundle["range"],
        "tracking_started_at": bundle["tracking_started_at"],
        "website": bundle["website"],
        "trends": [
            {"date": t["date"], "visitors": t["visitors"], "page_views": t["page_views"]}
            for t in bundle["trends"]
        ],
    }


@admin_analytics_router.get("/users")
async def analytics_users(
    range_key: str = Query(default="7d", alias="range", max_length=16),
    start: str = Query(default="", max_length=40),
    end: str = Query(default="", max_length=40),
    _admin: dict = Depends(require_admin),
):
    bundle = await _load_summary_bundle(range_key, start, end)
    return {
        "range": bundle["range"],
        "tracking_started_at": bundle["tracking_started_at"],
        "users": bundle["users"],
        "trends": [
            {
                "date": t["date"],
                "signups": t["signups"],
                "failed_signups": t["failed_signups"],
                "active_users": t["active_users"],
            }
            for t in bundle["trends"]
        ],
    }


@admin_analytics_router.get("/meetings")
async def analytics_meetings(
    range_key: str = Query(default="7d", alias="range", max_length=16),
    start: str = Query(default="", max_length=40),
    end: str = Query(default="", max_length=40),
    _admin: dict = Depends(require_admin),
):
    bundle = await _load_summary_bundle(range_key, start, end)
    return {
        "range": bundle["range"],
        "tracking_started_at": bundle["tracking_started_at"],
        "meetings": bundle["meetings"],
        "trends": [
            {
                "date": t["date"],
                "meetings_created": t["meetings_created"],
                "meeting_joins": t["meeting_joins"],
            }
            for t in bundle["trends"]
        ],
    }


@admin_analytics_router.get("/errors")
async def analytics_errors(
    range_key: str = Query(default="7d", alias="range", max_length=16),
    start: str = Query(default="", max_length=40),
    end: str = Query(default="", max_length=40),
    severity: str = Query(default="all", max_length=16),
    category: str = Query(default="all", max_length=32),
    app: str = Query(default="all", max_length=24),
    q: str = Query(default="", max_length=120),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: dict = Depends(require_admin),
):
    clean_severity = severity.strip().lower()
    if clean_severity and clean_severity != "all" and clean_severity not in VALID_SEVERITIES:
        raise HTTPException(400, "Invalid severity filter.")
    clean_category = category.strip().lower()
    if clean_category and clean_category != "all" and clean_category not in ALL_ERROR_CATEGORIES:
        raise HTTPException(400, "Invalid category filter.")
    clean_app = app.strip().lower()
    if clean_app and clean_app != "all" and clean_app not in VALID_APPS:
        raise HTTPException(400, "Invalid app filter.")

    start_dt, end_dt, resolved_range = resolve_date_range(range_key, start, end)
    bundle = await _load_summary_bundle(range_key, start, end)
    try:
        listing = await run_in_threadpool(
            platform_store.list_monitoring_errors,
            start_dt=start_dt,
            end_dt=end_dt,
            severity=clean_severity,
            category=clean_category,
            app=clean_app,
            q=q.strip(),
            page=page,
            page_size=page_size,
        )
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None

    return {
        "range": {"key": resolved_range, "start": bundle["range"]["start"], "end": bundle["range"]["end"]},
        "tracking_started_at": bundle["tracking_started_at"],
        "summary": bundle["errors"],
        "trends": [{"date": t["date"], "errors": t["errors"]} for t in bundle["trends"]],
        **listing,
    }


class CleanupBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_days: int = Field(default=180, ge=7, le=730)
    error_days: int = Field(default=90, ge=7, le=365)


@admin_analytics_router.post("/cleanup")
async def analytics_cleanup(
    payload: CleanupBody,
    _admin: dict = Depends(require_admin),
):
    try:
        result = await run_in_threadpool(
            platform_store.prune_analytics_data,
            event_days=payload.event_days,
            error_days=payload.error_days,
        )
        clear_analytics_cache()
        return {"ok": True, **result}
    except PlatformDatabaseUnavailableError:
        raise HTTPException(503, "Database temporarily unavailable. Please retry.") from None
