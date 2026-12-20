"""Integration tests for ConnectVee Admin Analytics & Error Monitoring."""

from __future__ import annotations

import os
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def _run_suite() -> None:
    from datetime import datetime, timedelta, timezone
    from unittest.mock import patch

    from fastapi.testclient import TestClient

    from main import app
    from models.platform_store import platform_store
    from routes.admin import provision_admin_user
    from services.analytics import (
        clear_analytics_cache,
        error_rate_limiter,
        event_rate_limiter,
        sanitize_path,
        sanitize_text,
    )

    def fake_verify(token):
        if token == "user.a.jwt":
            return {"uid": "uid-user-a", "name": "User A", "email": "a@example.com", "email_verified": True}
        if token == "user.b.jwt":
            return {"uid": "uid-user-b", "name": "User B", "email": "b@example.com", "email_verified": True}
        from fastapi import HTTPException
        raise HTTPException(401, "Invalid token")

    # 1. Sanitization checks (no secrets, JWTs, emails, query strings)
    dirty = (
        'Error Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.xyz789 '
        'password=SuperSecret123 {"password": "JsonPassword99", "token": "JsonTok11"} '
        'api_key=sk-test-999999999999 AIzaSy123456789012345678901234567890123 '
        'for user alice@example.com at /join/abc123?token=secret123'
    )
    cleaned = sanitize_text(dirty)
    assert "SuperSecret123" not in cleaned
    assert "JsonPassword99" not in cleaned
    assert "JsonTok11" not in cleaned
    assert "AIzaSy123456789012345678901234567890123" not in cleaned
    assert "[REDACTED_API_KEY]" in cleaned
    assert "sk-test-999999999999" not in cleaned
    assert "alice@example.com" not in cleaned
    assert "token=secret123" not in cleaned
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned
    assert sanitize_path("/join/room999?invite=secret&uname=Bob") == "/join/:roomId"
    assert sanitize_path("/lobby/abc123?mode=inclusive") == "/lobby/:roomId"
    assert sanitize_path("/room/abc123/request-join") == "/room/:roomId/request-join"

    # Salt validation checks (production warning when unset, stable when configured)
    from services import analytics as analytics_svc
    with patch.object(analytics_svc, "IS_PRODUCTION", True), patch.object(analytics_svc, "_WARNED_SALT_FALLBACK", False):
        prev_salt = os.environ.pop("ANALYTICS_HASH_SALT", None)
        prev_media = os.environ.pop("LOCKER_MEDIA_TICKET_SECRET", None)
        try:
            assert analytics_svc.validate_analytics_config() == {"salt_source": "ephemeral", "stable": False}
            os.environ["ANALYTICS_HASH_SALT"] = "test-stable-salt-value-123456"
            assert analytics_svc.validate_analytics_config() == {"salt_source": "ANALYTICS_HASH_SALT", "stable": True}
        finally:
            if prev_salt is not None:
                os.environ["ANALYTICS_HASH_SALT"] = prev_salt
            else:
                os.environ.pop("ANALYTICS_HASH_SALT", None)
            if prev_media is not None:
                os.environ["LOCKER_MEDIA_TICKET_SECRET"] = prev_media
    print("PASS sanitization strips secrets, JSON keys, Firebase API keys, JWTs, emails, and query params")

    with TestClient(app) as client:
        # 2. Provision admin & log in
        provision_admin_user("admin@connectvee.test", "Test Admin", "StrongAdminPass!42")
        login_res = client.post(
            "/admin/login",
            json={"email": "admin@connectvee.test", "password": "StrongAdminPass!42"},
        )
        assert login_res.status_code == 200, login_res.text
        admin_headers = {"Authorization": f"Bearer {login_res.json()['token']}"}

        # 3. Unauthorized access rejected on all /admin/analytics/* endpoints
        for route in (
            "/admin/analytics/overview",
            "/admin/analytics/website",
            "/admin/analytics/users",
            "/admin/analytics/meetings",
            "/admin/analytics/errors",
        ):
            assert client.get(route).status_code == 401
            assert client.get(route, headers={"Authorization": "Bearer invalid"}).status_code == 401
            assert client.get(route, headers={"Authorization": "Bearer header.payload.sig"}).status_code == 401
        assert client.post("/admin/analytics/cleanup", json={}).status_code == 401
        print("PASS unauthorized and Firebase-shaped tokens rejected on admin analytics endpoints")

        # 4. Prevent clients from forging server-authoritative admin metrics
        for forged in ("meeting_created", "recording_created", "meeting_mode_inclusive", "meeting_join_success"):
            r = client.post("/analytics/event", json={"event_type": forged, "app": "portal"})
            assert r.status_code == 400, f"Expected 400 for forged {forged}, got {r.status_code}"
        print("PASS client forgery of server-authoritative metrics rejected")

        # 5. Visitor tracking, deduplication, bot exclusion & admin exclusion
        pv1 = client.post(
            "/analytics/event",
            json={
                "event_id": "pv-dedupe-1",
                "event_type": "page_view",
                "app": "portal",
                "page_path": "/signin?redirect=meeting&room=secret",
                "visitor_id": "visitor-1",
                "session_id": "sess-1",
            },
            headers={"User-Agent": "Mozilla/5.0 ConnectVeeTest"},
        )
        assert pv1.status_code == 200 and pv1.json()["stored"] is True
        pv_dup = client.post(
            "/analytics/event",
            json={
                "event_id": "pv-dedupe-1",
                "event_type": "page_view",
                "app": "portal",
                "page_path": "/signin",
                "visitor_id": "visitor-1",
                "session_id": "sess-1",
            },
            headers={"User-Agent": "Mozilla/5.0 ConnectVeeTest"},
        )
        assert pv_dup.status_code == 200 and pv_dup.json()["stored"] is False

        # Bot traffic marked and excluded from visitor totals
        bot_ev = client.post(
            "/analytics/event",
            json={"event_type": "page_view", "app": "portal", "page_path": "/", "visitor_id": "bot-1"},
            headers={"User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)"},
        )
        assert bot_ev.status_code == 200 and bot_ev.json()["bot"] is True

        # Admin route and admin session excluded
        adm_path = client.post(
            "/analytics/event",
            json={"event_type": "page_view", "app": "portal", "page_path": "/admin", "visitor_id": "adm-v"},
        )
        assert adm_path.status_code == 200 and adm_path.json().get("ignored") == "admin_path"
        adm_sess = client.post(
            "/analytics/event",
            json={"event_type": "page_view", "app": "portal", "page_path": "/", "visitor_id": "adm-v"},
            headers=admin_headers,
        )
        assert adm_sess.status_code == 200 and adm_sess.json().get("ignored") == "admin_session"
        print("PASS page view deduplication, bot exclusion, and admin exclusion")

        # 6. Signup, login, and returning user / DAU / WAU / MAU calculation
        with patch("routes.analytics.verify_token", side_effect=fake_verify):
            assert client.post(
                "/analytics/event",
                json={"event_type": "signup_success", "app": "portal", "page_path": "/signup", "visitor_id": "visitor-1"},
                headers={"Authorization": "Bearer user.a.jwt", "User-Agent": "Mozilla/5.0"},
            ).status_code == 200
            assert client.post(
                "/analytics/event",
                json={"event_type": "signup_failed", "app": "portal", "page_path": "/signup", "visitor_id": "visitor-2", "error_code": "auth/email-already-in-use"},
                headers={"User-Agent": "Mozilla/5.0"},
            ).status_code == 200
            assert client.post(
                "/analytics/event",
                json={"event_type": "login_success", "app": "portal", "page_path": "/signin", "visitor_id": "visitor-1"},
                headers={"Authorization": "Bearer user.a.jwt", "User-Agent": "Mozilla/5.0"},
            ).status_code == 200
            assert client.post(
                "/analytics/event",
                json={"event_type": "login_failed", "app": "portal", "page_path": "/signin", "visitor_id": "visitor-3", "error_code": "auth/wrong-password"},
                headers={"User-Agent": "Mozilla/5.0"},
            ).status_code == 200

        # Insert historical events directly to verify DAU vs WAU vs MAU & returning users
        now = datetime.now(timezone.utc)
        platform_store.record_analytics_event(
            event_id="hist-10d-u",
            event_type="login_success",
            app="portal",
            page_path="/signin",
            visitor_id_hash="v-hist",
            user_uid_hash="u-hist-10d",
            created_at=now - timedelta(days=10),
        )
        platform_store.record_analytics_event(
            event_id="hist-3d-u",
            event_type="login_success",
            app="portal",
            page_path="/signin",
            visitor_id_hash="v-3d",
            user_uid_hash="u-hist-3d",
            created_at=now - timedelta(days=3),
        )
        platform_store.record_analytics_event(
            event_id="hist-old-ret",
            event_type="page_view",
            app="portal",
            page_path="/",
            visitor_id_hash="v-ret",
            user_uid_hash="u-ret",
            created_at=now - timedelta(days=40),
        )
        platform_store.record_analytics_event(
            event_id="hist-now-ret",
            event_type="page_view",
            app="portal",
            page_path="/dashboard",
            visitor_id_hash="v-ret",
            user_uid_hash="u-ret",
            created_at=now,
        )

        # 7. Server-authoritative meeting activity via middleware
        with patch("routes.rooms.verify_token", side_effect=fake_verify):
            cr = client.post(
                "/create-room",
                headers={"Authorization": "Bearer user.a.jwt"},
                json={"meeting_name": "Analytics Check"},
            )
            assert cr.status_code == 200
            room_id = cr.json()["room_id"]
            st = client.post(f"/room/{room_id}/signaling-ticket", headers={"Authorization": "Bearer user.a.jwt"})
            assert st.status_code == 200
            # Unauthenticated request-join triggers meeting_join_failed + auth_failure
            fj = client.post(f"/room/{room_id}/request-join", json={"user_name": "Anon"})
            assert fj.status_code == 401

        # 8. Frontend sanitized error ingestion & grouping
        for i in range(2):
            er = client.post(
                "/analytics/error",
                json={
                    "category": "js_exception",
                    "app": "meeting",
                    "endpoint": "/join/room123?token=secret",
                    "message": "TypeError failed for bob@example.com token=abc12345",
                    "feature": "meeting",
                },
            )
            assert er.status_code == 200

        clear_analytics_cache()
        ov_7d = client.get("/admin/analytics/overview?range=7d", headers=admin_headers)
        assert ov_7d.status_code == 200, ov_7d.text
        data_7d = ov_7d.json()
        assert data_7d["tracking_started_at"]
        assert data_7d["website"]["total_page_views"] == 2  # pv1 + hist-now-ret (dedup + bot + admin excluded)
        assert data_7d["website"]["bot_events_excluded"] == 1
        assert data_7d["website"]["returning_visitors"] == 1
        assert data_7d["users"]["signup_success"] == 1
        assert data_7d["users"]["signup_failed"] == 1
        assert data_7d["users"]["login_success"] == 2  # today + 3d ago
        assert data_7d["users"]["login_failed"] == 1
        assert data_7d["users"]["dau"] == 2  # user.a + u-ret
        assert data_7d["users"]["wau"] == 3  # + u-hist-3d
        assert data_7d["users"]["mau"] == 4  # + u-hist-10d
        assert data_7d["users"]["returning_users"] == 1
        assert data_7d["meetings"]["meetings_created"] == 1
        assert data_7d["meetings"]["successful_joins"] == 1
        assert data_7d["meetings"]["failed_joins"] == 1

        # Date range filtering: 30d includes 10d-old login
        ov_30d = client.get("/admin/analytics/overview?range=30d", headers=admin_headers)
        assert ov_30d.status_code == 200
        assert ov_30d.json()["users"]["login_success"] == 3

        # Custom date range & sub-endpoints
        start_str = (now - timedelta(days=1)).strftime("%Y-%m-%d")
        end_str = now.strftime("%Y-%m-%d")
        assert client.get(f"/admin/analytics/website?range=custom&start={start_str}&end={end_str}", headers=admin_headers).status_code == 200
        assert client.get("/admin/analytics/users?range=today", headers=admin_headers).status_code == 200
        assert client.get("/admin/analytics/meetings?range=90d", headers=admin_headers).status_code == 200

        # Error list, top recurring grouping & sanitization verification
        errs = client.get("/admin/analytics/errors?range=7d&app=meeting", headers=admin_headers)
        assert errs.status_code == 200
        err_json = errs.json()
        assert err_json["total"] == 2
        assert "bob@example.com" not in err_json["items"][0]["message"]
        assert "abc12345" not in err_json["items"][0]["message"]
        assert err_json["items"][0]["endpoint"] == "/join/:roomId"
        assert any(g["count"] == 2 and g["app"] == "meeting" for g in err_json["top_errors"])
        print("PASS DAU/WAU/MAU, returning users, meeting activity, date filters, and error monitoring")

        # 9. Retention cleanup removes expired records while preserving recent ones
        old_ev_id = "ancient-ev-1"
        platform_store.record_analytics_event(
            event_id=old_ev_id,
            event_type="page_view",
            app="portal",
            page_path="/",
            created_at=now - timedelta(days=200),
        )
        platform_store.record_monitoring_error(
            error_id="ancient-err-1",
            category="http_5xx",
            severity="high",
            message="Old failure",
            fingerprint="fp-old",
            app="backend",
            endpoint="/api",
            created_at=now - timedelta(days=120),
        )
        cleanup = client.post("/admin/analytics/cleanup", headers=admin_headers, json={"event_days": 180, "error_days": 90})
        assert cleanup.status_code == 200
        assert cleanup.json()["events_deleted"] == 1
        assert cleanup.json()["errors_deleted"] == 1
        print("PASS retention cleanup prunes expired analytics and error rows")

        # 10. Fail-safe: analytics DB failure never raises into core app flows
        from services.analytics import safe_record_error, safe_record_event
        with patch.object(platform_store, "record_analytics_event", side_effect=RuntimeError("boom")):
            assert safe_record_event(event_type="page_view", app="portal", page_path="/") is False
        with patch.object(platform_store, "record_monitoring_error", side_effect=RuntimeError("boom")):
            assert safe_record_error(category="api_exception", message="boom", app="backend", endpoint="/test") is False
        # Core /health still works seamlessly
        assert client.get("/health").status_code == 200
        print("PASS analytics DB failures never break primary application")

        # 11. Verify reversible rollback SQL removes only analytics tables
        rollback_sql = (Path(__file__).resolve().parent / "migrate_analytics_down.sql").read_text(encoding="utf-8")
        with sqlite3.connect(":memory:") as tmp:
            tmp.executescript(
                """
                CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY);
                INSERT INTO schema_migrations VALUES (2), (3);
                CREATE TABLE feedback (id TEXT PRIMARY KEY);
                CREATE TABLE analytics_meta (key TEXT PRIMARY KEY);
                CREATE TABLE analytics_events (event_id TEXT PRIMARY KEY);
                CREATE TABLE monitoring_errors (error_id TEXT PRIMARY KEY);
                """
            )
            tmp.executescript(rollback_sql)
            tables = {r[0] for r in tmp.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            assert "feedback" in tables
            assert "analytics_meta" not in tables
            assert "analytics_events" not in tables
            assert "monitoring_errors" not in tables
            versions = [r[0] for r in tmp.execute("SELECT version FROM schema_migrations").fetchall()]
            assert versions == [2]
        print("PASS reversible rollback migration drops only analytics tables")


def main() -> None:
    repo = Path(__file__).resolve().parents[2]
    with TemporaryDirectory(prefix=".analytics-test-", dir=Path(__file__).resolve().parent) as tmp:
        backend = Path(tmp) / "backend"
        shutil.copytree(repo / "backend", backend, ignore=shutil.ignore_patterns("__pycache__", ".env", "*.db", "uploads"))
        shutil.copy(Path(__file__), backend / "test_analytics_monitoring.py")
        shutil.copy(repo / "backend" / "scripts" / "migrate_analytics_down.sql", backend / "migrate_analytics_down.sql")
        subprocess.run(
            [sys.executable, "-B", "-u", "-c", "from test_analytics_monitoring import _run_suite; _run_suite()"],
            cwd=backend,
            env={**os.environ, "DATABASE_URL": "", "ENVIRONMENT": "development", "GROQ_API_KEY": ""},
            check=True,
            timeout=60,
        )


if __name__ == "__main__":
    main()
