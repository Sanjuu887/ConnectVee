"""Unit regression tests for Meeting -> Collaboration bridge ticket verification."""

import hashlib
import hmac
import json
import os
import sys
from pathlib import Path
from time import monotonic

from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(BACKEND_DIR))

from routes.rooms import active_rooms, digest, router as rooms_router  # noqa: E402
from services.collab_invites import (  # noqa: E402
    clear_collab_presence,
    handle_collab_presence,
    update_collab_member_access,
)

SECRET = "test-bridge-secret-" + ("s" * 40)
os.environ["CONNECTVEE_COLLAB_BRIDGE_SECRET"] = SECRET

app = FastAPI()
app.include_router(rooms_router)
client = TestClient(app)


class _DummySocket:
    async def send_json(self, _payload):
        return None


def _seed_room(room_id: str, host_id: str, guest_id: str):
    now = monotonic()
    room = {
        "name": "Test Meeting",
        "host": "Host",
        "host_uid": "firebase-host",
        "participants": {host_id: _DummySocket(), guest_id: _DummySocket()},
        "members": {
            host_id: {
                "id": host_id,
                "name": "Host",
                "role": "host",
                "status": "approved",
                "expires": now + 600,
                "firebase_uid": "firebase-host",
                "clerk_subject": None,
            },
            guest_id: {
                "id": guest_id,
                "name": "Guest",
                "role": "participant",
                "status": "approved",
                "expires": now + 600,
                "firebase_uid": None,
                "clerk_subject": None,
            },
        },
        "guests": {},
        "tickets": {},
        "collaboration": {},
    }
    active_rooms[room_id] = room
    return room


def _add_ticket(room, room_id, member_id, ticket, expires_offset=600, purpose="collaboration-embed", bound_room=None):
    room["collaboration"][digest(ticket)] = {
        "member": member_id,
        "expires": monotonic() + expires_offset,
        "room_id": bound_room if bound_room is not None else room_id,
        "purpose": purpose,
    }


def _verify(room_id, payload, secret=SECRET):
    return client.post(
        f"/room/{room_id}/collaboration-verify",
        headers={"X-Collab-Bridge": secret},
        json=payload,
    )


def test_collab_ticket_auth():
    active_rooms.clear()
    room_a = "a" * 16
    room_b = "b" * 16
    host_a = "host-" + "1" * 24
    guest_a = "guest-" + "2" * 24
    host_b = "host-" + "3" * 24
    guest_b = "guest-" + "4" * 24
    ra = _seed_room(room_a, host_a, guest_a)
    rb = _seed_room(room_b, host_b, guest_b)

    _add_ticket(ra, room_a, host_a, "valid-host-ticket")
    _add_ticket(ra, room_a, guest_a, "valid-guest-ticket")
    _add_ticket(ra, room_a, guest_a, "expired-ticket", expires_offset=-1)
    _add_ticket(ra, room_a, guest_a, "wrong-purpose-ticket", purpose="signaling")
    _add_ticket(ra, room_a, guest_a, "mismatched-room-ticket", bound_room=room_b)
    _add_ticket(rb, room_b, host_b, "room-b-ticket")

    # 1. Valid ticket-only admission (no Clerk cookie inside iframe)
    r = _verify(room_a, {"ticket": "valid-host-ticket", "auth_mode": "ticket"})
    assert r.status_code == 200, r.text
    data = r.json()
    claims = json.loads(data["assertion"])
    expected_sig = hmac.new(SECRET.encode(), data["assertion"].encode(), hashlib.sha256).hexdigest()
    assert hmac.compare_digest(data["signature"], expected_sig)
    assert claims["room"] == room_a
    assert claims["member"] == host_a
    assert claims["role"] == "host"
    assert claims["purpose"] == "collaboration-admission"
    assert claims["clerk"] == f"cv:{room_a}:{host_a}"
    assert data["subject"] == claims["clerk"]

    # 2. Browser cannot spoof clerk_subject / role / name in ticket mode
    r_spoof = _verify(
        room_a,
        {"ticket": "valid-guest-ticket", "auth_mode": "ticket", "role": "host", "name": "FakeHost"},
    )
    assert r_spoof.status_code == 200
    spoof_claims = json.loads(r_spoof.json()["assertion"])
    assert spoof_claims["role"] == "participant"
    assert spoof_claims["name"] == "Guest"

    # 3. Missing/wrong bridge secret rejected
    assert _verify(room_a, {"ticket": "valid-host-ticket", "auth_mode": "ticket"}, secret="wrong").status_code == 403
    assert _verify(room_a, {"ticket": "valid-host-ticket", "auth_mode": "ticket"}, secret="").status_code == 403

    # 4. Invalid / missing / expired / wrong-room / wrong-purpose tickets rejected
    assert _verify(room_a, {"ticket": "nonexistent-ticket", "auth_mode": "ticket"}).status_code == 403
    assert _verify(room_a, {"ticket": "", "auth_mode": "ticket"}).status_code == 403
    assert _verify(room_a, {"auth_mode": "ticket"}).status_code == 403
    assert _verify(room_a, {"ticket": "expired-ticket", "auth_mode": "ticket"}).status_code == 403
    assert _verify(room_a, {"ticket": "wrong-purpose-ticket", "auth_mode": "ticket"}).status_code == 403
    assert _verify(room_a, {"ticket": "mismatched-room-ticket", "auth_mode": "ticket"}).status_code == 403
    # Using Room B's ticket against Room A must fail
    assert _verify(room_a, {"ticket": "room-b-ticket", "auth_mode": "ticket"}).status_code == 403

    # 5. Normal Clerk mode links clerk_subject and subsequent ticket mode reuses it
    r_clerk = _verify(room_a, {"ticket": "valid-host-ticket", "clerk_subject": "user_clerk_host"})
    assert r_clerk.status_code == 200
    assert json.loads(r_clerk.json()["assertion"])["clerk"] == "user_clerk_host"

    r_ticket_after = _verify(room_a, {"ticket": "valid-host-ticket", "auth_mode": "ticket"})
    assert r_ticket_after.status_code == 200
    assert json.loads(r_ticket_after.json()["assertion"])["clerk"] == "user_clerk_host"

    # Competing role cannot claim the same Clerk account
    assert _verify(room_a, {"ticket": "valid-guest-ticket", "clerk_subject": "user_clerk_host"}).status_code == 403

    # 6. Revoked participant ticket rejected
    import asyncio
    asyncio.run(update_collab_member_access(ra, guest_a, "revoke"))
    assert _verify(room_a, {"ticket": "valid-guest-ticket", "auth_mode": "ticket"}).status_code == 403

    print("PASS test_collab_ticket_auth")


