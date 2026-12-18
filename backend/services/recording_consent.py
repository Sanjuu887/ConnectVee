"""Participant-wise recording consent for the currently connected signaling participants."""

from secrets import compare_digest, token_urlsafe

from fastapi import HTTPException, WebSocketDisconnect


def recording_state(room):
    return room.setdefault("recording", {"votes": {}, "grant": None, "revision": 0})


def invalidate_recording(room):
    state = room.get("recording")
    if state is not None:
        state["grant"] = None
        state["revision"] += 1


async def publish_recording_state(room, recipient=None):
    state = recording_state(room)
    votes = {uid: state["votes"].get(uid) for uid in room["participants"]}
    consented_uids = [uid for uid, vote in votes.items() if vote is True]
    excluded_uids = [uid for uid, vote in votes.items() if vote is not True]
    grant = state["grant"]
    active = bool(grant) and bool(consented_uids) and not state.get("finished")
    revision = state["revision"]
    session = state.get("session") if active else None
    host = room["recording_host"]
    eligible = bool(consented_uids)
    for uid, socket in list(room["participants"].items()):
        if recipient is not None and uid != recipient:
            continue
        can_start = uid == host
        try:
            await socket.send_json({
                "type": "app-message",
                "appType": "room-recording-state",
                "revision": revision,
                "votes": votes,
                "consentedUids": consented_uids,
                "excludedUids": excluded_uids,
                "active": active,
                "eligible": eligible,
                "canStart": can_start,
                "session": session,
                "grant": grant if can_start else None,
            })
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass


async def handle_recording_message(room, uid, action, message):
    state = recording_state(room)
    if action == "recording-status-request":
        await publish_recording_state(room, uid)
        return
    if action == "recording-vote" and isinstance(message.get("allowed"), bool):
        vote = message["allowed"]
        state["votes"][uid] = vote
        if not vote and not any(state["votes"].get(peer) is True for peer in room["participants"]):
            state["grant"] = None
        state["revision"] += 1
    elif action == "recording-start" and uid == room["recording_host"]:
        if state["grant"] is None and any(state["votes"].get(peer) is True for peer in room["participants"]):
            state["grant"] = token_urlsafe(32)
            state["session"] = token_urlsafe(12)
            state["finished"] = False
            state["revision"] += 1
    elif action == "recording-finish" and uid == room["recording_host"] and state["grant"]:
        state["finished"] = True
        state["revision"] += 1
    elif action == "recording-cancel" and uid == room["recording_host"]:
        invalidate_recording(room)
    await publish_recording_state(room)


def require_recording_grant(room, grant, *, ready_to_save=False):
    state = room.get("recording", {}) if room else {}
    current = state.get("grant")
    if not current or not grant or not grant.isascii() or not compare_digest(current, grant):
        raise HTTPException(403, "An active room recording grant is required")
    votes = state.get("votes", {})
    if not any(votes.get(peer) is True for peer in room.get("participants", {})) and not any(
        vote is True for vote in votes.values()
    ):
        raise HTTPException(403, "At least one participant must consent to save a recording")
    if ready_to_save and not state.get("finished"):
        raise HTTPException(403, "Finish the consented recording before saving it")
