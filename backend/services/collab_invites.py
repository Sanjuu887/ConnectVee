"""Room-scoped collaboration invitations, access status, and host revocation."""

from time import monotonic

from fastapi import HTTPException, WebSocketDisconnect


def collab_state(room):
    return room.setdefault(
        "collab_invite",
        {
            "active": False,
            "revision": 0,
            "documentTitle": "",
            "fileId": None,
            "hostId": room.get("recording_host") or "",
            "hostName": room.get("host", "Host"),
            "statuses": {},
            "updatedAt": 0,
        },
    )


def _member_rows(room, state):
    rows = []
    statuses = state["statuses"]
    for member_id, member in room["members"].items():
        if member.get("status") != "approved":
            continue
        is_host = member.get("role") == "host"
        status = "accepted" if is_host else statuses.get(member_id, "invited" if not state["active"] else "pending")
        rows.append(
            {
                "memberId": member_id,
                "name": member.get("name", "Participant"),
                "role": member.get("role", "participant"),
                "status": status,
                "connected": member_id in room["participants"],
            }
        )
    return rows


def build_collab_payload(room, member_id):
    state = collab_state(room)
    member = room["members"].get(member_id)
    is_host = bool(member and member.get("role") == "host")
    my_status = "accepted" if is_host else state["statuses"].get(
        member_id,
        "pending" if state["active"] else "invited",
    )
    payload = {
        "type": "app-message",
        "appType": "room-collaboration-state",
        "revision": state["revision"],
        "active": bool(state["active"]),
        "documentTitle": state["documentTitle"],
        "fileId": state["fileId"],
        "hostId": state["hostId"],
        "hostName": state["hostName"],
        "myStatus": my_status,
        "updatedAt": state["updatedAt"],
    }
    if is_host:
        payload["members"] = _member_rows(room, state)
    return payload


async def publish_collab_state(room, recipient=None):
    for uid, socket in list(room["participants"].items()):
        if recipient is not None and uid != recipient:
            continue
        try:
            await socket.send_json(build_collab_payload(room, uid))
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass


async def start_collab_invite(room, host_member, document_title: str, file_id=None):
    state = collab_state(room)
    clean_title = (document_title or "Shared Collaboration Document").strip()[:200] or "Shared Collaboration Document"
    new_doc = (
        not state["active"]
        or (file_id and file_id != state.get("fileId"))
        or clean_title != state.get("documentTitle")
    )
    state["active"] = True
    state["documentTitle"] = clean_title
    state["fileId"] = str(file_id)[:128] if file_id else state.get("fileId")
    state["hostId"] = host_member["id"]
    state["hostName"] = host_member.get("name", "Host")
    state["statuses"][host_member["id"]] = "accepted"
    for member_id, member in room["members"].items():
        if member_id == host_member["id"] or member.get("status") != "approved":
            continue
        current = state["statuses"].get(member_id)
        if current == "revoked":
            continue
        if current != "accepted" and (new_doc or current != "declined"):
            state["statuses"][member_id] = "pending"
    state["revision"] += 1
    state["updatedAt"] = int(monotonic() * 1000)
    await publish_collab_state(room)
    return state


async def respond_collab_invite(room, member, action: str):
    state = collab_state(room)
    if not state["active"]:
        raise HTTPException(404, "No active collaboration invitation")
    if member.get("role") == "host":
        state["statuses"][member["id"]] = "accepted"
        return build_collab_payload(room, member["id"])
    if state["statuses"].get(member["id"]) == "revoked":
        raise HTTPException(403, "Collaboration access was revoked by the host")
    if action == "accept":
        state["statuses"][member["id"]] = "accepted"
    elif action == "decline":
        state["statuses"][member["id"]] = "declined"
    else:
        raise HTTPException(400, "Invalid collaboration response")
    state["revision"] += 1
    state["updatedAt"] = int(monotonic() * 1000)
    await publish_collab_state(room)
    return build_collab_payload(room, member["id"])


async def update_collab_member_access(room, target_member_id: str, action: str):
    state = collab_state(room)
    target = room["members"].get(target_member_id)
    if not target or target.get("status") != "approved":
        raise HTTPException(404, "Participant not found in meeting")
    if target.get("role") == "host":
        raise HTTPException(400, "Host access cannot be revoked")
    if action == "revoke":
        state["statuses"][target_member_id] = "revoked"
        room["collaboration"] = {
            k: v for k, v in room["collaboration"].items() if v["member"] != target_member_id
        }
        active_collab = room.get("active_collab_members")
        if isinstance(active_collab, set):
            active_collab.discard(target_member_id)
    elif action in ("restore", "reinvite", "invite"):
        state["statuses"][target_member_id] = "pending"
        state["active"] = state["active"] or bool(state["documentTitle"])
    else:
        raise HTTPException(400, "Invalid collaboration access action")
    state["revision"] += 1
    state["updatedAt"] = int(monotonic() * 1000)
    await publish_collab_state(room)
    return _member_rows(room, state)


def sync_late_joiner_collab(room, user_id: str):
    state = room.get("collab_invite")
    if not state or not state.get("active"):
        return False
    member = room["members"].get(user_id)
    if not member or member.get("status") != "approved":
        return False
    if member.get("role") == "host":
        state["statuses"][user_id] = "accepted"
    elif state["statuses"].get(user_id) not in ("accepted", "revoked"):
        state["statuses"][user_id] = "pending"
    state["revision"] += 1
    return True


def is_collab_revoked(room, member_id: str) -> bool:
    state = room.get("collab_invite")
    if not state:
        return False
    return state["statuses"].get(member_id) == "revoked"


async def handle_collab_presence(room, room_id: str, member, state: str) -> bool:
    """Broadcast room-scoped Collaboration open/close notifications with deduplication."""
    if state not in ("joined", "left"):
        return False
    active = room.setdefault("active_collab_members", set())
    member_id = member["id"]
    if state == "joined":
        if member_id in active:
            return False
        active.add(member_id)
    else:
        if member_id not in active:
            return False
        active.discard(member_id)

    payload = {
        "type": "app-message",
        "appType": "room-collaboration-presence",
        "roomId": room_id,
        "action": state,
        "memberId": member_id,
        "memberName": member.get("name", "Participant"),
    }
    for uid, socket in list(room["participants"].items()):
        if uid == member_id:
            continue
        try:
            await socket.send_json(payload)
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass
    return True


async def clear_collab_presence(room, room_id: str, member) -> bool:
    return await handle_collab_presence(room, room_id, member, "left")
