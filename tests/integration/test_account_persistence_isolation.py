"""Two-account persistence and isolation integration test.

Uses a temporary BACKEND_DATA_DIR (fresh SQLite DB + uploads folder) so production
and local development data are never modified.
"""
import importlib
import os
import sqlite3
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

USER_A = "uid-account-alpha-test"
USER_B = "uid-account-bravo-test"
TOKENS = {
    "token-a": {"uid": USER_A, "name": "Alice", "email": "alice@example.com"},
    "token-b": {"uid": USER_B, "name": "Bob", "email": "bob@example.com"},
}


def _fake_verify_token(token: str):
    if token not in TOKENS:
        from fastapi import HTTPException
        raise HTTPException(401, "Invalid Firebase token")
    return TOKENS[token]


def _hdr(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _seed_meeting(conn, uploads_dir: Path, owner_uid: str, room_id: str, name: str, video: str, transcript: str, summary: str, *, null_created_at: bool = False):
    (uploads_dir / video).write_bytes(b"\x1a\x45\xdf\xa3" + b"0" * 64)
    if null_created_at:
        cur = conn.execute(
            "INSERT INTO meetings (meeting_name, video_url, owner_uid, created_at, date_time) VALUES (?, ?, ?, NULL, '2026-12-19 20:33:07')",
            (name, video, owner_uid),
        )
    else:
        cur = conn.execute(
            "INSERT INTO meetings (meeting_name, video_url, owner_uid, created_at, date_time) VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
            (name, video, owner_uid),
        )
    mid = cur.lastrowid
    conn.execute("INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)", (mid, transcript))
    conn.execute("INSERT INTO summaries (meeting_id, content) VALUES (?, ?)", (mid, summary))
    conn.execute(
        """INSERT INTO meeting_history (room_id, user_uid, meeting_name, host_name, attendance_status, saved_meeting_id, has_recording, has_summary)
           VALUES (?, ?, ?, ?, 'hosted', ?, 1, 1)""",
        (room_id, owner_uid, name, "Host", mid),
    )
    conn.commit()
    return mid


def run_test():
    with tempfile.TemporaryDirectory(prefix="cv-isolation-") as tmp:
        data_dir = Path(tmp)
        uploads_dir = data_dir / "uploads"
        uploads_dir.mkdir(parents=True, exist_ok=True)
        os.environ["BACKEND_DATA_DIR"] = str(data_dir)
        os.environ["DB_FILE"] = str(data_dir / "meetings.db")
        os.environ["UPLOAD_FOLDER"] = str(uploads_dir)
        os.environ["LOCKER_MEDIA_TICKET_SECRET"] = "test-media-secret-" + "x" * 32

        # Fresh module load pointed exclusively at the temporary data directory
        for mod_name in ("config", "models.db", "services.locker_auth", "main"):
            sys.modules.pop(mod_name, None)

        import config
        import models.db as db_mod
        import services.locker_auth as locker_auth
        import main as main_mod

        importlib.reload(main_mod)
        assert Path(config.DB_FILE).resolve() == (data_dir / "meetings.db").resolve()

        mid_a = _seed_meeting(
            db_mod.conn,
            uploads_dir,
            USER_A,
            "room_alpha_0001",
            "Alice Private Standup",
            "alice_standup.webm",
            "[00:00:01] Alice: Secret alpha notes",
            "## Summary\nAlice confidential summary.",
            null_created_at=True,  # Verify COALESCE(created_at, date_time) fallback!
        )
        mid_b = _seed_meeting(
            db_mod.conn,
            uploads_dir,
            USER_B,
            "room_bravo_0002",
            "Bob Private Sync",
            "bob_sync.webm",
            "[00:00:02] Bob: Secret bravo notes",
            "## Summary\nBob confidential summary.",
        )

        # Fake Firebase Admin user lookup strictly for share creation
        fake_auth = SimpleNamespace(
            UserNotFoundError=type("UserNotFoundError", (Exception,), {}),
            get_user=lambda uid, app=None: SimpleNamespace(uid=uid, disabled=False),
        )

        with patch.object(locker_auth, "verify_token", side_effect=_fake_verify_token), \
             patch.object(main_mod, "verify_token", side_effect=_fake_verify_token), \
             patch.object(main_mod, "firebase_app", return_value=object()), \
             patch.dict(sys.modules, {"firebase_admin": SimpleNamespace(auth=fake_auth)}):
            client = TestClient(main_mod.app)

            # 1. Unauthenticated requests rejected
            assert client.get("/meetings").status_code == 401
            assert client.get("/meeting-history").status_code == 401
            assert client.get(f"/meeting/{mid_a}").status_code == 401

            # 2. User A sees ONLY User A's data (and null created_at falls back to date_time!)
            res_a = client.get("/meetings", headers=_hdr("token-a"))
            assert res_a.status_code == 200
            list_a = res_a.json()["meetings"]
            assert [m["meeting_id"] for m in list_a] == [mid_a]
            assert list_a[0]["created_at"] == "2026-12-19 20:33:07"
            assert list_a[0]["is_owner"] is True
            assert list_a[0]["has_transcript"] is True
            assert list_a[0]["has_summary"] is True

            hist_a = client.get("/meeting-history", headers=_hdr("token-a")).json()["history"]
            assert [h["room_id"] for h in hist_a] == ["room_alpha_0001"]

            # 3. User B sees ONLY User B's data
            list_b = client.get("/meetings", headers=_hdr("token-b")).json()["meetings"]
            assert [m["meeting_id"] for m in list_b] == [mid_b]
            hist_b = client.get("/meeting-history", headers=_hdr("token-b")).json()["history"]
            assert [h["room_id"] for h in hist_b] == ["room_bravo_0002"]

            # 4. Cross-account isolation: User B cannot read/delete/share/summarize/stream User A's meeting
            assert client.get(f"/meeting/{mid_a}", headers=_hdr("token-b")).status_code == 404
            assert client.delete(f"/delete-meeting/{mid_a}", headers=_hdr("token-b")).status_code == 404
            assert client.get(f"/meeting/{mid_a}/shares", headers=_hdr("token-b")).status_code == 404
            assert client.post(f"/summarize/{mid_a}", headers=_hdr("token-b")).status_code == 404
            assert client.post("/locker/media-session", json={"meeting_id": mid_a}, headers=_hdr("token-b")).status_code == 404

            # User A's media ticket cannot be used by User B or for User B's file
            ticket_a = client.post("/locker/media-session", json={"meeting_id": mid_a}, headers=_hdr("token-a")).json()["ticket"]
            assert client.get(f"/video/alice_standup.webm?ticket={ticket_a}").status_code == 200
            assert client.get(f"/video/bob_sync.webm?ticket={ticket_a}").status_code == 403

            # 5. Locker lock state & password isolation (Alice locking never locks Bob)
            assert client.post("/locker/lock", json={"password": "alice-password-1"}, headers=_hdr("token-a")).status_code == 200
            assert client.get("/meetings", headers=_hdr("token-a")).status_code == 423
            assert client.get("/meetings", headers=_hdr("token-b")).status_code == 200
            assert client.post("/locker/unlock", json={"password": "wrong-password"}, headers=_hdr("token-a")).status_code == 403
            assert client.post("/locker/unlock", json={"password": "alice-password-1"}, headers=_hdr("token-a")).status_code == 200

            # 6. Explicit sharing: Alice shares mid_a with Bob -> read-only access only
            share_res = client.post(f"/meeting/{mid_a}/shares", json={"recipient_uid": USER_B}, headers=_hdr("token-a"))
            assert share_res.status_code == 200
            list_b_shared = client.get("/meetings", headers=_hdr("token-b")).json()["meetings"]
            assert {m["meeting_id"] for m in list_b_shared} == {mid_a, mid_b}
            shared_entry = next(m for m in list_b_shared if m["meeting_id"] == mid_a)
            assert shared_entry["is_owner"] is False

            detail_b = client.get(f"/meeting/{mid_a}", headers=_hdr("token-b")).json()
            assert detail_b["transcript"] == "[00:00:01] Alice: Secret alpha notes"
            assert "Alice confidential summary" in detail_b["summary"]
            # Bob still cannot delete, re-share, revoke, or regenerate summary on Alice's meeting
            assert client.delete(f"/delete-meeting/{mid_a}", headers=_hdr("token-b")).status_code == 404
            assert client.get(f"/meeting/{mid_a}/shares", headers=_hdr("token-b")).status_code == 404
            assert client.post(f"/summarize/{mid_a}", headers=_hdr("token-b")).status_code == 404
            # Bob gets his own read-only video ticket for the shared recording
            ticket_b_shared = client.post("/locker/media-session", json={"meeting_id": mid_a}, headers=_hdr("token-b")).json()["ticket"]
            assert client.get(f"/video/alice_standup.webm?ticket={ticket_b_shared}").status_code == 200

            # 7. Revoking share immediately removes Bob's access
            assert client.request("DELETE", f"/meeting/{mid_a}/shares", json={"recipient_uid": USER_B}, headers=_hdr("token-a")).status_code == 200
            assert client.get(f"/meeting/{mid_a}", headers=_hdr("token-b")).status_code == 404
            assert client.post("/locker/media-session", json={"meeting_id": mid_a}, headers=_hdr("token-b")).status_code == 404
            assert client.get(f"/video/alice_standup.webm?ticket={ticket_b_shared}").status_code == 404

            # 8. Simulate logout + server restart (reopen SQLite from disk) -> data persists per account
            db_mod.conn.close()
            reopened = sqlite3.connect(str(data_dir / "meetings.db"))
            rows_a = reopened.execute("SELECT meeting_name, owner_uid FROM meetings WHERE owner_uid = ?", (USER_A,)).fetchall()
            rows_b = reopened.execute("SELECT meeting_name, owner_uid FROM meetings WHERE owner_uid = ?", (USER_B,)).fetchall()
            hist_a_persisted = reopened.execute("SELECT room_id FROM meeting_history WHERE user_uid = ?", (USER_A,)).fetchall()
            reopened.close()
            assert rows_a == [("Alice Private Standup", USER_A)]
            assert rows_b == [("Bob Private Sync", USER_B)]
            assert hist_a_persisted == [("room_alpha_0001",)]

            print("PASS test_account_persistence_isolation")


if __name__ == "__main__":
    run_test()
