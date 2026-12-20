"""Regression tests for ConnectVee whiteboard sharing notifications."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def _run_suite() -> None:
    from unittest.mock import patch

    from fastapi.testclient import TestClient

    from main import app
    from routes.rooms import active_rooms
    from services.collab_invites import WHITEBOARD_NOTIFY_COOLDOWN_MS

    def fake_verify(token):
        if token == "host.jwt":
            return {"uid": "uid-host", "name": "Host User", "email": "host@example.com", "email_verified": True}
        from fastapi import HTTPException
        raise HTTPException(401, "Invalid token")

    def ticket_url(client, room, headers):
        res = client.post(f"/room/{room}/signaling-ticket", headers=headers)
        assert res.status_code == 200, res.text
        return f"/ws?room_id={room}&ticket={res.json()['ticket']}"

    def receive_app_type(ws, app_type):
        while True:
            msg = ws.receive_json()
            if msg.get("appType") == app_type:
                return msg

    with TestClient(app) as client, patch("routes.rooms.verify_token", side_effect=fake_verify):
        host_headers = {"Authorization": "Bearer host.jwt"}
        cr = client.post("/create-room", headers=host_headers, json={"meeting_name": "WB Notify Test"})
        assert cr.status_code == 200, cr.text
        room = cr.json()["room_id"]
        # In-process fixture only: allow guest joiners to test multiple participants.
        active_rooms[room]["require_auth"] = False

        def add_guest(name):
            rj = client.post(f"/room/{room}/request-join", json={"user_name": name})
            assert rj.status_code == 200, rj.text
            d = rj.json()
            gh = {"X-Meeting-Guest": d["guest_credential"]}
            assert client.post(f"/room/{room}/approve/{d['user_id']}", headers=host_headers).status_code == 200
            return d["user_id"], gh

        g1_id, g1_headers = add_guest("Alice")
        g2_id, g2_headers = add_guest("Bob")

        # Unauthorized & non-host callers cannot send whiteboard sharing notifications
        assert client.post(
            f"/room/{room}/collaboration-share",
            json={"document_title": "Shared Whiteboard", "share_type": "whiteboard"},
        ).status_code == 403
        assert client.post(
            f"/room/{room}/collaboration-share",
            headers=g1_headers,
            json={"document_title": "Shared Whiteboard", "share_type": "whiteboard"},
        ).status_code == 403
        assert client.get(f"/room/{room}/collaboration-state").status_code == 403
        print("PASS unauthorized and non-host callers rejected from collaboration-share")

        with (
            client.websocket_connect(ticket_url(client, room, host_headers)) as _host_ws,
            client.websocket_connect(ticket_url(client, room, g1_headers)) as g1_ws,
            client.websocket_connect(ticket_url(client, room, g2_headers)) as g2_ws,
        ):
            # Drain initial room-users / user-joined
            assert g1_ws.receive_json()["type"] == "room-users"
            assert g2_ws.receive_json()["type"] == "room-users"

            # 1. Host starts writing on whiteboard -> BOTH participants notified
            s1 = client.post(
                f"/room/{room}/collaboration-share",
                headers=host_headers,
                json={"document_title": "Shared Whiteboard", "share_type": "whiteboard"},
            )
            assert s1.status_code == 200, s1.text
            assert s1.json()["shareType"] == "whiteboard"
            rev1 = s1.json()["revision"]

            n1 = receive_app_type(g1_ws, "room-collaboration-state")
            n2 = receive_app_type(g2_ws, "room-collaboration-state")
            for n in (n1, n2):
                assert n["active"] is True
                assert n["shareType"] == "whiteboard"
                assert n["documentTitle"] == "Shared Whiteboard"
                assert n["myStatus"] == "pending"
                assert n["hostName"] == "Host User"
            print("PASS host whiteboard activity notifies multiple participants")

            # 2. Repeated strokes within cooldown do NOT spam or bump revision
            s_spam = client.post(
                f"/room/{room}/collaboration-share",
                headers=host_headers,
                json={"document_title": "Shared Whiteboard", "share_type": "whiteboard"},
            )
            assert s_spam.status_code == 200
            assert s_spam.json()["revision"] == rev1
            print("PASS repeated whiteboard strokes suppressed by cooldown")

            # 3. Participant accepts whiteboard notification and gets ticket to open whiteboard
            acc = client.post(
                f"/room/{room}/collaboration-respond",
                headers=g1_headers,
                json={"action": "accept"},
            )
            assert acc.status_code == 200
            assert acc.json()["myStatus"] == "accepted"
            assert acc.json()["shareType"] == "whiteboard"
            wb_ticket = client.post(f"/room/{room}/collaboration-ticket", headers=g1_headers)
            assert wb_ticket.status_code == 200 and wb_ticket.json()["ticket"]
            print("PASS participant can open shared whiteboard from notification")

            # 4. Document sharing notification still works immediately (not blocked by whiteboard cooldown)
            doc = client.post(
                f"/room/{room}/collaboration-share",
                headers=host_headers,
                json={"document_title": "Roadmap.docx", "file_id": "file-123", "share_type": "document"},
            )
            assert doc.status_code == 200
            assert doc.json()["shareType"] == "document"
            assert doc.json()["revision"] > rev1
            doc_n2 = receive_app_type(g2_ws, "room-collaboration-state")
            while doc_n2.get("shareType") != "document":
                doc_n2 = receive_app_type(g2_ws, "room-collaboration-state")
            assert doc_n2["documentTitle"] == "Roadmap.docx"
            assert doc_n2["myStatus"] == "pending"
            print("PASS document sharing notifications continue working immediately")

            # 5. Revoked participant cannot receive or accept whiteboard notifications or mint ticket
            assert client.post(
                f"/room/{room}/collaboration-access",
                headers=host_headers,
                json={"member_id": g2_id, "action": "revoke"},
            ).status_code == 200
            # Simulate cooldown expiry so a new whiteboard session fires
            active_rooms[room]["collab_invite"]["lastWhiteboardNotifyAt"] -= WHITEBOARD_NOTIFY_COOLDOWN_MS + 1000
            # Decline g1 so we verify fresh whiteboard session notifies g1 again
            assert client.post(
                f"/room/{room}/collaboration-respond",
                headers=g1_headers,
                json={"action": "decline"},
            ).status_code == 200
            s_new = client.post(
                f"/room/{room}/collaboration-share",
                headers=host_headers,
                json={"document_title": "Shared Whiteboard", "share_type": "whiteboard"},
            )
            assert s_new.status_code == 200
            assert s_new.json()["revision"] > doc.json()["revision"]

            g1_state = client.get(f"/room/{room}/collaboration-state", headers=g1_headers).json()
            assert g1_state["shareType"] == "whiteboard" and g1_state["myStatus"] == "pending"

            g2_state = client.get(f"/room/{room}/collaboration-state", headers=g2_headers).json()
            assert g2_state["myStatus"] == "revoked"
            assert client.post(
                f"/room/{room}/collaboration-respond",
                headers=g2_headers,
                json={"action": "accept"},
            ).status_code == 403
            assert client.post(f"/room/{room}/collaboration-ticket", headers=g2_headers).status_code == 403
            print("PASS new whiteboard session re-notifies eligible participants while blocking revoked users")


def main() -> None:
    repo = Path(__file__).resolve().parents[2]
    with TemporaryDirectory(prefix=".wb-notify-", dir=Path(__file__).resolve().parent) as tmp:
        backend = Path(tmp) / "backend"
        shutil.copytree(repo / "backend", backend, ignore=shutil.ignore_patterns("__pycache__", ".env", "*.db", "uploads"))
        shutil.copy(Path(__file__), backend / "test_whiteboard_notifications.py")
        subprocess.run(
            [sys.executable, "-B", "-u", "-c", "from test_whiteboard_notifications import _run_suite; _run_suite()"],
            cwd=backend,
            env={**os.environ, "DATABASE_URL": "", "ENVIRONMENT": "development", "GROQ_API_KEY": ""},
            check=True,
            timeout=60,
        )


if __name__ == "__main__":
    main()