def test_collab_presence_notifications():
    import asyncio

    class _RecordingSocket:
        def __init__(self):
            self.messages = []

        async def send_json(self, payload):
            self.messages.append(payload)

    active_rooms.clear()
    room_a = "c" * 16
    room_b = "d" * 16
    host_a = "host-" + "5" * 24
    guest_a = "guest-" + "6" * 24
    host_b = "host-" + "7" * 24
    guest_b = "guest-" + "8" * 24
    ra = _seed_room(room_a, host_a, guest_a)
    rb = _seed_room(room_b, host_b, guest_b)

    ws_host_a, ws_guest_a = _RecordingSocket(), _RecordingSocket()
    ws_host_b, ws_guest_b = _RecordingSocket(), _RecordingSocket()
    ra["participants"] = {host_a: ws_host_a, guest_a: ws_guest_a}
    rb["participants"] = {host_b: ws_host_b, guest_b: ws_guest_b}

    async def run():
        # Host opens Collaboration -> Guest A receives notification, Host A and Room B do not
        assert await handle_collab_presence(ra, room_a, ra["members"][host_a], "joined") is True
        assert len(ws_guest_a.messages) == 1
        assert ws_guest_a.messages[0]["appType"] == "room-collaboration-presence"
        assert ws_guest_a.messages[0]["action"] == "joined"
        assert ws_guest_a.messages[0]["memberName"] == "Host"
        assert ws_guest_a.messages[0]["roomId"] == room_a
        assert len(ws_host_a.messages) == 0
        assert len(ws_host_b.messages) == 0
        assert len(ws_guest_b.messages) == 0

        # Duplicate "joined" (iframe reload/reconnect) is suppressed
        assert await handle_collab_presence(ra, room_a, ra["members"][host_a], "joined") is False
        assert len(ws_guest_a.messages) == 1

        # Guest opens Collaboration -> Host A notified
        assert await handle_collab_presence(ra, room_a, ra["members"][guest_a], "joined") is True
        assert len(ws_host_a.messages) == 1
        assert ws_host_a.messages[0]["action"] == "joined"
        assert ws_host_a.messages[0]["memberName"] == "Guest"

        # Guest disconnects -> Host A receives "left", duplicate "left" suppressed
        assert await clear_collab_presence(ra, room_a, ra["members"][guest_a]) is True
        assert len(ws_host_a.messages) == 2
        assert ws_host_a.messages[1]["action"] == "left"
        assert await clear_collab_presence(ra, room_a, ra["members"][guest_a]) is False
        assert len(ws_host_a.messages) == 2

    asyncio.run(run())
    print("PASS test_collab_presence_notifications")


if __name__ == "__main__":
    test_collab_ticket_auth()
    test_collab_presence_notifications()
