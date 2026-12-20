"""Privacy-minimal first-party analytics & error monitoring helpers.

Guarantees:
- Never stores raw IP addresses, emails, passwords, JWTs, cookies, or API keys.
- Never raises into primary authentication, meeting, recording, or API flows.
- Separates server-authoritative events from client-observable events so ordinary
  users cannot forge admin metrics like meetings created or recordings saved.
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
import sys
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from config import IS_PRODUCTION

ANALYTICS_ENV = "production" if IS_PRODUCTION else (os.getenv("ENVIRONMENT") or "development").strip().lower()[:32]

VALID_APPS = frozenset({"portal", "meeting", "collaboration", "assistant", "backend"})

CLIENT_EVENT_TYPES = frozenset({
    "page_view",
    "signup_success",
    "signup_failed",
    "login_success",
    "login_failed",
    "meeting_join_failed",
    "assistant_used",
    "collaboration_used",
    "recording_playback",
    "connection_failed",
})

SERVER_EVENT_TYPES = frozenset({
    "meeting_created",
    "meeting_join_success",
    "meeting_join_failed",
    "meeting_mode_normal",
    "meeting_mode_inclusive",
    "assistant_used",
    "collaboration_used",
    "recording_created",
    "recording_playback",
    "connection_failed",
})

ALL_EVENT_TYPES = CLIENT_EVENT_TYPES | SERVER_EVENT_TYPES

CLIENT_ERROR_CATEGORIES = frozenset({
    "js_exception",
    "unhandled_rejection",
    "api_failure",
    "auth_failure",
    "meeting_ui",
})

SERVER_ERROR_CATEGORIES = frozenset({
    "http_4xx",
    "http_5xx",
    "api_exception",
    "db_failure",
    "auth_failure",
    "recording_failure",
})

ALL_ERROR_CATEGORIES = CLIENT_ERROR_CATEGORIES | SERVER_ERROR_CATEGORIES

VALID_SEVERITIES = ("low", "medium", "high", "critical")

# Regex patterns stripped from error messages before persistence.
_BEARER_RE = re.compile(r"(?i)\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]+")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_SECRET_KV_RE = re.compile(
    r"""(?i)(["']?)\b(password|passwd|pwd|secret|api[_-]?key|token|cookie|authorization|set-cookie|client_secret|private_key)\b\1\s*[:=]\s*(["']?)[^\s,'";&}]+(\3)"""
)
_FIREBASE_API_KEY_RE = re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")
_URL_QUERY_RE = re.compile(r"(\?[A-Za-z0-9_=&%./:+~-]+)")
_LONG_TOKEN_RE = re.compile(r"\b[A-Fa-f0-9]{32,}\b|\b[A-Za-z0-9_-]{48,}\b")
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]+")
_UUID_OR_HEX_SEG_RE = re.compile(r"/[0-9a-fA-F]{12,}(?=/|$)|/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?=/|$)")
_NUM_SEG_RE = re.compile(r"/\d+(?=/|$)")
_ROOM_SEG_RE = re.compile(r"^(/room/)[^/]+")

_BOT_UA_RE = re.compile(
    r"(?i)(bot|crawler|spider|slurp|bingpreview|mediapartners|headlesschrome|lighthouse|"
    r"curl/|wget/|python-requests|python-urllib|httpx/|go-http-client|uptime|pingdom|"
    r"datadog|statuscake|monitor|scrapy|phantomjs|puppeteer|playwright)"
)

_SALT_LOCK = threading.Lock()
_EPHEMERAL_SALT = secrets.token_hex(16)
_WARNED_SALT_FALLBACK = False


