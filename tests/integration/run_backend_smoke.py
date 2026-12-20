"""Exercise the real FastAPI app against disposable storage."""

import os
import asyncio
from contextlib import closing
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory


from unittest.mock import patch

def test_verify(token):
    from fastapi import HTTPException
    if token == "fixture.host.valid":
        return {"uid": "fixture-host", "name": "Host"}
    if token == "fixture.other.valid":
        return {"uid": "fixture-other", "name": "Other"}
    raise HTTPException(401, "Invalid fixture token")

def fixture_host(client, name, token="fixture.host.valid", allow_guest_fixture=True):
    from routes.rooms import active_rooms
    headers = {"Authorization": "Bearer " + token}
    response = client.post(
        "/create-room",
        headers=headers,
        json={"meeting_name": name},
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["requires_auth"] is True
    if allow_guest_fixture:
        # In-process test fixture only: production API unconditionally enforces require_auth=True.
        active_rooms[data["room_id"]]["require_auth"] = False
    return data["room_id"], data["user_id"], headers

def fixture_guest(client, room, host_headers, name):
    response = client.post(f"/room/{room}/request-join", json={"user_name": name, "user_id": "spoof"})
    assert response.status_code == 200, response.text
    data = response.json()
    uid = data["user_id"]
    headers = {"X-Meeting-Guest": data["guest_credential"]}
    assert client.post(f"/room/{room}/approve/{uid}", headers=host_headers).status_code == 200
    return uid, headers

def ticket_url(client, room, headers=None):
    response = client.post(f"/room/{room}/signaling-ticket", headers=headers)
    assert response.status_code == 200, response.text
    return f"/ws?room_id={room}&ticket={response.json()['ticket']}"

def check_app():
    from fastapi.testclient import TestClient
    from main import app

    with sqlite3.connect("meetings.db") as db:
        assert db.execute(
            "SELECT meeting_name, video_url, owner_uid FROM meetings WHERE meeting_id = 7"
        ).fetchone() == ("Legacy recording", "legacy.webm", None)
        db.execute("DELETE FROM meetings WHERE meeting_id = 7")
    print("PASS legacy meeting row preserved by owner migration")

    with TestClient(app) as client:
        assert client.get("/health").json()["status"] == "healthy"
        assert client.post("/translate", json={"text": "hello", "target_language": "hi"}).status_code == 401
        assert client.get("/inclusive/tracker/sign-model/model.json").status_code == 200
        with patch("routes.rooms.verify_token", side_effect=test_verify):
            room, host_id, host_headers = fixture_host(client, "Smoke")
            assert client.get(f"/room/{room}").json()["meeting_name"] == "Smoke"
            guest_id, guest_headers = fixture_guest(client, room, host_headers, "Guest")
            assert client.get(f"/room/{room}/check-approval/{guest_id}", headers=guest_headers).json()["status"] == "approved"
            with client.websocket_connect(ticket_url(client, room, host_headers)) as host:
                assert host.receive_json()["users"] == []
                with client.websocket_connect(ticket_url(client, room, guest_headers)) as guest:
                    assert host.receive_json()["type"] == "user-joined"
                    assert guest.receive_json()["users"] == [host_id]
                    guest.send_json({"type": "offer", "target": host_id, "sender": host_id})
                    assert host.receive_json()["sender"] == guest_id
                    guest.send_json({"type": "app-message", "appType": "host-mute-all"})
                    host.send_json({"type": "app-message", "appType": "host-mute-all"})
                    mute_msg = guest.receive_json()
                    assert mute_msg["appType"] == "host-mute-all" and mute_msg["sender"] == host_id
                assert host.receive_json()["type"] == "user-left"
            assert client.get(f"/room/{room}").json()["participant_count"] == 0
        print("PASS backend health, asset route, lobby and signaling lifecycle")

        for method, route in (
            ("GET", "/meetings"), ("GET", "/meeting/1"), ("POST", "/summarize/1"),
            ("DELETE", "/delete-meeting/1"), ("GET", "/video/example.webm"),
            ("HEAD", "/video/example.webm"), ("GET", "/meeting/1/shares"),
            ("POST", "/locker/media-session"),
        ):
            assert client.request(method, route).status_code == 401
            assert client.request(method, route, headers={"Authorization": "Bearer invalid"}).status_code == 401
        assert client.post("/save-meeting", files={"file": ("test.webm", b"test")}).status_code == 401
        for method in ("POST", "DELETE"):
            assert client.request(method, "/meeting/1/shares", json={"recipient_uid": "test"}).status_code == 401
        assert client.get("/uploads/example.webm").status_code == 404
        assert client.get("/video/example.webm", headers={
            "Authorization": "Basic invalid",
            "Cookie": "connectvee_locker_media=header.payload.signature",
        }).status_code == 401
        previous_emulator = os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")
        try:
            os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = "127.0.0.1:9099"
            refused = client.get("/meetings", headers={"Authorization": "Bearer header.payload.signature"})
            assert refused.status_code == 503
            assert refused.json()["detail"] == "The Locker requires live Firebase authentication"
        finally:
            if previous_emulator is None:
                os.environ.pop("FIREBASE_AUTH_EMULATOR_HOST", None)
            else:
                os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = previous_emulator
        with sqlite3.connect("meetings.db") as db:
            assert db.execute("SELECT count(*) FROM meetings").fetchone() == (0,)
        print("PASS Locker rejection of missing and malformed credentials")

        owner_token = os.environ.get("LOCKER_TEST_OWNER_TOKEN")
        recipient_token = os.environ.get("LOCKER_TEST_RECIPIENT_TOKEN")
        if not owner_token or not recipient_token:
            print("SKIP authenticated Locker integration: two real Firebase ID tokens required")
            return
        client.headers["Authorization"] = f"Bearer {owner_token}"
        recipient = {"Authorization": f"Bearer {recipient_token}"}
        owner_uid = client.get("/meetings").json()["account_uid"]
        recipient_uid = client.get("/meetings", headers=recipient).json()["account_uid"]
        assert owner_uid != recipient_uid

        fixture = {"file": ("fixture.webm", b"synthetic media bytes", "video/webm")}
        assert client.post("/save-meeting", files=fixture).status_code == 403
        created = client.post("/create-room", json={"meeting_name": "Locker consent"}).json()
        locker_room = created["room_id"]
        with client.websocket_connect(ticket_url(client, locker_room)) as host:
            assert host.receive_json()["type"] == "room-users"
            send_recording(host, "recording-vote", allowed=True)
            assert host.receive_json()["eligible"]
            send_recording(host, "recording-start")
            grant = host.receive_json()["grant"]
            send_recording(host, "recording-finish")
            assert host.receive_json()["active"] is False
            assert client.post("/save-meeting", headers=recipient, files=fixture, data={"room_id": locker_room, "recording_grant": grant}).status_code == 403
            response = client.post("/save-meeting", files=fixture, data={
                "room_id": locker_room, "recording_grant": grant,
                "owner_uid": recipient_uid,
            })
            assert response.status_code == 200
            saved = response.json()
            assert host.receive_json()["active"] is False
            assert client.post("/save-meeting", files=fixture, data={
                "room_id": locker_room, "recording_grant": grant,
            }).status_code == 403
        assert saved["status"] == "ok"
        meeting = saved["meeting_id"]
        with sqlite3.connect("meetings.db") as db:
            assert db.execute("SELECT owner_uid FROM meetings WHERE meeting_id = ?", (meeting,)).fetchone() == (owner_uid,)
        assert any(row["meeting_id"] == meeting for row in client.get("/meetings").json()["meetings"])
        assert client.get(f"/meeting/{meeting}").json()["meeting_name"] == "Untitled Meeting"
        video = client.get("/video/" + saved["video_url"], headers={"Range": "bytes=0-2"})
        assert (video.status_code, video.content) == (206, b"syn")
        video_url = "/video/" + saved["video_url"]
        assert client.head(video_url).headers["content-length"] == "21"
        tail = client.get(video_url, headers={"Range": "bytes=-5"})
        assert (tail.status_code, tail.content) == (206, b"bytes")
        clipped = client.get(video_url, headers={"Range": "bytes=19-999"})
        assert (clipped.status_code, clipped.content) == (206, b"es")
        assert client.get(video_url, headers={"Range": "bytes=999-"}).status_code == 416
        details_url = f"/meeting/{meeting}"
        share_url = details_url + "/shares"
        payload = {"recipient_uid": recipient_uid}
        assert client.get(details_url, headers=recipient).status_code == 404
        assert client.head(video_url, headers=recipient).status_code == 404
        assert client.get(video_url, headers={**recipient, "Range": "bytes=0-2"}).status_code == 404
        assert client.post(share_url, headers=recipient, json=payload).status_code == 404
        assert client.post(share_url, json=payload).json()["permission"] == "view"
        assert client.get(share_url).json()["recipients"] == [recipient_uid]
        assert client.get("/meetings", headers=recipient).json()["meetings"][0]["is_owner"] is False
        assert client.get(details_url, headers=recipient).status_code == 200
        assert client.get(video_url, headers={**recipient, "Range": "bytes=0-2"}).status_code == 206
        assert client.delete(f"/delete-meeting/{meeting}", headers=recipient).status_code == 404
        assert client.post(f"/summarize/{meeting}", headers=recipient).status_code == 404
        with TestClient(app) as player:
            session = player.post("/locker/media-session", headers=recipient, json={"meeting_id": meeting})
            assert session.status_code == 200
            assert "set-cookie" not in session.headers
            ticket_info = session.json()
            assert ticket_info["ticket"] and ticket_info["video_url"].startswith("/video/")
            assert player.get(ticket_info["video_url"], headers={"Range": "bytes=0-2"}).status_code == 206
            assert client.request("DELETE", share_url, json=payload).status_code == 200
            assert player.get(ticket_info["video_url"], headers={"Range": "bytes=0-2"}).status_code == 404
        assert client.get("/meetings", headers=recipient).json()["meetings"] == []
        assert client.get(details_url, headers=recipient).status_code == 404
        assert client.head(video_url, headers=recipient).status_code == 404
        assert client.get(video_url, headers={**recipient, "Range": "bytes=0-2"}).status_code == 404
        assert client.get(video_url + ".other", headers={"Range": "bytes=0-2"}).status_code == 404
        if os.name == "nt":
            with (Path("uploads") / saved["video_url"]).open("rb"):
                assert client.delete(f"/delete-meeting/{meeting}").status_code == 409
                assert client.get(f"/meeting/{meeting}").status_code == 200
        assert client.delete(f"/delete-meeting/{meeting}").json()["status"] == "deleted"
        assert client.get(f"/meeting/{meeting}").status_code == 404
        assert not (Path("uploads") / saved["video_url"]).exists()
        with sqlite3.connect("meetings.db") as db:
            assert db.execute("PRAGMA quick_check").fetchone() == ("ok",)
        print("PASS Locker upload, list, detail, byte range, deletion and SQLite integrity")


def send_recording(socket, action, **payload):
    socket.send_json({"type": "app-message", "appType": action, **payload})


def check_recording_consent():
    from fastapi import HTTPException
    from fastapi.testclient import TestClient
    from main import app
    from routes.rooms import active_rooms
    from services.recording_consent import require_recording_grant

    def state(socket):
        message = socket.receive_json()
        assert message["appType"] == "room-recording-state"
        return message

    def denied(room, grant, *, ready_to_save=False):
        try:
            require_recording_grant(active_rooms[room], grant, ready_to_save=ready_to_save)
        except HTTPException as error:
            assert error.status_code == 403
        else:
            raise AssertionError("Unauthorized recording grant was accepted")

    with TestClient(app) as client, patch("routes.rooms.verify_token", side_effect=test_verify):
        room, host_id, host_headers = fixture_host(client, "Consent")
        guest_id, guest_headers = fixture_guest(client, room, host_headers, "Guest")
        late_id, late_headers = fixture_guest(client, room, host_headers, "Late")
        separate, outsider_id, outsider_headers = fixture_host(client, "Separate", "fixture.other.valid")
        with (
            client.websocket_connect(ticket_url(client, room, host_headers)) as host,
            client.websocket_connect(ticket_url(client, room, guest_headers)) as guest,
            client.websocket_connect(ticket_url(client, separate, outsider_headers)) as outsider,
        ):
            assert host.receive_json()["type"] == "room-users"
            assert host.receive_json()["type"] == "user-joined"
            assert guest.receive_json()["type"] == "room-users"
            assert outsider.receive_json()["type"] == "room-users"
            send_recording(host, "recording-status-request")
            assert state(host)["votes"] == {host_id: None, guest_id: None}
            send_recording(host, "recording-vote", allowed=True)
            assert state(host)["eligible"] is True
            assert state(guest)["consentedUids"] == [host_id]
            send_recording(guest, "recording-vote", allowed=False)
            host_state = state(host)
            assert host_state["votes"][guest_id] is False
            assert host_state["eligible"] is True
            assert guest_id in state(guest)["excludedUids"]
            # Guest cannot start recording even when host consented
            send_recording(guest, "recording-start")
            assert not state(host)["active"]
            assert not state(guest)["active"]
            # Host starts participant-wise recording while guest remains declined/excluded
            send_recording(host, "recording-start")
            host_started = state(host)
            first = host_started["grant"]
            assert first
            assert host_started["active"] is True
            guest_started = state(guest)
            assert guest_started["grant"] is None
            assert guest_started["excludedUids"] == [guest_id]
            require_recording_grant(active_rooms[room], first)
            denied(room, first, ready_to_save=True)
            denied(separate, first)
            send_recording(guest, "room-recording-state", active=True, grant="forged")
            # Excluded guest continues normal meeting messaging
            guest.send_json({"type": "app-message", "appType": "speech", "target": host_id, "text": "marker"})
            assert host.receive_json()["text"] == "marker"
            send_recording(outsider, "recording-status-request")
            assert state(outsider)["votes"] == {outsider_id: None}
            # Guest opts in later, then withdraws: active stays valid for consenting host, guest immediately excluded
            send_recording(guest, "recording-vote", allowed=True)
            assert guest_id in state(host)["consentedUids"]
            assert guest_id in state(guest)["consentedUids"]
            send_recording(guest, "recording-vote", allowed=False)
            assert guest_id in state(host)["excludedUids"]
            assert state(guest)["active"] is True
            # When the final consenting participant (host) withdraws, grant is invalidated immediately
            send_recording(host, "recording-vote", allowed=False)
            assert not state(host)["active"]
            assert not state(guest)["active"]
            denied(room, first)
            send_recording(host, "recording-vote", allowed=True)
            assert state(host)["eligible"]
            assert state(guest)["eligible"]
            send_recording(host, "recording-start")
            second = state(host)["grant"]
            assert second and second != first
            assert state(guest)["active"]
            with client.websocket_connect(ticket_url(client, room, late_headers)) as late:
                late_state = state(host)
                assert late_state["votes"][late_id] is None
                assert late_id in late_state["excludedUids"]
                assert state(guest)["active"]
                assert state(late)["active"]
                assert host.receive_json()["type"] == "user-joined"
                assert guest.receive_json()["type"] == "user-joined"
                assert late.receive_json()["type"] == "room-users"
                send_recording(late, "recording-vote", allowed=True)
                assert late_id in state(host)["consentedUids"]
                assert late_id in state(guest)["consentedUids"]
                assert state(late)["grant"] is None
                send_recording(host, "recording-finish")
                assert not state(host)["active"]
                assert not state(guest)["active"]
                assert not state(late)["active"]
                require_recording_grant(active_rooms[room], second, ready_to_save=True)
                # Close and drain broadcasts before ExitStack cancels the server task on Windows/AnyIO.
                late.close()
                assert not state(host)["active"]
                assert not state(guest)["active"]
                assert host.receive_json()["type"] == "user-left"
                assert guest.receive_json()["type"] == "user-left"
    print("PASS participant-wise recording consent: independent decline/exclusion, withdrawal, late join, room isolation and host-only grant")


def check_inclusive():
    import io
    from time import sleep

    from fastapi.testclient import TestClient
    from PIL import Image
    from main import app

    def send(socket, app_type, **payload):
        socket.send_json({"type": "app-message", "appType": app_type, **payload})

    with TestClient(app) as client, patch("routes.rooms.verify_token", side_effect=test_verify):
        room, signer_id, signer_headers = fixture_host(client, "Sign room")
        listener_id, listener_headers = fixture_guest(client, room, signer_headers, "Listener")
        other_room, other_id, other_headers = fixture_host(client, "Other room", "fixture.other.valid")
        base = "/inclusive"
        capabilities = client.get(base + "/capabilities").json()
        assert len(capabilities["speech_signs"]) == 52
        assert len(capabilities["recognition_labels"]) == 20
        manifest = client.get(base + "/tracker/sign-model/model.json").json()
        weights = client.get(base + "/tracker/sign-model/" + manifest["weights"])
        assert len(weights.content) == manifest["floats"] * 4
        assert client.head(base + "/tracker/mediapipe/pose_landmark_full.tflite").headers["content-length"] == "6440512"
        result = client.post(base + "/translate", json={"text": "Hello, thank you, zirconium."}).json()
        mapped = {token["token"]: token for token in result["tokens"]}
        assert mapped["hello"]["kind"] == mapped["thanks"]["kind"] == "clip"
        assert mapped["zirconium"]["kind"] == "unknown"
        assert mapped["zirconium"]["preview_url"] is None
        assert client.get(mapped["hello"]["media_url"]).content[:8].endswith(b"ftyp")
        for _ in range(50):
            preview = client.get(mapped["hello"]["preview_url"])
            if preview.status_code != 202:
                break
            sleep(0.2)
        assert preview.status_code == 200, preview.text[:200]
        with Image.open(io.BytesIO(preview.content)) as animation:
            assert animation.n_frames > 1
        assert client.post(base + "/translate", json={"text": " "}).status_code == 422
        print("PASS real translator, unknown word, model manifest/weights and decoded avatar animation")

        assert client.post(f"/room/{room}/mode", json={"mode": "inclusive"}, headers=signer_headers).status_code == 200
        # Re-locking a locked mode to a conflicting mode after connecting WS fails; before WS it is changeable
        with (
            client.websocket_connect(ticket_url(client, room, signer_headers)) as signer,
            client.websocket_connect(ticket_url(client, room, listener_headers)) as listener,
            client.websocket_connect(ticket_url(client, other_room, other_headers)) as other,
        ):
            assert signer.receive_json()["type"] == "room-users"
            assert signer.receive_json()["type"] == "user-joined"
            assert listener.receive_json()["type"] == "room-users"
            assert other.receive_json()["type"] == "room-users"
            # Locked active member cannot switch to another mode without rejoining via Lobby
            assert client.post(f"/room/{room}/mode", json={"mode": "inclusive"}, headers=listener_headers).status_code == 423
            send(listener, "inclusive-sign-state", enabled=True)
            locked_err = listener.receive_json()
            assert locked_err["appType"] == "mode-locked-error"
            assert "leave this meeting and rejoin through the lobby" in locked_err["message"].lower()
            send(signer, "inclusive-sign-caption", text="hello")  # disabled
            send(signer, "inclusive-sign-state", enabled=True)
            send(signer, "inclusive-sign-caption", text="unsupported")
            send(signer, "inclusive-sign-caption", text="hello", sender="spoof", target="other")
            caption = signer.receive_json()
            assert caption["appType"] == "inclusive-sign-caption"
            assert caption["text"] == "hello" and caption["sender"] == signer_id
            assert listener.receive_json() == caption
            send(signer, "inclusive-sign-caption", text="hello")  # duplicate
            send(signer, "speech", text="ordinary meeting speech")
            assert listener.receive_json()["appType"] == "speech"
            other.send_json({"type": "app-message", "appType": "speech", "target": other_id, "text": "marker"})
            assert other.receive_json()["text"] == "marker"
        with client.websocket_connect(ticket_url(client, room, signer_headers)) as reconnect:
            assert reconnect.receive_json()["type"] == "room-users"
            send(reconnect, "inclusive-sign-caption", text="hello")
            reconnect.send_json({"type": "app-message", "appType": "speech", "target": signer_id, "text": "marker"})
            assert reconnect.receive_json()["text"] == "marker"
            send(reconnect, "inclusive-sign-state", enabled=True)
            send(reconnect, "inclusive-sign-caption", text="hello")
            assert reconnect.receive_json()["text"] == "hello"

        # Lobby mode-switch regression tests (Normal <-> Inclusive, stale WS race, lock preserved)
        from starlette.websockets import WebSocketDisconnect as StarletteWSDisconnect
        with client.websocket_connect(ticket_url(client, room, listener_headers)) as old_normal_ws:
            initial = old_normal_ws.receive_json()
            assert initial["type"] == "room-users"
            assert initial["mode"] == "normal" and initial["modeLocked"] is True

            # Duplicate connection while mode is locked must still be rejected with 4001.
            with client.websocket_connect(ticket_url(client, room, listener_headers)) as dup_ws:
                try:
                    dup_ws.receive_json()
                    raise AssertionError("Expected duplicate locked WS to be closed with 4001")
                except StarletteWSDisconnect as exc:
                    assert exc.code == 4001

            # Calling request-join WITHOUT rejoin=True (including truthy string) must NOT bypass mode lock.
            for payload in (
                {"user_name": "Listener", "mode": "inclusive"},
                {"user_name": "Listener", "mode": "inclusive", "rejoin": "false"},
            ):
                ignored = client.post(
                    f"/room/{room}/request-join",
                    headers=listener_headers,
                    json=payload,
                )
                assert ignored.status_code == 200
                assert ignored.json()["mode"] == "normal" and ignored.json()["mode_locked"] is True

            # Direct /mode switch while locked must still fail with 423.
            assert client.post(
                f"/room/{room}/mode",
                headers=listener_headers,
                json={"mode": "inclusive"},
            ).status_code == 423

            # Pre-mint a signaling ticket, collaboration ticket, and recording vote to confirm rejoin revokes them.
            stale_ticket_url = ticket_url(client, room, listener_headers)
            collab_res = client.post(f"/room/{room}/collaboration-ticket", headers=listener_headers)
            assert collab_res.status_code == 200
            from routes.rooms import active_rooms
            active_rooms[room].setdefault("recording", {"active": False, "revision": 0, "votes": {}})["votes"][listener_id] = True

            # Explicit Pre-Join Lobby rejoin (Normal -> Inclusive) while old socket is still open.
            switched = client.post(
                f"/room/{room}/request-join",
                headers=listener_headers,
                json={"user_name": "Listener", "mode": "inclusive", "rejoin": True},
            )
            assert switched.status_code == 200
            assert switched.json()["mode"] == "inclusive" and switched.json()["mode_locked"] is False
            assert listener_id not in active_rooms[room]["recording"]["votes"]
            assert not any(v["member"] == listener_id for v in active_rooms[room]["collaboration"].values())

            # Stale pre-rejoin signaling ticket must be rejected with 1008 before accept.
            try:
                with client.websocket_connect(stale_ticket_url) as stale_ws:
                    stale_ws.receive_json()
                raise AssertionError("Expected stale pre-rejoin ticket to be rejected with 1008")
            except StarletteWSDisconnect as exc:
                assert exc.code == 1008

            # Previous WS must be closed so the participant cannot stay active with a switched mode.
            try:
                old_normal_ws.receive_json()
                raise AssertionError("Expected old WS to close on lobby rejoin")
            except StarletteWSDisconnect as exc:
                assert exc.code == 1000

        # Rejected non-host cannot alter mode or regain approval via rejoin=True.
        rejected_id, rejected_headers = fixture_guest(client, room, signer_headers, "RejectedGuest")
        assert client.post(f"/room/{room}/reject/{rejected_id}", headers=signer_headers).status_code == 200
        rej_attempt = client.post(
            f"/room/{room}/request-join",
            headers=rejected_headers,
            json={"user_name": "TamperedName", "mode": "inclusive", "rejoin": True},
        )
        assert rej_attempt.status_code == 200
        assert rej_attempt.json()["status"] == "rejected"
        assert rej_attempt.json()["name"] == "RejectedGuest"
        assert rej_attempt.json()["mode"] == "normal"

        def receive_room_users(ws):
            while True:
                msg = ws.receive_json()
                if msg.get("type") == "room-users":
                    return msg

        with client.websocket_connect(ticket_url(client, room, listener_headers)) as inclusive_ws:
            joined_inc = receive_room_users(inclusive_ws)
            assert joined_inc["mode"] == "inclusive" and joined_inc["modeLocked"] is True
            assert client.post(
                f"/room/{room}/mode",
                headers=listener_headers,
                json={"mode": "normal"},
            ).status_code == 423

        # Reconnect without lobby request-join preserves Inclusive Mode.
        with client.websocket_connect(ticket_url(client, room, listener_headers)) as reconnect_inc_ws:
            re_inc = receive_room_users(reconnect_inc_ws)
            assert re_inc["mode"] == "inclusive" and re_inc["modeLocked"] is True

            # Explicit Pre-Join Lobby rejoin (Inclusive -> Normal) while old socket is still open.
            switched_back = client.post(
                f"/room/{room}/request-join",
                headers=listener_headers,
                json={"user_name": "Listener", "mode": "normal", "rejoin": True},
            )
            assert switched_back.status_code == 200
            assert switched_back.json()["mode"] == "normal" and switched_back.json()["mode_locked"] is False
            try:
                reconnect_inc_ws.receive_json()
                raise AssertionError("Expected old inclusive WS to close on lobby rejoin")
            except StarletteWSDisconnect as exc:
                assert exc.code == 1000

        with client.websocket_connect(ticket_url(client, room, listener_headers)) as normal_ws:
            joined_norm = receive_room_users(normal_ws)
            assert joined_norm["mode"] == "normal" and joined_norm["modeLocked"] is True
            assert client.post(
                f"/room/{room}/mode",
                headers=listener_headers,
                json={"mode": "inclusive"},
            ).status_code == 423

        print("PASS sign activation, label validation, sender identity, deduplication, room isolation, rejoin and mode switching")


def check_locker_storage_policy():
    """Exercise the DB policy with trusted UIDs, independently of Firebase."""
    from fastapi import HTTPException
    from main import conn, delete_meeting, get_meeting, list_meetings, list_shares, revoke_share, MeetingShare

    async def check():
        with conn:
            legacy_id = conn.execute("INSERT INTO meetings (meeting_name) VALUES ('legacy')").lastrowid
            meeting_id = conn.execute(
                "INSERT INTO meetings (meeting_name, owner_uid) VALUES ('private', 'owner')"
            ).lastrowid
        try:
            assert (await get_meeting(legacy_id, "owner")).status_code == 404
            assert (await get_meeting(meeting_id, "recipient")).status_code == 404
            with conn:
                conn.execute("INSERT INTO meeting_shares VALUES (?, 'recipient')", (meeting_id,))
            assert (await get_meeting(meeting_id, "recipient")).status_code == 200
            assert (await delete_meeting(meeting_id, "recipient")).status_code == 404
            try:
                await list_shares(meeting_id, "recipient")
            except HTTPException as error:
                assert error.status_code == 404
            else:
                raise AssertionError("Recipient accessed owner-only share management")
            assert (await revoke_share(meeting_id, MeetingShare(recipient_uid="recipient"), "owner"))["status"] == "revoked"
            assert (await get_meeting(meeting_id, "recipient")).status_code == 404
            assert b'"meetings":[]' in (await list_meetings("recipient")).body
            with conn:
                conn.execute("INSERT INTO meeting_shares VALUES (?, 'recipient')", (meeting_id,))
            assert (await delete_meeting(meeting_id, "owner"))["status"] == "deleted"
            assert conn.execute("SELECT count(*) FROM meeting_shares WHERE meeting_id = ?", (meeting_id,)).fetchone() == (0,)
        finally:
            with conn:
                conn.execute("DELETE FROM meetings WHERE meeting_id IN (?, ?)", (legacy_id, meeting_id))

    asyncio.run(check())
    print("PASS Locker database policy: private read, view-only grant, revoke, and owner delete cascade")


def check_identity_security():
    from fastapi.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    from main import app
    with TestClient(app) as client, patch("routes.rooms.verify_token", side_effect=test_verify):
        assert client.post("/create-room", json={"meeting_name": "Unauth"}).status_code == 401
        assert client.post("/create-room", headers={"Authorization":"Bearer fixture.host.tampered"}, json={}).status_code == 401
        # Production API unconditionally requires authentication even if a client sends require_auth: false
        default_room_res = client.post(
            "/create-room",
            headers={"Authorization": "Bearer fixture.host.valid"},
            json={"meeting_name": "Default Auth", "require_auth": False},
        )
        assert default_room_res.status_code == 200, default_room_res.text
        default_room_id = default_room_res.json()["room_id"]
        assert default_room_res.json()["requires_auth"] is True
        assert client.get(f"/room/{default_room_id}").json()["requires_auth"] is True
        assert client.post(f"/room/{default_room_id}/request-join", json={"user_name": "Anon"}).status_code == 401
        assert client.get("/meeting-identity").status_code == 401
        bad_invite_join = client.post(
            f"/room/{default_room_id}/request-join",
            headers={"Authorization": "Bearer fixture.other.valid"},
            json={"user_name": "Other", "invite_token": "invalid-token"},
        )
        assert bad_invite_join.status_code == 403
        authed_join = client.post(
            f"/room/{default_room_id}/request-join",
            headers={"Authorization": "Bearer fixture.other.valid"},
            json={"user_name": "Verified Guest"},
        )
        assert authed_join.status_code == 200 and authed_join.json()["status"] == "pending"
        # In-process guest-credential fixture path (not reachable over the public API)
        room, host_id, host_headers = fixture_host(client, "Secure")
        other, other_id, other_headers = fixture_host(client, "Other", "fixture.other.valid")
        join = client.post(f"/room/{room}/request-join", json={"user_id":host_id, "role":"host"}).json()
        guest_id = join["user_id"]
        guest_headers = {"X-Meeting-Guest":join["guest_credential"]}
        assert guest_id != host_id and join["role"] == "participant"
        assert client.post(f"/room/{room}/signaling-ticket", headers=guest_headers).status_code == 403
        assert client.get(f"/room/{room}/pending", headers=other_headers).status_code == 403
        assert client.post(f"/room/{room}/approve/{guest_id}", headers=guest_headers).status_code == 403
        assert client.get(f"/room/{room}/check-approval/{host_id}", headers=guest_headers).status_code == 403
        assert client.post(f"/room/{room}/approve/{guest_id}", headers=host_headers).status_code == 200
        assert client.get(f"/room/{other}/membership", headers=guest_headers).status_code == 403
        assert client.get(f"/room/{room}/membership", headers={"X-Meeting-Guest":join["guest_credential"]+"x"}).status_code == 403
        def rejected(url):
            try:
                with client.websocket_connect(url):
                    raise AssertionError("Unauthorized socket accepted")
            except WebSocketDisconnect as error:
                assert error.code == 1008
        rejected(f"/ws?room_id={room}&user_id={host_id}")
        rejected("/ws?room_id=nonexistent&user_id=host")
        url = ticket_url(client, room, guest_headers)
        rejected(url.replace(room, other))
        with client.websocket_connect(url) as guest:
            assert guest.receive_json()["type"] == "room-users"
            rejected(url)
            with client.websocket_connect(ticket_url(client, room, host_headers)) as host:
                assert guest.receive_json()["type"] == "user-joined"
                assert host.receive_json()["type"] == "room-users"
                guest.send_json({"type":"join-request","userId":"forged","target":host_id})
                guest.send_json({"type":"app-message","appType":"chat-message","sender":host_id,"senderName":"Host","target":host_id,"text":"test"})
                message = host.receive_json()
                assert message["sender"] == guest_id and message["senderName"] != "Host"
                bridge = client.post(f"/room/{room}/collaboration-ticket", headers=guest_headers).json()["ticket"]
                payload = {"ticket":bridge,"clerk_subject":"clerk-guest"}
                assert client.post(f"/room/{room}/collaboration-verify", json=payload).status_code == 403
                secret = "fixture-secret-" + "x"*40
                with patch.dict(os.environ, {"CONNECTVEE_COLLAB_BRIDGE_SECRET":secret}):
                    service = {"X-Collab-Bridge":secret}
                    assert client.post(f"/room/{other}/collaboration-verify", json=payload, headers=service).status_code == 403
                    verified = client.post(f"/room/{room}/collaboration-verify", json=payload, headers=service)
                    assert verified.status_code == 200 and verified.json()["role"] == "participant"
                    import hmac, hashlib, json
                    proof = verified.json()
                    assert hmac.compare_digest(proof["signature"], hmac.new(secret.encode(), proof["assertion"].encode(), hashlib.sha256).hexdigest())
                    claims = json.loads(proof["assertion"])
                    assert (claims["room"], claims["member"], claims["clerk"], claims["role"]) == (room, guest_id, "clerk-guest", "participant")
                    assert client.post(f"/room/{room}/collaboration-verify", json={**payload,"clerk_subject":"clerk-host"}, headers=service).status_code == 403
                    assert client.post(f"/room/{room}/reject/{guest_id}", headers=host_headers).status_code == 200
                    assert client.post(f"/room/{room}/signaling-ticket", headers=guest_headers).status_code == 403
                    assert client.post(f"/room/{room}/collaboration-verify", json=payload, headers=service).status_code == 403
        assert client.get("/meeting-identity").status_code == 401
        assert client.get("/meeting-identity", headers=host_headers).json()["uid"] != client.get("/meeting-identity", headers=other_headers).json()["uid"]
        assert client.delete(f"/room/{room}", headers=guest_headers).status_code == 403
        assert client.delete(f"/room/{room}", headers=other_headers).status_code == 403
        assert client.delete(f"/room/{room}", headers=host_headers).status_code == 200
        assert client.post(f"/room/{room}/signaling-ticket", headers=host_headers).status_code == 404
        # Prove a valid recording grant cannot be used by another authenticated owner.
        with patch("services.locker_auth.verify_token", side_effect=test_verify):
            solo, _, solo_headers = fixture_host(client, "Owner bound")
            with client.websocket_connect(ticket_url(client, solo, solo_headers)) as owner:
                assert owner.receive_json()["type"] == "room-users"
                send_recording(owner, "recording-vote", allowed=True)
                assert owner.receive_json()["eligible"]
                send_recording(owner, "recording-start")
                grant = owner.receive_json()["grant"]
                send_recording(owner, "recording-finish")
                assert not owner.receive_json()["active"]
                upload = {"file": ("test.webm", b"fixture", "video/webm")}
                assert client.post("/save-meeting", headers=other_headers, data={"room_id":solo,"recording_grant":grant}, files=upload).status_code == 403
                save_res = client.post("/save-meeting", headers=solo_headers, data={"room_id":solo,"recording_grant":grant}, files=upload)
                assert save_res.status_code == 200
                saved_id = save_res.json()["meeting_id"]
                assert not owner.receive_json()["active"]
                assert client.post("/save-meeting", headers=solo_headers, data={"room_id":solo,"recording_grant":grant}, files=upload).status_code == 403
            # Create an attended unrecorded meeting -> shows in /meeting-history with has_recording=False
            unrec_room, _, _ = fixture_host(client, "SyncStandup", "fixture.other.valid")
            with client.websocket_connect(ticket_url(client, unrec_room, other_headers)) as unrec_ws:
                assert unrec_ws.receive_json()["type"] == "room-users"
            hist = client.get("/meeting-history", headers=other_headers)
            assert hist.status_code == 200
            standup = next((h for h in hist.json()["history"] if h["room_id"] == unrec_room), None)
            assert standup is not None and standup["has_recording"] is False and standup["saved_meeting_id"] is None
            # Locking Smart Locker blocks /meetings, /meeting/{id}, /meeting-history, and /video/{file} with 423
            assert client.post("/locker/lock", headers=host_headers).json()["locked"] is True
            assert client.get("/locker/status", headers=host_headers).json()["locked"] is True
            assert client.get("/meetings", headers=host_headers).status_code == 423
            assert client.get(f"/meeting/{saved_id}", headers=host_headers).status_code == 423
            assert client.get("/meeting-history", headers=host_headers).status_code == 423
            assert client.get("/video/" + save_res.json()["video_url"], headers=host_headers).status_code == 423
            # Unlock with verified identity restores full access
            assert client.post("/locker/unlock", headers=host_headers).json()["locked"] is False
            assert client.get("/meetings", headers=host_headers).status_code == 200
            assert client.get(f"/meeting/{saved_id}", headers=host_headers).status_code == 200
            # Setting a password on first lock protects Locker with scrypt hash & enforces password on unlock
            assert client.post("/locker/lock", headers=host_headers, json={"password": "short"}).status_code == 422
            lock_pw = client.post("/locker/lock", headers=host_headers, json={"password": "LockerSecret1"})
            assert lock_pw.status_code == 200 and lock_pw.json()["locked"] is True and lock_pw.json()["has_password"] is True
            assert client.get("/locker/status", headers=host_headers).json()["has_password"] is True
            from models.db import conn as locker_db
            host_uid = client.get("/meeting-identity", headers=host_headers).json()["uid"]
            stored_row = locker_db.execute("SELECT password_hash FROM locker_states WHERE uid = ?", (host_uid,)).fetchone()
            assert stored_row and stored_row[0].startswith("scrypt$") and "LockerSecret1" not in stored_row[0]
            assert client.post("/locker/unlock", headers=host_headers).status_code == 400
            assert client.post("/locker/unlock", headers=host_headers, json={"password": "WrongPassword"}).status_code == 403
            assert client.get(f"/meeting/{saved_id}", headers=host_headers).status_code == 423
            assert client.post("/locker/unlock", headers=host_headers, json={"password": "LockerSecret1"}).json()["locked"] is False
            assert client.get(f"/meeting/{saved_id}", headers=host_headers).status_code == 200
            # Changing password requires current password and rejects old password afterwards
            assert client.post("/locker/password", headers=host_headers, json={"current_password": "WrongPassword", "new_password": "NewLockerSecret2"}).status_code == 403
            assert client.post("/locker/password", headers=host_headers, json={"current_password": "LockerSecret1", "new_password": "NewLockerSecret2"}).status_code == 200
            assert client.post("/locker/lock", headers=host_headers).json()["locked"] is True
            assert client.post("/locker/unlock", headers=host_headers, json={"password": "LockerSecret1"}).status_code == 403
            assert client.post("/locker/unlock", headers=host_headers, json={"password": "NewLockerSecret2"}).json()["locked"] is False
            assert client.get(f"/meeting/{saved_id}", headers=host_headers).status_code == 200
    print("PASS identity policy: token tampering (mock verifier), lobby, ticket replay, cross-room access, spoofing, bridge linkage, revocation and host-only room closure")

    # Verify live-path JWT prevalidation (wrong project/expired) & unverified-email rejection in locker_auth
    import base64, json, time as _time
    from services.locker_auth import verify_token as real_verify_token
    def _fake_jwt(claims):
        h = base64.urlsafe_b64encode(json.dumps({"alg": "RS256", "kid": "k1"}).encode()).rstrip(b"=").decode()
        p = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
        return f"{h}.{p}.sig"
    with patch.dict(os.environ, {"FIREBASE_PROJECT_ID": "connectvee-b0bd1"}):
        now_t = int(_time.time())
        try:
            real_verify_token(_fake_jwt({"aud": "connectvee-a5902", "iss": "https://securetoken.google.com/connectvee-a5902", "exp": now_t + 300}))
            raise AssertionError("Old project token must fail validation")
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 401 and "another project" in str(getattr(exc, "detail", "")).lower()
        try:
            real_verify_token(_fake_jwt({"aud": "connectvee-b0bd1", "iss": "https://securetoken.google.com/connectvee-b0bd1", "exp": now_t - 300}))
            raise AssertionError("Expired token must fail validation")
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 401
        unverified_tok = _fake_jwt({"aud": "connectvee-b0bd1", "iss": "https://securetoken.google.com/connectvee-b0bd1", "exp": now_t + 300, "uid": "u-unv", "email_verified": False})
        with patch("google.oauth2.id_token.verify_firebase_token", return_value={"uid": "u-unv", "iss": "https://securetoken.google.com/connectvee-b0bd1", "email_verified": False}), patch("services.locker_auth._has_adc", return_value=False):
            try:
                real_verify_token(unverified_tok)
                raise AssertionError("Unverified email token must fail validation")
            except Exception as exc:
                assert getattr(exc, "status_code", None) == 403 and "verification" in str(getattr(exc, "detail", "")).lower()
    print("PASS Firebase token policy: project mismatch rejection, expiry check, and unverified-email 403 enforcement")


def check_wav_speech_fallback():
    import io
    import wave
    from fastapi.testclient import TestClient
    from main import app
    from routes.rooms import active_rooms

    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(b"\x00\x00" * 8000)
    audio = output.getvalue()
    with TestClient(app) as client, patch("routes.rooms.verify_token", side_effect=test_verify):
        room, host_id, host_headers = fixture_host(client, "Speech")
        other, _, other_headers = fixture_host(client, "Other", "fixture.other.valid")
        url = f"/room/{room}/speech-audio"
        headers = {**host_headers, "Content-Type": "audio/wav"}
        assert client.post(url, headers=headers, content=audio).status_code == 403
        assert client.post(url, headers={"Content-Type": "audio/wav"}, content=audio).status_code == 403
        assert client.post(url, headers={**other_headers, "Content-Type": "audio/wav"}, content=audio).status_code == 403
        with client.websocket_connect(ticket_url(client, room, host_headers)) as socket:
            assert socket.receive_json()["type"] == "room-users"
            assert client.post(url + "?language=invalid", headers=headers, content=audio).status_code == 400
            assert client.post(url, headers=host_headers, content=audio).status_code == 415
            assert client.post(url, headers=headers, content=b"garbage").status_code == 422
            assert client.post(url, headers=headers, content=audio).status_code == 429
            member = active_rooms[room]["members"][host_id]
            member["speech_last"] = float("-inf")
            with patch("routes.rooms.transcribe_wav", side_effect=RuntimeError("unavailable")):
                assert client.post(url, headers=headers, content=audio).status_code == 503
            member["speech_last"] = float("-inf")
            # Only substitute the external provider boundary, not the WAV validation or room authorization.
            with patch("routes.rooms.transcribe_wav", return_value="fixture speech") as provider:
                answer = client.post(url + "?language=en-IN", headers=headers, content=audio)
                assert answer.status_code == 200 and answer.json() == {"text": "fixture speech"}
                provider.assert_called_once_with(audio, "en-IN")
        assert client.post(url, headers=headers, content=audio).status_code == 403
    print("PASS WAV fallback: PCM validation, membership, isolation, rate limit, provider failure and response")


def check_media_tickets_and_production_hardening():
    import io
    import time as _time
    from fastapi.testclient import TestClient
    from main import app, conn, uploads_dir, _resolve_cors_settings
    from services.locker_auth import issue_media_ticket, verify_media_ticket
    from services.utils import save_uploaded_file
    from fastapi import HTTPException, UploadFile

    secret = "test-ticket-secret-value-1234567890"
    with (
        patch.dict(os.environ, {"LOCKER_MEDIA_TICKET_SECRET": secret, "LOCKER_MEDIA_TICKET_TTL_SECONDS": "120"}),
        patch("main.LOCKER_MEDIA_TICKET_TTL_SECONDS", 120),
    ):
        with TestClient(app) as client, patch("services.locker_auth.verify_token", side_effect=test_verify):
            # Health check stays healthy
            assert client.get("/health").status_code == 200
            assert client.get("/health").json()["status"] == "healthy"

            # Create two recordings (one owned by host, one owned by other)
            host_file = "ticket-host.webm"
            other_file = "ticket-other.webm"
            host_path = Path(uploads_dir) / host_file
            other_path = Path(uploads_dir) / other_file
            host_path.write_bytes(b"0123456789abcdef")
            other_path.write_bytes(b"fedcba9876543210")
            try:
                with conn:
                    conn.execute("DELETE FROM locker_states WHERE uid IN ('fixture-host', 'fixture-other')")
                    m_host = conn.execute(
                        "INSERT INTO meetings (meeting_name, video_url, owner_uid) VALUES ('HostRec', ?, 'fixture-host')",
                        (host_file,),
                    ).lastrowid
                    m_other = conn.execute(
                        "INSERT INTO meetings (meeting_name, video_url, owner_uid) VALUES ('OtherRec', ?, 'fixture-other')",
                        (other_file,),
                    ).lastrowid

                host_h = {"Authorization": "Bearer fixture.host.valid"}
                other_h = {"Authorization": "Bearer fixture.other.valid"}

                # Reject cookie-only playback (cross-origin cookie dependency removed)
                assert client.get(
                    f"/video/{host_file}",
                    headers={"Cookie": "connectvee_locker_media=fixture.host.valid"},
                ).status_code == 401

                # Unauthenticated / wrong-user media-session requests fail
                assert client.post("/locker/media-session", json={"meeting_id": m_host}).status_code == 401
                assert client.post("/locker/media-session", headers=other_h, json={"meeting_id": m_host}).status_code == 404

                # Owner requests signed ticket — NO cookie is set
                res = client.post("/locker/media-session", headers=host_h, json={"meeting_id": m_host})
                assert res.status_code == 200, res.text
                assert "set-cookie" not in {k.lower() for k in res.headers.keys()}
                data = res.json()
                assert data["filename"] == host_file
                assert data["expires_in"] == 120
                assert data["video_url"].startswith(f"/video/{host_file}?ticket=")
                ticket = data["ticket"]

                # Valid ticket serves full, HEAD, and HTTP Range requests
                head = client.head(data["video_url"])
                assert head.status_code == 200 and head.headers["content-length"] == "16"
                part = client.get(data["video_url"], headers={"Range": "bytes=2-5"})
                assert (part.status_code, part.content) == (206, b"2345")
                tail = client.get(data["video_url"], headers={"Range": "bytes=-4"})
                assert (tail.status_code, tail.content) == (206, b"cdef")
                assert client.get(data["video_url"], headers={"Range": "bytes=100-"}).status_code == 416

                # Ticket bound to host_file MUST NOT authorize other_file
                assert client.get(f"/video/{other_file}?ticket={ticket}").status_code == 403

                # Tampered / malformed / empty tickets MUST fail
                tampered = ticket[:-1] + ("A" if ticket[-1] != "A" else "B")
                assert client.get(f"/video/{host_file}?ticket={tampered}").status_code == 401
                assert client.get(f"/video/{host_file}?ticket=bad.ticket").status_code == 401
                assert client.get(f"/video/{host_file}?ticket=").status_code == 401

                # Expired ticket MUST fail
                expired_ticket = issue_media_ticket("fixture-host", host_file, ttl_seconds=30)["ticket"]
                with patch("services.locker_auth.time.time", return_value=_time.time() + 120):
                    assert client.get(f"/video/{host_file}?ticket={expired_ticket}").status_code == 401

                # Malformed Authorization header takes precedence over a valid ticket
                assert client.get(
                    data["video_url"],
                    headers={"Authorization": "Basic invalid"},
                ).status_code == 401

                # Locking the Locker immediately invalidates unexpired tickets (423)
                assert client.post("/locker/lock", headers=host_h).status_code == 200
                assert client.get(data["video_url"]).status_code == 423
                assert client.post("/locker/media-session", headers=host_h, json={"meeting_id": m_host}).status_code == 423
                assert client.post("/locker/unlock", headers=host_h).status_code == 200
                assert client.get(data["video_url"], headers={"Range": "bytes=0-1"}).status_code == 206

                # Shared recipient gets a ticket bound to recipient, revoked immediately on DELETE share
                with conn:
                    conn.execute("INSERT INTO meeting_shares VALUES (?, 'fixture-other')", (m_host,))
                rec_res = client.post("/locker/media-session", headers=other_h, json={"meeting_id": m_host})
                assert rec_res.status_code == 200
                rec_url = rec_res.json()["video_url"]
                assert client.get(rec_url, headers={"Range": "bytes=0-3"}).status_code == 206
                with conn:
                    conn.execute("DELETE FROM meeting_shares WHERE meeting_id = ?", (m_host,))
                assert client.get(rec_url, headers={"Range": "bytes=0-3"}).status_code == 404

                # Wrong secret rejects ticket
                with patch.dict(os.environ, {"LOCKER_MEDIA_TICKET_SECRET": "a-completely-different-secret-xyz"}):
                    assert client.get(data["video_url"]).status_code == 401

                # Direct unit check of verify_media_ticket
                assert verify_media_ticket(ticket, host_file) == "fixture-host"

                # Forgot / Reset Smart Locker password requires fresh auth_time and preserves recordings
                with conn:
                    conn.execute(
                        "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                        (m_host, "[00:00:01] Host: Preserved transcript"),
                    )
                assert client.post("/locker/lock", headers=host_h, json={"password": "OldLockerPassword1"}).status_code == 200
                # Unauthenticated rejected
                assert client.post("/locker/password/reset", json={"new_password": "ResetPassword99"}).status_code == 401
                # Missing auth_time rejected
                with patch("main.verify_token", side_effect=test_verify):
                    assert client.post("/locker/password/reset", headers=host_h, json={"new_password": "ResetPassword99"}).status_code == 403
                # Stale auth_time (>5m old) rejected
                def _verify_stale(tok):
                    return {"uid": "fixture-host", "name": "Host", "auth_time": int(_time.time()) - 600}
                with patch("main.verify_token", side_effect=_verify_stale):
                    assert client.post("/locker/password/reset", headers=host_h, json={"new_password": "ResetPassword99"}).status_code == 403
                # Fresh auth_time succeeds, preserves recording + transcript, rejects old password, accepts new
                def _verify_fresh(tok):
                    return {"uid": "fixture-host", "name": "Host", "auth_time": int(_time.time()) - 10}
                with patch("main.verify_token", side_effect=_verify_fresh):
                    assert client.post("/locker/password/reset", headers=host_h, json={"new_password": "short"}).status_code == 422
                    reset_res = client.post("/locker/password/reset", headers=host_h, json={"new_password": "ResetPassword99"})
                    assert reset_res.status_code == 200 and reset_res.json()["has_password"] is True
                assert client.post("/locker/unlock", headers=host_h, json={"password": "OldLockerPassword1"}).status_code == 403
                assert client.post("/locker/unlock", headers=host_h, json={"password": "ResetPassword99"}).status_code == 200
                preserved = client.get(f"/meeting/{m_host}", headers=host_h)
                assert preserved.status_code == 200
                preserved_data = preserved.json()
                assert preserved_data["video_url"] == host_file
                assert "Preserved transcript" in (preserved_data["transcript"] or "")
                assert host_path.is_file() and host_path.read_bytes() == b"0123456789abcdef"
            finally:
                with conn:
                    conn.execute("DELETE FROM meetings WHERE video_url IN (?, ?)", (host_file, other_file))
                host_path.unlink(missing_ok=True)
                other_path.unlink(missing_ok=True)

            # Upload size limit enforcement deletes partial file and returns 413
            oversized = UploadFile(filename="big.webm", file=io.BytesIO(b"x" * 2048))
            before_files = set(Path(uploads_dir).iterdir())
            try:
                save_uploaded_file(oversized, max_bytes=1024)
                raise AssertionError("Oversized upload should have raised 413")
            except HTTPException as exc:
                assert exc.status_code == 413
            assert set(Path(uploads_dir).iterdir()) == before_files

            # CORS policy never combines wildcard '*' with credentials
            with patch("main.IS_PRODUCTION", True), patch.dict(os.environ, {"CORS_ORIGINS": "*"}):
                origins, _, creds = _resolve_cors_settings()
                assert "*" not in origins and creds is False
            with patch("main.IS_PRODUCTION", False), patch.dict(os.environ, {"CORS_ORIGINS": "*"}):
                origins, _, creds = _resolve_cors_settings()
                assert origins == ["*"] and creds is False
            with patch("main.IS_PRODUCTION", True), patch.dict(
                os.environ, {"CORS_ORIGINS": "https://portal.example.com/, https://meeting.example.com"}
            ):
                origins, _, creds = _resolve_cors_settings()
                assert origins == ["https://portal.example.com", "https://meeting.example.com"]
                assert creds is True

    print("PASS signed media tickets (valid/Range/HEAD/expired/tampered/wrong-resource/locked/revoked), upload cap, and CORS policy")


def check_admin_feedback_and_notifications():
    from fastapi.testclient import TestClient
    from main import app
    from models.db import conn
    from routes.admin import provision_admin_user

    # 1. Provision admin securely (password hashed via scrypt, never stored plaintext)
    admin_pw = "FixtureAdmin!2026"
    provision_admin_user("admin@example.com", "Test Admin", admin_pw)
    stored_hash = conn.execute("SELECT password_hash FROM admin_users WHERE email = ?", ("admin@example.com",)).fetchone()[0]
    assert stored_hash.startswith("scrypt$") and admin_pw not in stored_hash

    with TestClient(app) as client:
        # 2. Public feedback submission, validation, optional Firebase UID, and duplicate prevention
        assert client.post("/feedback", json={"name": "", "email": "bad", "message": ""}).status_code == 422
        assert client.post("/feedback", json={"name": "Alice", "email": "not-an-email", "message": "Hello"}).status_code == 400
        fb1_res = client.post("/feedback", json={
            "name": "Alice",
            "email": "alice@example.com",
            "category": "bug",
            "message": "Found a theme glitch on reload.",
            "idempotency_key": "idem-alice-1",
        })
        assert fb1_res.status_code == 200, fb1_res.text
        fb1 = fb1_res.json()
        assert fb1["ok"] is True and fb1["status"] == "new" and fb1["duplicate"] is False

        # Repeating same idempotency_key returns existing entry without creating a duplicate row
        fb1_dup = client.post("/feedback", json={
            "name": "Alice",
            "email": "alice@example.com",
            "category": "bug",
            "message": "Found a theme glitch on reload.",
            "idempotency_key": "idem-alice-1",
        }).json()
        assert fb1_dup["id"] == fb1["id"] and fb1_dup["duplicate"] is True

        with patch("routes.feedback.verify_token", side_effect=test_verify):
            fb2 = client.post(
                "/feedback",
                headers={"Authorization": "Bearer fixture.host.valid"},
                json={"name": "Bob", "email": "bob@example.com", "category": "feature", "message": "Add keyboard shortcuts"},
            ).json()
            assert fb2["ok"] is True

        # 3. Unauthorized access to EVERY admin endpoint must fail (including regular Firebase JWTs!)
        for method, route in (
            ("GET", "/admin/session"),
            ("GET", "/admin/feedback/stats"),
            ("GET", "/admin/feedback"),
            ("GET", f"/admin/feedback/{fb1['id']}"),
            ("PATCH", f"/admin/feedback/{fb1['id']}"),
            ("POST", f"/admin/feedback/{fb1['id']}/notes"),
            ("POST", f"/admin/feedback/{fb1['id']}/replies"),
            ("POST", "/admin/logout"),
        ):
            assert client.request(method, route).status_code == 401
            assert client.request(method, route, headers={"Authorization": "Bearer header.payload.signature"}).status_code == 401
            assert client.request(method, route, headers={"Authorization": "Bearer fixture.host.valid"}).status_code == 401

        # 4. Admin login: wrong password rejected, valid login returns opaque token
        assert client.post("/admin/login", json={"email": "admin@example.com", "password": "wrong-password"}).status_code == 401
        login_res = client.post("/admin/login", json={"email": "admin@example.com", "password": admin_pw})
        assert login_res.status_code == 200, login_res.text
        admin_token = login_res.json()["token"]
        assert "." not in admin_token
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # Session token stored ONLY as SHA-256 hash
        assert conn.execute("SELECT 1 FROM admin_sessions WHERE token_hash = ?", (admin_token,)).fetchone() is None
        assert client.get("/admin/session", headers=admin_headers).json()["admin"]["role"] == "admin"

        # 5. Admin stats, search, filter, sort, pagination, detail, status update, notes, replies
        stats = client.get("/admin/feedback/stats", headers=admin_headers).json()
        assert (stats["total"], stats["new"], stats["pending"], stats["in_progress"], stats["resolved"]) == (2, 2, 0, 0, 0)

        paged = client.get("/admin/feedback?page=1&page_size=1&sort=newest", headers=admin_headers).json()
        assert paged["total"] == 2 and paged["total_pages"] == 2 and len(paged["items"]) == 1

        filtered = client.get("/admin/feedback?status=new&category=bug&q=glitch", headers=admin_headers).json()
        assert filtered["total"] == 1 and filtered["items"][0]["id"] == fb1["id"]

        assert client.patch(f"/admin/feedback/{fb1['id']}", headers=admin_headers, json={"status": "in_progress"}).json()["status"] == "in_progress"
        assert client.patch(f"/admin/feedback/{fb1['id']}", headers=admin_headers, json={"status": "bogus"}).status_code == 400
        assert client.post(f"/admin/feedback/{fb1['id']}/notes", headers=admin_headers, json={"content": "Investigating reload bug"}).status_code == 200
        assert client.post(f"/admin/feedback/{fb1['id']}/replies", headers=admin_headers, json={"message": "Thanks, we reproduced this!"}).status_code == 200

        detail = client.get(f"/admin/feedback/{fb1['id']}", headers=admin_headers).json()
        assert detail["status"] == "in_progress"
        assert len(detail["notes"]) == 1 and detail["notes"][0]["admin_email"] == "admin@example.com"
        assert len(detail["replies"]) == 1 and detail["replies"][0]["delivery_status"] == "recorded"

        detail_bob = client.get(f"/admin/feedback/{fb2['id']}", headers=admin_headers).json()
        assert detail_bob["user_uid"] == "fixture-host"

        stats_after = client.get("/admin/feedback/stats", headers=admin_headers).json()
        assert stats_after["new"] == 1 and stats_after["in_progress"] == 1

        # 6. Admin logout revokes session immediately
        assert client.post("/admin/logout", headers=admin_headers).status_code == 200
        assert client.get("/admin/session", headers=admin_headers).status_code == 401

        # 7. Notification read state: auth required, account isolation, deduplication, persistence
        assert client.get("/notifications/reads").status_code == 401
        with patch("services.locker_auth.verify_token", side_effect=test_verify):
            host_h = {"Authorization": "Bearer fixture.host.valid"}
            other_h = {"Authorization": "Bearer fixture.other.valid"}
            assert client.get("/notifications/reads", headers=host_h).json()["read_ids"] == []
            marked = client.post("/notifications/read", headers=host_h, json={"notification_ids": ["sched-1", "sched-1"]})
            assert marked.status_code == 200 and "sched-1" in marked.json()["read_ids"]
            # Account isolation: User B must still see sched-1 as unread
            assert client.get("/notifications/reads", headers=other_h).json()["read_ids"] == []
            # Mark all read persists across subsequent fetches (refresh/re-login)
            client.post("/notifications/read-all", headers=host_h, json={"notification_ids": ["sched-1", "sched-2", "sched-3"]})
            read_after = set(client.get("/notifications/reads", headers=host_h).json()["read_ids"])
            assert {"sched-1", "sched-2", "sched-3"}.issubset(read_after)

        # 8. Brute-force rate limiting on admin login (1 failure occurred earlier, 7 more hit limit = 8)
        for i in range(7):
            assert client.post("/admin/login", json={"email": "admin@example.com", "password": "bad"}).status_code == 401
        assert client.post("/admin/login", json={"email": "admin@example.com", "password": admin_pw}).status_code == 429

    # 9. PostgreSQL config validation: fail-fast in production, SSL enforced, URL normalization
    from models.platform_store import normalize_postgres_url, validate_platform_db_config
    try:
        validate_platform_db_config(database_url="", is_production=True)
        raise AssertionError("Production must fail fast when DATABASE_URL is missing")
    except RuntimeError as exc:
        assert "DATABASE_URL" in str(exc)

    assert validate_platform_db_config(database_url="", is_production=False) == ("sqlite", None)

    normalized = normalize_postgres_url("postgres://user:pass@ep-demo-pooler.aws.neon.tech/neondb", is_production=True)
    assert normalized.startswith("postgresql://") and "sslmode=require" in normalized

    try:
        normalize_postgres_url("postgresql://user:pass@ep-demo-pooler.aws.neon.tech/neondb?sslmode=disable", is_production=True)
        raise AssertionError("Production must reject sslmode=disable on remote Postgres")
    except RuntimeError as exc:
        assert "sslmode=disable" in str(exc)

    try:
        normalize_postgres_url("mysql://user:pass@host/db", is_production=True)
        raise AssertionError("Non-PostgreSQL URL must be rejected")
    except RuntimeError as exc:
        assert "PostgreSQL" in str(exc)

    # 10. Verify scheduled_meetings CRUD, Locker password preservation, and SigV4 signing
    from models.platform_store import platform_store
    from services.recording_storage import _sigv4_headers
    with patch("routes.scheduled.verify_token", side_effect=test_verify):
        assert client.get("/scheduled-meetings").status_code == 401
        sched_payload = {
            "id": "mtg-test-1",
            "roomId": "room-test-1",
            "title": "Durable Sync",
            "dateTime": "2026-12-25T10:00:00Z",
            "durationMinutes": 30,
            "timeZone": "Asia/Kolkata",
            "participants": ["other@example.com"],
        }
        assert client.post("/scheduled-meetings", headers={"Authorization": "Bearer fixture.host.valid"}, json=sched_payload).status_code == 200
        host_list = client.get("/scheduled-meetings", headers={"Authorization": "Bearer fixture.host.valid"}).json()["meetings"]
        assert len(host_list) == 1 and host_list[0]["id"] == "mtg-test-1"
        # Another user cannot overwrite or delete the host's scheduled meeting
        assert client.post("/scheduled-meetings", headers={"Authorization": "Bearer fixture.other.valid"}, json=sched_payload).status_code == 403
        assert client.delete("/scheduled-meetings/mtg-test-1", headers={"Authorization": "Bearer fixture.other.valid"}).status_code == 404
        assert client.delete("/scheduled-meetings/mtg-test-1", headers={"Authorization": "Bearer fixture.host.valid"}).status_code == 200

    # Verify /health exposes accurate durability metadata without secrets
    health = client.get("/health").json()
    assert health["status"] == "healthy"
    assert health["platform_db"] == "sqlite"
    assert health["recordings_storage"] == "local"
    assert health["active_rooms_mode"] == "in-memory-single-worker"

    # Verify SigV4 header construction for S3/R2 object storage adapter
    signed_url, signed_hdrs = _sigv4_headers(
        method="GET",
        endpoint_url="https://example.r2.cloudflarestorage.com",
        bucket="connectvee-test",
        key="recordings/sample.webm",
        region="auto",
        access_key="AKIAFAKEKEY",
        secret_key="FAKESECRET",
        payload_hash="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        extra_headers={"range": "bytes=0-15"},
    )
    assert signed_url == "https://example.r2.cloudflarestorage.com/connectvee-test/recordings/sample.webm"
    assert signed_hdrs["Authorization"].startswith("AWS4-HMAC-SHA256 ")
    assert "range" in signed_hdrs["Authorization"]

    # Ensure Postgres schema info reports durable state honestly
    sinfo = platform_store.storage_info()
    assert sinfo["active_rooms_mode"] == "in-memory-single-worker"

    print("PASS persistent feedback, admin auth/RBAC/CRUD/rate-limit, notification reads, scheduled meetings, /health metadata, SigV4 R2 adapter, and Postgres fail-fast/SSL policy")


if __name__ == "__main__":
    tests = Path(__file__).resolve().parent
    project = tests.parents[1]

    with TemporaryDirectory(dir=tests, prefix=".backend-smoke-") as directory:
        sandbox = Path(directory)
        backend = sandbox / "backend"
        backend.mkdir(parents=True)
        for filename in ("main.py", "config.py", "__init__.py"):
            shutil.copy2(project / "backend" / filename, backend / filename)
        for name in ("models", "routes", "services", "inclusive"):
            shutil.copytree(
                project / "backend" / name, backend / name,
                ignore=shutil.ignore_patterns("__pycache__"),
            )
        with closing(sqlite3.connect(backend / "meetings.db")) as db:
            db.executescript("""
                CREATE TABLE meetings (
                    meeting_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER REFERENCES users(user_id),
                    meeting_name TEXT,
                    date_time DATETIME DEFAULT CURRENT_TIMESTAMP,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    renamed_at DATETIME,
                    video_url TEXT,
                    audio_url TEXT
                );
                INSERT INTO meetings (meeting_id, meeting_name, video_url)
                VALUES (7, 'Legacy recording', 'legacy.webm');
            """)
        runner = backend / Path(__file__).name
        shutil.copy2(__file__, runner)
        subprocess.run(
            [sys.executable, "-B", "-u", "-c",
             "from run_backend_smoke import check_app, check_inclusive, check_locker_storage_policy, check_recording_consent, check_identity_security, check_wav_speech_fallback, check_media_tickets_and_production_hardening, check_admin_feedback_and_notifications; "
             "check_app(); check_locker_storage_policy(); check_recording_consent(); check_inclusive(); check_identity_security(); check_wav_speech_fallback(); check_media_tickets_and_production_hardening(); check_admin_feedback_and_notifications()"],
            cwd=backend, env={**os.environ, "GROQ_API_KEY": ""}, check=True, timeout=60,
        )
