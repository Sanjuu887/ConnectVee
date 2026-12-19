# System Architecture

ConnectVee coordinates five services to deliver authentication, WebRTC video meetings, two-way Inclusive Mode communication, live collaboration, AI assistance, and Smart Meeting Locker persistence. In production, the Portal, Meeting, and Collaboration apps run on **Vercel**, the FastAPI Backend and AI Assistant run on **Render**, and Collaboration state runs on **Convex**.

![ConnectVee System Architecture](assets/connectvee-system-architecture.png)

---

## Active Services & Entry Points

| Service | Port | Entry Point | Primary Responsibility |
| --- | --- | --- | --- |
| **Portal Frontend** | `5173` | `frontend/portal/src/App.jsx` | Cinematic landing page, 3D Infinity centerpiece, Firebase Auth (`/signin`, `/signup`, `/verify-email`, `/forgot-password`), Workspace Dashboard, meeting creation/scheduling, and Light/Dark themes |
| **Meeting Frontend** | `5174` | `frontend/meeting/src/App.jsx` | Pre-join lobby, WebRTC peer mesh (`MeetingUI`), Inclusive Mode, ReLive (`RewindPanel`), AI Assistant drawer, Collaboration launcher, and Smart Meeting Locker pages |
| **Collaboration Workspace** | `3000` | `frontend/collaboration/src/app/` | Clerk + Convex + Liveblocks workspace with signed room-admission bridge (`/api/meeting-admission`), shared documents/presentations/whiteboards, and role-based permissions |
| **FastAPI Backend** | `8000` | `backend/main.py` | Room REST APIs, Smart Locker SQLite storage (`backend/meetings.db`), HTTP byte-range video streaming, Groq Whisper transcription, AI summaries, and translation |
| **Room & WebRTC Signaling** | `8000` | `backend/routes/rooms.py` | Host-moderated lobby admission, one-use signaling and collaboration tickets, WebSocket relay (`/ws`), `host-mute-all`, and room-wide recording consent |
| **Inclusive Mode Router** | `8000` | `backend/routes/inclusive.py` | Vocabulary capability discovery, Speech-to-Sign sequence translation, GIF clip caching, and MediaPipe/TCN tracker assets |
| **AI Assistant Service** | `3001` | `ai-services/assistant/server.js` | Streamed Groq Q&A (SSE), optional SerpAPI web search, TTS audio synthesis, meeting scheduling (`scheduled_meetings.json`), Brevo email invitations, and portal feedback API |

---

## Unified Session & Security Boundaries

1. **Identity & Authentication**:
   - Users register, verify their email, and sign in on the **Portal Frontend (`5173`)** via Firebase Authentication.
   - Hosts create authenticated rooms (`POST /create-room`) and access Smart Locker endpoints with a Firebase Bearer ID token, verified cryptographically on FastAPI via Google X.509 RS256 certificates (or `firebase-admin` revocation checks when configured).
2. **Moderated Lobby & Signed Tickets**:
   - Guests request room admission via `/lobby/:roomId` (`POST /room/{room_id}/request-join`) and receive an opaque `X-Meeting-Guest` credential scoped to that room.
   - Approved participants exchange their credential for short-lived, one-use HMAC-signed tickets from `/room/{room_id}/signaling-ticket` (WebSocket `/ws`) and `/room/{room_id}/collaboration-ticket` (Collaboration admission). Embedded Collaboration sessions retain a stable Convex client, refresh admission JWTs before expiry, and retry transient disconnects (`bridge-convex-provider.tsx`, `bridge-recovery.ts`).
3. **Server-Attributed WebSocket Signaling**:
   - All WebRTC signaling, live chat, speech messages, `inclusive-sign-caption` messages, emoji reactions, collaboration invites, and `host-mute-all` commands pass through `WS /ws` in `backend/routes/rooms.py`, where the backend enforces room membership, host privileges, and canonical sender names.
4. **Recording Consent & One-Use Save Grants**:
   - Mutual recording consent runs server-side per room. Any participant leaving, joining late, or withdrawing consent immediately invalidates the active grant and clears local rewind buffers.
   - Uploading a finalized recording (`POST /save-meeting`) requires both verified host Firebase ownership and a one-use server `recording_grant`.
5. **Smart Locker Privacy & Storage**:
   - Saved recordings reside in `backend/uploads/` with account-scoped metadata, transcripts, summaries, and attendance records in SQLite (`backend/meetings.db`).
   - Media playback uses short-lived signed playback tickets (`?ticket=...` from `/locker/media-session`) bound to the authenticated user and recording, alongside owner-only UID share/revoke controls, personal Locker password lock/unlock, and re-authenticated password reset (`POST /locker/password/reset`).
6. **Repository Layout Note**:
   - All documentation paths are relative to the repository root. Historical standalone prototypes and local backup folders (including `.cleanup-checkpoint/` and `ConnectVee_Integrated/`) have been removed after completing integration into `backend/` and `frontend/`.