def validate_analytics_config() -> dict[str, Any]:
    """Check analytics salt configuration and emit a one-time production warning if unstable."""
    global _WARNED_SALT_FALLBACK
    explicit = (os.getenv("ANALYTICS_HASH_SALT") or "").strip()
    media_secret = (os.getenv("LOCKER_MEDIA_TICKET_SECRET") or "").strip()
    if explicit:
        return {"salt_source": "ANALYTICS_HASH_SALT", "stable": True}
    if media_secret:
        if IS_PRODUCTION:
            with _SALT_LOCK:
                if not _WARNED_SALT_FALLBACK:
                    _WARNED_SALT_FALLBACK = True
                    print(
                        "[analytics] WARNING: ANALYTICS_HASH_SALT is not set in production; "
                        "reusing LOCKER_MEDIA_TICKET_SECRET as hash salt. Set a dedicated ANALYTICS_HASH_SALT.",
                        file=sys.stderr,
                    )
        return {"salt_source": "LOCKER_MEDIA_TICKET_SECRET", "stable": True}
    if IS_PRODUCTION:
        with _SALT_LOCK:
            if not _WARNED_SALT_FALLBACK:
                _WARNED_SALT_FALLBACK = True
                print(
                    "[analytics] ERROR: ANALYTICS_HASH_SALT is missing in production (and no "
                    "LOCKER_MEDIA_TICKET_SECRET fallback is set). Visitor/user hashes will reset "
                    "on every restart until ANALYTICS_HASH_SALT is configured.",
                    file=sys.stderr,
                )
        return {"salt_source": "ephemeral", "stable": False}
    return {"salt_source": "ephemeral-dev", "stable": False}


def _hash_salt() -> str:
    configured = (os.getenv("ANALYTICS_HASH_SALT") or "").strip()
    if configured:
        return configured
    validate_analytics_config()
    return os.getenv("LOCKER_MEDIA_TICKET_SECRET") or _EPHEMERAL_SALT


def hash_identifier(namespace: str, raw_value: Optional[str]) -> Optional[str]:
    if not raw_value or not isinstance(raw_value, str):
        return None
    cleaned = raw_value.strip()
    if not cleaned:
        return None
    digest = hashlib.sha256(f"{_hash_salt()}:{namespace}:{cleaned}".encode("utf-8")).hexdigest()
    return digest[:32]


def is_bot_user_agent(user_agent: str) -> bool:
    if not user_agent:
        return False
    return bool(_BOT_UA_RE.search(user_agent))


def sanitize_text(value: Any, max_len: int = 300) -> str:
    if value is None:
        return ""
    text = str(value)
    text = _CONTROL_RE.sub(" ", text)
    text = _JWT_RE.sub("[REDACTED_TOKEN]", text)
    text = _FIREBASE_API_KEY_RE.sub("[REDACTED_API_KEY]", text)
    text = _BEARER_RE.sub("[REDACTED_AUTH]", text)
    text = _SECRET_KV_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(1)}=[REDACTED]", text)
    text = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    text = _URL_QUERY_RE.sub("", text)
    text = _LONG_TOKEN_RE.sub("[REDACTED]", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:max_len]


def sanitize_path(raw: Any, max_len: int = 160) -> str:
    if not raw or not isinstance(raw, str):
        return "/"
    path = raw.strip()
    # Drop scheme/host if a full URL was sent.
    if "://" in path:
        try:
            from urllib.parse import urlsplit
            path = urlsplit(path).path or "/"
        except Exception:
            path = "/"
    path = path.split("?", 1)[0].split("#", 1)[0]
    path = _CONTROL_RE.sub("", path).strip()
    if not path.startswith("/"):
        path = "/" + path
    path = re.sub(r"/{2,}", "/", path)
    # Collapse high-cardinality IDs to keep paths grouped and free of room/invite IDs.
    path = _ROOM_SEG_RE.sub(r"\1:roomId", path)
    if path.startswith("/join/"):
        path = "/join/:roomId"
    elif path.startswith("/lobby/"):
        path = "/lobby/:roomId"
    elif path.startswith("/meeting/"):
        path = "/meeting/:id"
    elif path.startswith("/video/"):
        path = "/video/:file"
    path = _UUID_OR_HEX_SEG_RE.sub("/:id", path)
    path = _NUM_SEG_RE.sub("/:id", path)
    return path[:max_len] or "/"


def sanitize_error_code(raw: Any) -> Optional[str]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = re.sub(r"[^A-Za-z0-9_./:-]", "", raw.strip())[:64]
    return cleaned or None


