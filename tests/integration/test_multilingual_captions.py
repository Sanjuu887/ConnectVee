"""Integration checks for multilingual caption languages, room-scoped translation,
WS speech metadata validation, speaker attribution, and room isolation."""
import os
import sys
import tempfile
from pathlib import Path

from fastapi import HTTPException
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))

with tempfile.TemporaryDirectory(prefix="connectvee-captions-", ignore_cleanup_errors=True) as tmp:
    os.environ["BACKEND_DATA_DIR"] = tmp
    os.environ["PLATFORM_DATABASE_URL"] = ""
    os.environ["GROQ_API_KEY"] = ""

    import config  # noqa: E402
    config.DB_FILE = os.path.join(tmp, "captions.db")
    config.UPLOAD_FOLDER = os.path.join(tmp, "uploads")
    config.GROQ_API_KEY = ""

    import main  # noqa: E402
    import routes.rooms as rooms  # noqa: E402
    from inclusive.speech_to_text import LANGUAGES, TRANSLATION_LANG_NAMES  # noqa: E402

    rooms.GROQ_API_KEY = ""

    def fake_verify(token):
        if token == "host-a":
            return {"uid": "uid-host-a", "name": "Host A", "email": "hosta@example.com"}
        if token == "host-b":
            return {"uid": "uid-host-b", "name": "Host B", "email": "hostb@example.com"}
        raise HTTPException(401, "Invalid token")

    rooms.verify_token = fake_verify

    # 1. Language registry covers core meeting & Indic scripts
    for code in ("en-US", "en-IN", "en-GB", "te-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "bn-IN", "mr-IN", "es-ES", "fr-FR", "de-DE"):
        assert code in LANGUAGES, f"Missing speech locale {code}"
    assert "te" in TRANSLATION_LANG_NAMES and "hi" in TRANSLATION_LANG_NAMES
    assert "auto" not in LANGUAGES
    print("PASS multilingual speech and translation language registry")

    client = TestClient(main.app)
    r_a = client.post("/create-room", json={"meeting_name": "Room A"}, headers={"Authorization": "Bearer host-a"}).json()["room_id"]
    r_b = client.post("/create-room", json={"meeting_name": "Room B"}, headers={"Authorization": "Bearer host-b"}).json()["room_id"]
    rooms.active_rooms[r_a]["require_auth"] = False
    rooms.active_rooms[r_b]["require_auth"] = False

    guest_a = client.post(f"/room/{r_a}/request-join", json={"user_name": "Priya Telugu"}).json()
    client.post(f"/room/{r_a}/approve/{guest_a['user_id']}", headers={"Authorization": "Bearer host-a"})

    t_host_a = client.post(f"/room/{r_a}/signaling-ticket", headers={"Authorization": "Bearer host-a"}).json()["ticket"]
    t_guest_a = client.post(f"/room/{r_a}/signaling-ticket", headers={"X-Meeting-Guest": guest_a["guest_credential"]}).json()["ticket"]
    t_host_b = client.post(f"/room/{r_b}/signaling-ticket", headers={"Authorization": "Bearer host-b"}).json()["ticket"]

    # 2. Unauthenticated or non-member cannot use translate-caption
    assert client.post(f"/room/{r_a}/translate-caption", json={"text": "hello", "target_language": "te"}).status_code == 403
    assert client.post(
        f"/room/{r_a}/translate-caption",
        json={"text": "hello", "target_language": "te"},
        headers={"Authorization": "Bearer host-b"},
    ).status_code == 403
    print("PASS translate-caption rejects unauthenticated and cross-room callers")

    with (
        client.websocket_connect(f"/ws?room_id={r_a}&ticket={t_host_a}") as ws_host_a,
        client.websocket_connect(f"/ws?room_id={r_a}&ticket={t_guest_a}") as ws_guest_a,
        client.websocket_connect(f"/ws?room_id={r_b}&ticket={t_host_b}") as ws_host_b,
    ):
        # Drain initial room handshake messages
        for sock in (ws_host_a, ws_guest_a, ws_host_b):
            sock.receive_json()

        # 3. Unsupported speech language rejected cleanly
        bad_lang = client.post(
            f"/room/{r_a}/speech-audio?language=auto",
            headers={"X-Meeting-Guest": guest_a["guest_credential"], "Content-Type": "audio/wav"},
            content=b"\x00" * 100,
        )
        assert bad_lang.status_code == 400
        bad_lang2 = client.post(
            f"/room/{r_a}/speech-audio?language=xx-ZZ",
            headers={"X-Meeting-Guest": guest_a["guest_credential"], "Content-Type": "audio/wav"},
            content=b"\x00" * 100,
        )
        assert bad_lang2.status_code == 400
        print("PASS unsupported speech languages return 400")

        # 4. translate-caption validation + missing API key returns 503 (never fake translation)
        assert client.post(
            f"/room/{r_a}/translate-caption",
            json={"text": "hello", "source_language": "en", "target_language": "xx"},
            headers={"X-Meeting-Guest": guest_a["guest_credential"]},
        ).status_code == 400
        same_lang = client.post(
            f"/room/{r_a}/translate-caption",
            json={"text": "నమస్కారం", "source_language": "te-IN", "target_language": "te"},
            headers={"X-Meeting-Guest": guest_a["guest_credential"]},
        )
        assert same_lang.status_code == 200 and same_lang.json()["translated_text"] == "నమస్కారం"
        no_key = client.post(
            f"/room/{r_a}/translate-caption",
            json={"text": "Hello team", "source_language": "en", "target_language": "te"},
            headers={"X-Meeting-Guest": guest_a["guest_credential"]},
        )
        assert no_key.status_code == 503
        print("PASS translate-caption validates language pairs, handles same-language, and fails safely with 503 when unconfigured")

        # 5. WebSocket speech metadata: server stamps sender/name/serverTs, strips forged/invalid fields, preserves Telugu Unicode
        ws_guest_a.send_json({
            "type": "app-message",
            "appType": "speech",
            "sender": "forged-host-id",
            "senderName": "Forged Name",
            "text": "నమస్కారం అందరికీ",
            "isFinal": False,
            "utteranceId": "u-te-1",
            "language": "te-IN",
            "languageSource": "detected",
        })
        ws_guest_a.send_json({
            "type": "app-message",
            "appType": "speech",
            "text": "నమస్కారం అందరికీ, స్వాగతం",
            "isFinal": True,
            "utteranceId": "u-te-1",
            "language": "te-IN",
            "languageSource": "detected",
        })
        ws_guest_a.send_json({
            "type": "app-message",
            "appType": "speech",
            "text": "Invalid meta stripped",
            "language": "xx-ZZ",
            "languageSource": "forged",
            "utteranceId": "bad id with spaces",
        })

        def next_speech(sock):
            while True:
                msg = sock.receive_json()
                if msg.get("appType") == "speech":
                    return msg

        m1 = next_speech(ws_host_a)
        m2 = next_speech(ws_host_a)
        m3 = next_speech(ws_host_a)

        assert m1["sender"] == guest_a["user_id"] and m1["senderName"] == "Priya Telugu"
        assert m1["text"] == "నమస్కారం అందరికీ" and m1["isFinal"] is False
        assert m1["utteranceId"] == "u-te-1" and m1["language"] == "te-IN" and m1["languageSource"] == "detected"
        assert isinstance(m1["serverTs"], int)

        assert m2["text"] == "నమస్కారం అందరికీ, స్వాగతం" and m2["isFinal"] is True and m2["utteranceId"] == "u-te-1"

        assert "language" not in m3 and "languageSource" not in m3 and "utteranceId" not in m3
        assert m3["isFinal"] is True
        print("PASS WS speech relay preserves Telugu Unicode, validates metadata, and enforces server speaker attribution")

        # 6. Room isolation: Room B host never receives Room A captions
        ws_host_b.send_json({"type": "app-message", "appType": "chat-message", "text": "ping-b"})
        rooms.active_rooms[r_b]["participants"]  # sanity check room B alive
        # Send one speech in Room B and confirm Room A host doesn't receive it
        ws_host_b.send_json({"type": "app-message", "appType": "speech", "text": "Room B only"})
        ws_guest_a.send_json({"type": "app-message", "appType": "speech", "text": "Sentinel A"})
        assert next_speech(ws_host_a)["text"] == "Sentinel A"
        print("PASS caption room isolation between Room A and Room B")
