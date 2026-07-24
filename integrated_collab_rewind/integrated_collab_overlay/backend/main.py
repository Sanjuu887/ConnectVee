from fastapi import Request, Form, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse, JSONResponse

from fastapi import FastAPI, UploadFile, File, Response
from fastapi.middleware.cors import CORSMiddleware

from models.db import conn, cur
from services.utils import save_uploaded_file

import sys
import os
import json
import uuid
import threading
import sqlite3
import re

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from datetime import datetime
from config import DB_FILE

# ── Groq API (same key as ai-backend) ──
GROQ_API_KEY = os.environ.get(
    "GROQ_API_KEY",
    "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",
)
GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"


def _call_groq(messages: list, max_tokens: int = 1024, temperature: float = 0.5) -> str:
    """Call Groq chat completion API and return the text response."""
    import urllib.request
    import urllib.error

    payload = json.dumps({
        "model": GROQ_MODEL,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
    })
    req = urllib.request.Request(
        GROQ_API_URL,
        data=payload.encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ConnectVee App",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    return body["choices"][0]["message"]["content"].strip()


def _generate_summary_background(meeting_id: int, client_transcript: str, video_filename: str):
    """Run in a background thread: generated AI transcript if needed, then AI summary."""
    import httpx
    
    transcript = client_transcript
    try:
        # 1. Fallback to AI Transcription if live browser transcript is missing
        if not transcript or not transcript.strip():
            print(f"[Summarize] No live transcript. Transcribing video {video_filename} via Groq...")
            video_path = os.path.join(os.path.dirname(__file__), "uploads", video_filename)
            if not os.path.exists(video_path):
                print(f"[Summarize] Video file not found: {video_path}")
                return

            with open(video_path, "rb") as f:
                files = {"file": (video_filename, f, "audio/webm")}
                data = {
                    "model": "whisper-large-v3-turbo", 
                    "response_format": "verbose_json"
                }
                headers = {"Authorization": f"Bearer {GROQ_API_KEY}"}
                
                resp = httpx.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers=headers,
                    files=files,
                    data=data,
                    timeout=180.0
                )
            
            if resp.status_code == 200:
                resp_json = resp.json()
                segments = resp_json.get("segments", [])
                lines = []
                for s in segments:
                    start = s.get("start", 0)
                    h = int(start // 3600)
                    m = int((start % 3600) // 60)
                    sec = int(start % 60)
                    text = s.get("text", "").strip()
                    lines.append(f"[{h:02d}:{m:02d}:{sec:02d}] Speaker: {text}")
                
                transcript = "\n".join(lines) if lines else resp_json.get("text", "")
                
                if transcript.strip():
                    db = sqlite3.connect(DB_FILE)
                    db.execute("PRAGMA foreign_keys = ON")
                    db.execute(
                        "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                        (meeting_id, transcript),
                    )
                    db.commit()
                    db.close()
                    print(f"[Summarize] Transcribed via Groq Whisper ({len(transcript)} chars)")
                else:
                    print("[Summarize] Whisper returned empty transcript.")
                    return
            else:
                print(f"[Summarize] Groq Whisper API failed: {resp.text}")
                return

        if not transcript or not transcript.strip():
            return

        # 2. Generate AI Summary using LLM
        print(f"[Summarize] Generating summary for meeting {meeting_id}...")
        messages = [
            {
                "role": "system",
                "content": (
                    "You are an expert meeting assistant. Analyze the following meeting "
                    "transcript and provide a clear, structured summary in clean Markdown.\n\n"
                    "Include these sections:\n"
                    "## Summary\nA concise 2-3 sentence overview.\n\n"
                    "## Key Points\n- Important points discussed\n\n"
                    "## Decisions Made\n- Any decisions agreed upon\n\n"
                    "## Action Items\n- Follow-up tasks identified\n\n"
                    "## Next Steps\nBrief note on what happens next.\n\n"
                    "If a section has no content, write \"None identified\".\n"
                    "Be professional and concise. Remove filler/small talk."
                ),
            },
            {"role": "user", "content": f"Here is the transcript:\n---\n{transcript[:5000]}\n---"},
        ]
        summary = _call_groq(messages)
        # Clean any residual HTML-like tags
        summary = re.sub(r"<[^>]+>", "", summary).strip()

        # Save to DB using a separate connection (thread-safe)
        db = sqlite3.connect(DB_FILE)
        db.execute("PRAGMA foreign_keys = ON")
        db.execute(
            "INSERT INTO summaries (meeting_id, content) VALUES (?, ?)",
            (meeting_id, summary),
        )
        db.commit()
        db.close()
        print(f"[Summarize] Summary saved for meeting {meeting_id} ({len(summary)} chars)")
    except Exception as e:
        print(f"[Summarize] Error for meeting {meeting_id}: {e}")

app = FastAPI()

from fastapi.staticfiles import StaticFiles

_cors_origins = os.environ.get("CORS_ORIGINS", "*")
ALLOWED_ORIGINS = [o.strip() for o in _cors_origins.split(",")] if _cors_origins != "*" else ["*"]

print(f"[main.py] CORS allowed_origins = {ALLOWED_ORIGINS}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ========================
# Room Management
# ========================

active_rooms = {}

lobby_requests = {}

@app.post("/create-room")
async def create_room(request: Request):

    body = await request.json()

    meeting_name = body.get("meeting_name", "Untitled Meeting")
    host_name = body.get("host_name", "Host")

    room_id = str(uuid.uuid4())[:8]

    active_rooms[room_id] = {
        "name": meeting_name,
        "host": host_name,
        "participants": {},
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }

    return {"room_id": room_id, "meeting_name": meeting_name}


@app.get("/room/{room_id}")
async def check_room(room_id: str):

    if room_id in active_rooms:

        room = active_rooms[room_id]

        return {
            "exists": True,
            "room_id": room_id,
            "meeting_name": room["name"],
            "host": room["host"],
            "participant_count": len(room["participants"]),
        }

    return {"exists": False}


# ========================
# Lobby
# ========================

@app.post("/room/{room_id}/request-join")
async def request_join(room_id: str, request: Request):

    if room_id not in active_rooms:
        return {"error": "Room not found", "status": "room_not_found"}

    body = await request.json()

    user_name = body.get("user_name", "Guest")
    user_id = body.get("user_id", f"guest-{uuid.uuid4().hex[:6]}")
    mode = body.get("mode", "normal")

    if room_id not in lobby_requests:
        lobby_requests[room_id] = {}

    lobby_requests[room_id][user_id] = {
        "name": user_name,
        "mode": mode,
        "status": "pending",
        "requested_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }

    room = active_rooms[room_id]
    host_id = room.get("host")

    if host_id and host_id in room.get("participants", {}):

        try:
            await room["participants"][host_id].send_json({
                "type": "join-request",
                "userId": user_id,
                "userName": user_name,
                "mode": mode,
            })
        except:
            pass

    return {"status": "pending", "user_id": user_id}


@app.get("/room/{room_id}/pending")
async def get_pending_requests(room_id: str):

    if room_id not in lobby_requests:
        return {"requests": []}

    pending = []

    for uid, info in lobby_requests[room_id].items():

        if info["status"] == "pending":

            pending.append({
                "user_id": uid,
                "name": info["name"],
                "mode": info["mode"],
                "requested_at": info["requested_at"],
            })

    return {"requests": pending}


@app.post("/room/{room_id}/approve/{user_id}")
async def approve_join(room_id: str, user_id: str):

    if room_id in lobby_requests and user_id in lobby_requests[room_id]:

        lobby_requests[room_id][user_id]["status"] = "approved"

        return {"status": "approved"}

    return {"error": "Request not found"}


@app.post("/room/{room_id}/reject/{user_id}")
async def reject_join(room_id: str, user_id: str):

    if room_id in lobby_requests and user_id in lobby_requests[room_id]:

        lobby_requests[room_id][user_id]["status"] = "rejected"

        return {"status": "rejected"}

    return {"error": "Request not found"}


@app.get("/room/{room_id}/check-approval/{user_id}")
async def check_approval(room_id: str, user_id: str):

    if room_id not in lobby_requests or user_id not in lobby_requests[room_id]:
        return {"status": "not_found"}

    info = lobby_requests[room_id][user_id]

    return {"status": info["status"], "mode": info.get("mode", "normal")}


# ========================
# WebRTC Signaling (FIXED)
# ========================

@app.websocket("/ws")
async def websocket_signaling(websocket: WebSocket):

    room_id = websocket.query_params.get("room_id")
    user_id = websocket.query_params.get("user_id")

    if not room_id or not user_id:
        await websocket.close(code=1008)
        return

    await websocket.accept()

    if room_id not in active_rooms:

        active_rooms[room_id] = {
            "name": "Meeting",
            "host": user_id,
            "participants": {},
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }

    room = active_rooms[room_id]

    existing_users = list(room["participants"].keys())

    room["participants"][user_id] = websocket

    for uid, ws in room["participants"].items():

        if uid != user_id:

            try:
                await ws.send_json({
                    "type": "user-joined",
                    "userId": user_id
                })
            except:
                pass

    await websocket.send_json({
        "type": "room-users",
        "users": existing_users,
        "roomName": room["name"]
    })

    try:

        while True:

            message = await websocket.receive_json()

            message["sender"] = user_id

            target = message.get("target")

            if target:

                if target in room["participants"]:

                    try:
                        await room["participants"][target].send_json(message)
                    except:
                        pass

            else:

                for uid, ws in room["participants"].items():

                    if uid != user_id:

                        try:
                            await ws.send_json(message)
                        except:
                            pass

    except WebSocketDisconnect:
        pass

    finally:

        if user_id in room["participants"]:
            del room["participants"][user_id]

        for uid, ws in room["participants"].items():

            try:
                await ws.send_json({
                    "type": "user-left",
                    "userId": user_id
                })
            except:
                pass

        if not room["participants"]:
            del active_rooms[room_id]


# ========================
# Save / List / Delete Meetings (Smart Locker)
# ========================

@app.post("/save-meeting")
async def save_meeting(
    file: UploadFile = File(...),
    meeting_name: str = Form("Untitled Meeting"),
    client_transcript: str = Form(None),
):
    """Save a recorded meeting video + optional transcript to the locker."""
    try:
        file_id, filepath = save_uploaded_file(file)
        # Store just the filename so the /video/<filename> endpoint can serve it
        video_filename = os.path.basename(filepath)

        cur.execute(
            "INSERT INTO meetings (meeting_name, video_url) VALUES (?, ?)",
            (meeting_name, video_filename),
        )
        meeting_id = cur.lastrowid

        # Persist the client-side transcript if provided
        if client_transcript:
            cur.execute(
                "INSERT INTO transcripts (meeting_id, content) VALUES (?, ?)",
                (meeting_id, client_transcript),
            )

        conn.commit()

        # Kick off AI transcription + summary generation in background
        t = threading.Thread(
            target=_generate_summary_background,
            args=(meeting_id, client_transcript, video_filename),
            daemon=True,
        )
        t.start()

        return {"status": "ok", "meeting_id": meeting_id, "video_url": video_filename}
    except Exception as e:
        print(f"[save-meeting] Error: {e}")
        conn.rollback()
        return Response(status_code=500, content=str(e))


@app.get("/meetings")
async def list_meetings():
    """Return all saved meetings for the Meeting Locker page."""
    cur.execute(
        "SELECT meeting_id, meeting_name, video_url, created_at FROM meetings ORDER BY created_at DESC"
    )
    rows = cur.fetchall()
    meetings = [
        {
            "meeting_id": r[0],
            "meeting_name": r[1],
            "video_url": r[2],
            "created_at": r[3],
        }
        for r in rows
    ]
    return {"meetings": meetings}


@app.delete("/delete-meeting/{meeting_id}")
async def delete_meeting(meeting_id: int):
    """Delete a meeting and its associated files from the locker."""
    cur.execute("SELECT video_url FROM meetings WHERE meeting_id = ?", (meeting_id,))
    row = cur.fetchone()
    if not row:
        return Response(status_code=404, content="Meeting not found")

    # Remove underlying video file
    video_filename = row[0]
    if video_filename:
        video_path = os.path.join(uploads_dir, video_filename)
        if os.path.isfile(video_path):
            try:
                os.remove(video_path)
            except Exception as e:
                print(f"[delete-meeting] Could not remove file: {e}")

    # Cascade deletes transcripts, summaries, notes via FK ON DELETE CASCADE
    cur.execute("DELETE FROM meetings WHERE meeting_id = ?", (meeting_id,))
    conn.commit()
    return {"status": "deleted", "meeting_id": meeting_id}


@app.get("/meeting/{meeting_id}")
async def get_meeting(meeting_id: int):
    """Return full details of a single meeting (video, transcript, summary)."""
    cur.execute(
        "SELECT meeting_id, meeting_name, video_url, created_at FROM meetings WHERE meeting_id = ?",
        (meeting_id,),
    )
    row = cur.fetchone()
    if not row:
        return Response(status_code=404, content="Meeting not found")

    result = {
        "meeting_id": row[0],
        "meeting_name": row[1],
        "video_url": row[2],
        "created_at": row[3],
        "transcript": None,
        "summary": None,
    }

    # Fetch transcript
    cur.execute(
        "SELECT content FROM transcripts WHERE meeting_id = ? ORDER BY transcript_id DESC LIMIT 1",
        (meeting_id,),
    )
    t_row = cur.fetchone()
    if t_row:
        result["transcript"] = t_row[0]

    # Fetch summary
    cur.execute(
        "SELECT content FROM summaries WHERE meeting_id = ? ORDER BY summary_id DESC LIMIT 1",
        (meeting_id,),
    )
    s_row = cur.fetchone()
    if s_row:
        result["summary"] = s_row[0]

    return result


@app.post("/summarize/{meeting_id}")
async def summarize_meeting(meeting_id: int):
    """Manually (re)generate AI summary for a meeting."""
    cur.execute("SELECT content FROM transcripts WHERE meeting_id = ? LIMIT 1", (meeting_id,))
    row = cur.fetchone()
    if not row or not row[0]:
        return JSONResponse(status_code=400, content={"error": "No transcript available to summarize"})

    transcript = row[0]
    try:
        messages = [
            {
                "role": "system",
                "content": (
                    "You are an expert meeting assistant. Analyze the following meeting "
                    "transcript and provide a clear, structured summary in clean Markdown.\n\n"
                    "Include these sections:\n"
                    "## Summary\nA concise 2-3 sentence overview.\n\n"
                    "## Key Points\n- Important points discussed\n\n"
                    "## Decisions Made\n- Any decisions agreed upon\n\n"
                    "## Action Items\n- Follow-up tasks identified\n\n"
                    "## Next Steps\nBrief note on what happens next.\n\n"
                    "If a section has no content, write \"None identified\".\n"
                    "Be professional and concise. Remove filler/small talk."
                ),
            },
            {"role": "user", "content": f"Here is the transcript:\n---\n{transcript[:5000]}\n---"},
        ]
        summary = _call_groq(messages)
        summary = re.sub(r"<[^>]+>", "", summary).strip()

        # Upsert summary
        cur.execute("DELETE FROM summaries WHERE meeting_id = ?", (meeting_id,))
        cur.execute("INSERT INTO summaries (meeting_id, content) VALUES (?, ?)", (meeting_id, summary))
        conn.commit()
        return {"status": "ok", "summary": summary}
    except Exception as e:
        print(f"[summarize] Error: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.post("/translate")
async def translate_text(request: Request):
    """Translate text to a target language using Groq LLM."""
    body = await request.json()
    text = body.get("text", "")
    target_language = body.get("target_language", "en")
    source_language = body.get("source_language", "en")

    if not text:
        return JSONResponse(status_code=400, content={"error": "No text provided"})
    if target_language == source_language:
        return {"translated_text": text}

    # Map language codes to full names for better LLM output
    LANG_NAMES = {
        "en": "English", "ta": "Tamil", "te": "Telugu", "hi": "Hindi",
        "ja": "Japanese", "ko": "Korean", "zh": "Chinese", "es": "Spanish",
        "fr": "French", "de": "German", "ar": "Arabic", "pt": "Portuguese",
        "ru": "Russian",
    }
    target_name = LANG_NAMES.get(target_language, target_language)

    try:
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are a professional translator. Translate the following text to {target_name}. "
                    "Output ONLY the translated text, nothing else. Preserve all formatting including "
                    "markdown headers (##), bullet points (-), and line breaks."
                ),
            },
            {"role": "user", "content": text},
        ]
        translated = _call_groq(messages, max_tokens=2048, temperature=0.3)
        return {"translated_text": translated}
    except Exception as e:
        print(f"[translate] Error: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


# ========================
# Health Check
# ========================

@app.get("/health")
async def health_check():
    return {"status": "healthy"}


# ========================
# Video Streaming
# ========================

uploads_dir = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(uploads_dir, exist_ok=True)

@app.get("/video/{filename}")
async def stream_video(filename: str, request: Request):

    filepath = os.path.join(uploads_dir, filename)

    if not os.path.isfile(filepath):
        return Response(status_code=404)

    file_size = os.path.getsize(filepath)

    def iterfile(path,start,end):

        with open(path,"rb") as f:

            f.seek(start)

            remaining=end-start+1

            while remaining>0:

                data=f.read(min(65536,remaining))

                if not data:
                    break

                remaining-=len(data)

                yield data

    range_header=request.headers.get("Range")

    media_type="video/mp4" if filename.endswith(".mp4") else "video/webm"

    if not range_header:

        return StreamingResponse(
            iterfile(filepath,0,file_size-1),
            media_type=media_type
        )

    range_header=range_header.replace("bytes=","")

    start,end=range_header.split("-")

    start=int(start)

    end=int(end) if end else file_size-1

    return StreamingResponse(
        iterfile(filepath,start,end),
        status_code=206,
        headers={
            "Content-Range":f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges":"bytes"
        },
        media_type=media_type
    )


app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

# ── Serve avatar11 dataset & sign mapping ──
avatar_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "avatar11"))
dataset_dir = os.path.join(avatar_dir, "dataset")
os.makedirs(dataset_dir, exist_ok=True)
app.mount("/dataset", StaticFiles(directory=dataset_dir), name="dataset")

# ── Serve ASL Model ──
asl_model_dir = os.path.abspath(os.path.join(avatar_dir, "asl", "asl-browser", "model"))
app.mount("/asl/model", StaticFiles(directory=asl_model_dir), name="asl_model")


@app.get("/dataset-status")
async def get_dataset_status():
    dataset_exists = os.path.exists(dataset_dir)
    directories = []
    fbx_count = 0
    if dataset_exists:
        try:
            for item in os.listdir(dataset_dir):
                item_path = os.path.join(dataset_dir, item)
                if os.path.isdir(item_path):
                    directories.append(item)
                    for f in os.listdir(item_path):
                        if f.lower().endswith(".fbx"):
                            fbx_count += 1
        except Exception as e:
            print(f"Error checking dataset status: {e}")
    
    return {
        "exists": dataset_exists,
        "sign_folders_count": len(directories),
        "fbx_files_count": fbx_count,
        "is_ready": fbx_count > 0
    }


@app.get("/sign-mapping")
async def get_sign_mapping():
    mapping_path = os.path.join(avatar_dir, "signMapping.json")
    if os.path.isfile(mapping_path):
        with open(mapping_path, "r", encoding="utf-8") as f:
            return json.load(f)
    return JSONResponse(status_code=404, content={"error": "Sign mapping not found"})


if __name__ == "__main__":

    import uvicorn

    host=os.environ.get("BACKEND_HOST","0.0.0.0")
    port=int(os.environ.get("BACKEND_PORT",8000))

    print(f"[main.py] running on {host}:{port}")

    uvicorn.run("main:app",host=host,port=port,reload=True,ws="websockets")