def sanitize_feature(raw: Any) -> Optional[str]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = re.sub(r"[^a-z0-9_-]", "", raw.strip().lower())[:48]
    return cleaned or None


def classify_error_severity(category: str, http_status: Optional[int] = None) -> str:
    if category == "db_failure":
        return "critical"
    if http_status is not None:
        if http_status >= 500:
            return "critical" if category in ("api_exception", "recording_failure") else "high"
        if http_status in (401, 403, 429):
            return "medium"
        if http_status >= 400:
            return "low"
    if category in ("api_exception", "recording_failure"):
        return "high"
    if category in ("auth_failure", "js_exception", "unhandled_rejection", "meeting_ui"):
        return "medium"
    return "low"


def compute_error_fingerprint(
    *,
    category: str,
    app: str,
    endpoint: str,
    http_status: Optional[int],
    message: str,
) -> str:
    normalized_msg = _NUM_SEG_RE.sub("/:id", message.lower()[:140])
    basis = f"{category}|{app}|{endpoint}|{http_status or 0}|{normalized_msg}"
    return hashlib.sha256(basis.encode("utf-8")).hexdigest()[:24]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def resolve_date_range(
    range_key: str = "7d",
    start_str: str = "",
    end_str: str = "",
) -> tuple[datetime, datetime, str]:
    """Return inclusive UTC (start_dt, end_dt, normalized_range_key)."""
    now = utc_now()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    key = (range_key or "7d").strip().lower()

    if key == "today":
        return today_start, now, "today"
    if key == "30d":
        return today_start - timedelta(days=29), now, "30d"
    if key == "90d":
        return today_start - timedelta(days=89), now, "90d"
    if key == "custom" and start_str and end_str:
        try:
            start_dt = datetime.fromisoformat(start_str.strip().replace("Z", "+00:00"))
            end_dt = datetime.fromisoformat(end_str.strip().replace("Z", "+00:00"))
            if start_dt.tzinfo is None:
                start_dt = start_dt.replace(tzinfo=timezone.utc)
            if end_dt.tzinfo is None:
                end_dt = end_dt.replace(tzinfo=timezone.utc)
            if len(end_str.strip()) == 10:
                end_dt = end_dt.replace(hour=23, minute=59, second=59, microsecond=999999)
            if end_dt < start_dt:
                start_dt, end_dt = end_dt, start_dt
            if (end_dt - start_dt).days > 366:
                start_dt = end_dt - timedelta(days=366)
            return start_dt.astimezone(timezone.utc), end_dt.astimezone(timezone.utc), "custom"
        except ValueError:
            pass
    return today_start - timedelta(days=6), now, "7d"


class SlidingWindowRateLimiter:
    """Thread-safe in-memory rate limiter keyed by hashed client identity (no raw IPs)."""

    def __init__(self, max_events: int, window_seconds: int) -> None:
        self._max_events = max_events
        self._window = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._last_prune = 0.0

    def allow(self, raw_key: str) -> bool:
        key = hash_identifier("rl", raw_key) or "anon"
        now = time.monotonic()
        cutoff = now - self._window
        with self._lock:
            if now - self._last_prune > self._window * 2:
                stale = [k for k, q in self._buckets.items() if not q or q[-1] < cutoff]
                for k in stale:
                    self._buckets.pop(k, None)
                self._last_prune = now
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self._max_events:
                return False
            bucket.append(now)
            return True


event_rate_limiter = SlidingWindowRateLimiter(max_events=120, window_seconds=60)
error_rate_limiter = SlidingWindowRateLimiter(max_events=40, window_seconds=60)

# Small TTL cache for expensive dashboard aggregate queries.
_CACHE_LOCK = threading.Lock()
_QUERY_CACHE: dict[str, tuple[float, Any]] = {}


def get_cached(key: str, ttl_seconds: int = 30) -> Any:
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _QUERY_CACHE.get(key)
        if entry and entry[0] > now:
            return entry[1]
    return None


