"""Shared UTC aggregation helpers for ConnectVee Analytics & Monitoring."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any


def parse_utc_dt(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    raw = str(value).strip()
    if not raw:
        return None
    if "T" not in raw and len(raw) == 19 and raw[10] == " ":
        raw = raw.replace(" ", "T") + "Z"
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def iso_utc(value: Any) -> str | None:
    dt = parse_utc_dt(value)
    return dt.isoformat().replace("+00:00", "Z") if dt else None


def sqlite_utc_ts(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def build_day_series(start_dt: datetime, end_dt: datetime) -> list[str]:
    start_day = start_dt.astimezone(timezone.utc).date()
    end_day = end_dt.astimezone(timezone.utc).date()
    days: list[str] = []
    cur = start_day
    while cur <= end_day and len(days) <= 370:
        days.append(cur.isoformat())
        cur += timedelta(days=1)
    return days


def compute_analytics_aggregates(
    *,
    events_in_range: list[tuple],
    prior_visitors: set[str],
    prior_users: set[str],
    active_users_1d: set[str],
    active_users_7d: set[str],
    active_users_30d: set[str],
    visitors_1d: set[str],
    visitors_7d: set[str],
    visitors_30d: set[str],
    errors_in_range: list[tuple],
    start_dt: datetime,
    end_dt: datetime,
    bot_events_excluded: int = 0,
) -> dict[str, Any]:
    """
    Each event tuple: (event_type, app, page_path, visitor_id_hash, user_uid_hash, feature, outcome, created_at)
    Each error tuple: (category, severity, app, created_at)
    """
    day_keys = build_day_series(start_dt, end_dt)
    daily_visitors: dict[str, set[str]] = {d: set() for d in day_keys}
    daily_page_views: dict[str, int] = {d: 0 for d in day_keys}
    daily_signups: dict[str, int] = {d: 0 for d in day_keys}
    daily_failed_signups: dict[str, int] = {d: 0 for d in day_keys}
    daily_active_users: dict[str, set[str]] = {d: set() for d in day_keys}
    daily_meetings: dict[str, int] = {d: 0 for d in day_keys}
    daily_joins: dict[str, int] = {d: 0 for d in day_keys}
    daily_errors: dict[str, int] = {d: 0 for d in day_keys}

    unique_visitors: set[str] = set()
    active_users_in_range: set[str] = set()
    page_counter: Counter[tuple[str, str]] = Counter()
    event_counts: Counter[str] = Counter()
    mode_counts = {"normal": 0, "inclusive": 0}
    meeting_participants: set[str] = set()
    visitors_who_signed_up: set[str] = set()

    for (
        event_type,
        app,
        page_path,
        visitor_hash,
        user_hash,
        _feature,
        _outcome,
        created_at,
    ) in events_in_range:
        dt = parse_utc_dt(created_at)
        day_key = dt.strftime("%Y-%m-%d") if dt else None
        event_counts[event_type] += 1

        if visitor_hash:
            unique_visitors.add(visitor_hash)
            if day_key and day_key in daily_visitors:
                daily_visitors[day_key].add(visitor_hash)

        if user_hash:
            active_users_in_range.add(user_hash)
            if day_key and day_key in daily_active_users:
                daily_active_users[day_key].add(user_hash)

        if event_type == "page_view":
            if day_key and day_key in daily_page_views:
                daily_page_views[day_key] += 1
            if page_path:
                page_counter[(app or "portal", page_path)] += 1
        elif event_type == "signup_success":
            if day_key and day_key in daily_signups:
                daily_signups[day_key] += 1
            if visitor_hash:
                visitors_who_signed_up.add(visitor_hash)
        elif event_type == "signup_failed":
            if day_key and day_key in daily_failed_signups:
                daily_failed_signups[day_key] += 1
        elif event_type == "meeting_created":
            if day_key and day_key in daily_meetings:
                daily_meetings[day_key] += 1
        elif event_type == "meeting_join_success":
            if day_key and day_key in daily_joins:
                daily_joins[day_key] += 1
            if user_hash:
                meeting_participants.add(user_hash)
            elif visitor_hash:
                meeting_participants.add(visitor_hash)
        elif event_type == "meeting_mode_normal":
            mode_counts["normal"] += 1
        elif event_type == "meeting_mode_inclusive":
            mode_counts["inclusive"] += 1

    returning_visitors = len(unique_visitors & prior_visitors)
    new_visitors = max(0, len(unique_visitors) - returning_visitors)
    returning_users = len(active_users_in_range & prior_users)

    conversion_rate = (
        round((len(visitors_who_signed_up) / len(unique_visitors)) * 100, 2)
        if unique_visitors and visitors_who_signed_up
        else (
            round((event_counts["signup_success"] / len(unique_visitors)) * 100, 2)
            if unique_visitors and event_counts["signup_success"]
            else 0.0
        )
    )

    severity_counts = {"low": 0, "medium": 0, "high": 0, "critical": 0}
    category_counts: Counter[str] = Counter()
    app_error_counts: Counter[str] = Counter()
    for category, severity, app, created_at in errors_in_range:
        dt = parse_utc_dt(created_at)
        day_key = dt.strftime("%Y-%m-%d") if dt else None
        if day_key and day_key in daily_errors:
            daily_errors[day_key] += 1
        if severity in severity_counts:
            severity_counts[severity] += 1
        category_counts[category] += 1
        app_error_counts[app] += 1

    top_pages = [
        {"app": app, "path": path, "views": count}
        for (app, path), count in page_counter.most_common(10)
    ]

    trends = [
        {
            "date": d,
            "visitors": len(daily_visitors[d]),
            "page_views": daily_page_views[d],
            "signups": daily_signups[d],
            "failed_signups": daily_failed_signups[d],
            "active_users": len(daily_active_users[d]),
            "meetings_created": daily_meetings[d],
            "meeting_joins": daily_joins[d],
            "errors": daily_errors[d],
        }
        for d in day_keys
    ]

    return {
        "website": {
            "unique_visitors": len(unique_visitors),
            "total_page_views": int(event_counts["page_view"]),
            "daily_visitors": len(visitors_1d),
            "weekly_visitors": len(visitors_7d),
            "monthly_visitors": len(visitors_30d),
            "new_visitors": new_visitors,
            "returning_visitors": returning_visitors,
            "visitor_to_signup_rate": min(100.0, conversion_rate),
            "bot_events_excluded": int(bot_events_excluded),
            "top_pages": top_pages,
        },
        "users": {
            "signup_success": int(event_counts["signup_success"]),
            "signup_failed": int(event_counts["signup_failed"]),
            "login_success": int(event_counts["login_success"]),
            "login_failed": int(event_counts["login_failed"]),
            "dau": len(active_users_1d),
            "wau": len(active_users_7d),
            "mau": len(active_users_30d),
            "active_in_range": len(active_users_in_range),
            "returning_users": returning_users,
        },
        "meetings": {
            "meetings_created": int(event_counts["meeting_created"]),
            "successful_joins": int(event_counts["meeting_join_success"]),
            "failed_joins": int(event_counts["meeting_join_failed"]),
            "unique_participants": len(meeting_participants),
            "normal_mode_usage": mode_counts["normal"],
            "inclusive_mode_usage": mode_counts["inclusive"],
            "assistant_usage": int(event_counts["assistant_used"]),
            "collaboration_usage": int(event_counts["collaboration_used"]),
            "recordings_created": int(event_counts["recording_created"]),
            "recording_playbacks": int(event_counts["recording_playback"]),
            "connection_failures": int(event_counts["connection_failed"]),
        },
        "errors": {
            "total": len(errors_in_range),
            "by_severity": severity_counts,
            "by_category": dict(category_counts.most_common(12)),
            "by_app": dict(app_error_counts.most_common(10)),
        },
        "trends": trends,
    }