def set_cached(key: str, value: Any, ttl_seconds: int = 30) -> Any:
    now = time.monotonic()
    with _CACHE_LOCK:
        if len(_QUERY_CACHE) > 200:
            expired = [k for k, (exp, _) in _QUERY_CACHE.items() if exp <= now]
            for k in expired:
                _QUERY_CACHE.pop(k, None)
        _QUERY_CACHE[key] = (now + ttl_seconds, value)
    return value


def clear_analytics_cache() -> None:
    with _CACHE_LOCK:
        _QUERY_CACHE.clear()


# Firebase Auth user records (source of truth for registered users, cached 5 min).
_FB_CACHE_LOCK = threading.Lock()
_FB_USERS_CACHE: tuple[float, dict[str, Any]] | None = None


def get_firebase_user_metrics(start_dt: datetime, end_dt: datetime) -> dict[str, Any]:
    """Read real Firebase Auth user counts using Admin SDK (never fakes zeros when unavailable)."""
    from services.locker_auth import _has_adc, firebase_app

    now_mono = time.monotonic()
    with _FB_CACHE_LOCK:
        cached = _FB_USERS_CACHE
    if cached and cached[0] > now_mono:
        raw_timestamps = cached[1]["creation_timestamps_ms"]
        last_sign_in_ms = cached[1]["last_sign_in_ms"]
        total_users = cached[1]["total_users"]
    else:
        if not _has_adc():
            return {
                "available": False,
                "reason": "Firebase Admin service-account credentials are not configured on this backend.",
                "total_registered_users": None,
                "new_today": None,
                "new_this_week": None,
                "new_this_month": None,
                "new_in_range": None,
                "returning_in_range": None,
                "daily_signups": [],
            }
        try:
            from firebase_admin import auth as fb_auth

            app = firebase_app()
            creation_timestamps_ms: list[int] = []
            last_sign_in_ms: list[tuple[int, int]] = []
            page = fb_auth.list_users(app=app, max_results=1000)
            while page is not None:
                for user in page.users:
                    meta = getattr(user, "user_metadata", None)
                    created = getattr(meta, "creation_timestamp", None) if meta else None
                    signed_in = getattr(meta, "last_sign_in_timestamp", None) if meta else None
                    if isinstance(created, (int, float)) and created > 0:
                        creation_timestamps_ms.append(int(created))
                        if isinstance(signed_in, (int, float)) and signed_in > 0:
                            last_sign_in_ms.append((int(created), int(signed_in)))
                page = page.get_next_page()
            total_users = len(creation_timestamps_ms)
            snapshot = {
                "total_users": total_users,
                "creation_timestamps_ms": creation_timestamps_ms,
                "last_sign_in_ms": last_sign_in_ms,
            }
            with _FB_CACHE_LOCK:
                globals()["_FB_USERS_CACHE"] = (now_mono + 300, snapshot)
            raw_timestamps = creation_timestamps_ms
        except Exception as exc:
            return {
                "available": False,
                "reason": f"Could not query Firebase Auth ({type(exc).__name__}).",
                "total_registered_users": None,
                "new_today": None,
                "new_this_week": None,
                "new_this_month": None,
                "new_in_range": None,
                "returning_in_range": None,
                "daily_signups": [],
            }

    now = utc_now()
    today_ms = int(now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)
    week_ms = int((now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6)).timestamp() * 1000)
    month_ms = int((now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=29)).timestamp() * 1000)
    start_ms = int(start_dt.timestamp() * 1000)
    end_ms = int(end_dt.timestamp() * 1000)

    new_today = sum(1 for ts in raw_timestamps if ts >= today_ms)
    new_week = sum(1 for ts in raw_timestamps if ts >= week_ms)
    new_month = sum(1 for ts in raw_timestamps if ts >= month_ms)
    new_in_range = sum(1 for ts in raw_timestamps if start_ms <= ts <= end_ms)
    returning_in_range = sum(
        1 for created, signed_in in last_sign_in_ms
        if start_ms <= signed_in <= end_ms and created < start_ms
    )

    daily_map: dict[str, int] = {}
    for ts in raw_timestamps:
        if start_ms <= ts <= end_ms:
            day_key = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime("%Y-%m-%d")
            daily_map[day_key] = daily_map.get(day_key, 0) + 1

    return {
        "available": True,
        "reason": None,
        "total_registered_users": total_users,
        "new_today": new_today,
        "new_this_week": new_week,
        "new_this_month": new_month,
        "new_in_range": new_in_range,
        "returning_in_range": returning_in_range,
        "daily_signups": [{"date": d, "count": c} for d, c in sorted(daily_map.items())],
    }


def safe_record_event(
    *,
    event_type: str,
    app: str = "backend",
    page_path: Optional[str] = None,
    visitor_id_hash: Optional[str] = None,
    user_uid_hash: Optional[str] = None,
    session_id_hash: Optional[str] = None,
    feature: Optional[str] = None,
    outcome: str = "success",
    error_code: Optional[str] = None,
    is_bot: bool = False,
    event_id: Optional[str] = None,
) -> bool:
    """Fail-safe wrapper that never raises into application routes."""
    try:
        from models.platform_store import platform_store

        safe_event_id = (
            re.sub(r"[^A-Za-z0-9_-]", "", event_id)[:64]
            if isinstance(event_id, str) and event_id.strip()
            else f"ev-{secrets.token_hex(12)}"
        )
        return platform_store.record_analytics_event(
            event_id=safe_event_id,
            event_type=event_type,
            app=app if app in VALID_APPS else "backend",
            page_path=sanitize_path(page_path) if page_path else None,
            visitor_id_hash=visitor_id_hash,
            user_uid_hash=user_uid_hash,
            session_id_hash=session_id_hash,
            feature=sanitize_feature(feature),
            outcome="failure" if outcome == "failure" else "success",
            error_code=sanitize_error_code(error_code),
            environment=ANALYTICS_ENV,
            is_bot=bool(is_bot),
        )
    except Exception as exc:
        print(f"[analytics] Failed to record event {event_type}: {type(exc).__name__}", file=sys.stderr)
        return False


def safe_record_error(
    *,
    category: str,
    message: str,
    app: str = "backend",
    endpoint: Optional[str] = None,
    http_status: Optional[int] = None,
    feature: Optional[str] = None,
    correlation_id: Optional[str] = None,
    severity: Optional[str] = None,
    error_id: Optional[str] = None,
) -> bool:
    """Fail-safe wrapper; logs critical errors to stderr if persistent storage fails."""
    clean_category = category if category in ALL_ERROR_CATEGORIES else "api_exception"
    clean_app = app if app in VALID_APPS else "backend"
    clean_endpoint = sanitize_path(endpoint) if endpoint else "/"
    clean_message = sanitize_text(message, max_len=300) or "Unexpected error"
    clean_status = int(http_status) if isinstance(http_status, int) and 100 <= http_status <= 599 else None
    clean_severity = severity if severity in VALID_SEVERITIES else classify_error_severity(clean_category, clean_status)
    clean_corr = re.sub(r"[^A-Za-z0-9_.:-]", "", correlation_id)[:64] if correlation_id else None
    fingerprint = compute_error_fingerprint(
        category=clean_category,
        app=clean_app,
        endpoint=clean_endpoint,
        http_status=clean_status,
        message=clean_message,
    )
    safe_error_id = (
        re.sub(r"[^A-Za-z0-9_-]", "", error_id)[:64]
        if isinstance(error_id, str) and error_id.strip()
        else f"err-{secrets.token_hex(12)}"
    )
    try:
        from models.platform_store import platform_store

        return platform_store.record_monitoring_error(
            error_id=safe_error_id,
            category=clean_category,
            severity=clean_severity,
            message=clean_message,
            fingerprint=fingerprint,
            app=clean_app,
            endpoint=clean_endpoint,
            http_status=clean_status,
            environment=ANALYTICS_ENV,
            feature=sanitize_feature(feature),
            correlation_id=clean_corr,
        )
    except Exception as exc:
        print(
            f"[monitoring] DB write failed ({type(exc).__name__}) severity={clean_severity} "
            f"app={clean_app} category={clean_category} status={clean_status} "
            f"endpoint={clean_endpoint} corr={clean_corr} msg={clean_message}",
            file=sys.stderr,
        )
        return False
