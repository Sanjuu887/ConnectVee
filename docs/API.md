# HTTP and WebSocket API Reference

FastAPI publishes interactive OpenAPI schemas at `http://localhost:8000/docs`. In local development, the Meeting Frontend (`:5174`) proxies `/api/*` to FastAPI (`:8000`), `/ws-backend` to `ws://127.0.0.1:8000`, and `/ai-api/*` to the AI Assistant (`:3001`).

---

## 1. FastAPI Backend (`:8000`)

### Rooms, Lobby & Real-Time Signaling (`backend/routes/rooms.py`)

| Method & Endpoint | Auth / Credential | Purpose |
| --- | --- | --- |
| `POST /create-room` | Firebase Bearer | Create an authenticated meeting room (`room_id`, host session) |
| `GET /meeting-identity` | Firebase Bearer | Validate current Firebase identity for meeting/Locker sessions |
| `GET /room/{room_id}` | Public (room lookup) | Read room metadata, participant count, and active mode |
| `DELETE /room/{room_id}` | Host Bearer | Close an active room |
| `PATCH /room/{room_id}/schedule` | Internal / Host | Update scheduled room timing metadata |
| `POST /room/{room_id}/request-join` | Public / Optional Bearer | Request admission in the Pre-Join Lobby and receive a guest credential (supports `rejoin: true` from Lobby to atomically evict stale sockets, revoke old tickets, and switch unlocked mode) |
| `POST /room/{room_id}/cancel-join` | Guest / Bearer | Cancel a pending lobby join request |
| `POST /room/{room_id}/mode` | Member credential | Lock/confirm participant Normal / Inclusive mode before WS connect (returns `423` when switching while locked) |
| `GET /room/{room_id}/pending` | Host Bearer | List pending lobby join requests |
| `POST /room/{room_id}/approve/{user_id}` | Host Bearer | Approve a pending participant |
| `POST /room/{room_id}/reject/{user_id}` | Host Bearer | Reject a pending participant |
| `GET /room/{room_id}/check-approval/{user_id}` | Guest credential | Poll lobby approval status |
| `GET /room/{room_id}/membership` | Member credential | Verify room membership status |
| `POST /room/{room_id}/signaling-ticket` | Member credential | Mint a short-lived, one-use WebSocket `/ws` ticket |
| `POST /room/{room_id}/collaboration-ticket` | Member credential | Mint a signed admission ticket for Collaboration (`:3000`) |
| `GET /room/{room_id}/collaboration-state` | Member credential | Read active room collaboration state & member statuses |
| `POST /room/{room_id}/collaboration-share` | Host Bearer | Start/broadcast collaboration document or whiteboard (`share_type: "whiteboard"`, 60 s cooldown) invite to room members |
| `POST /room/{room_id}/collaboration-respond` | Member credential | Accept or decline a room collaboration invitation |
| `POST /room/{room_id}/collaboration-access` | Host Bearer | Grant or revoke participant collaboration access |
| `POST /room/{room_id}/collaboration-verify` | Bridge secret | Internal endpoint for Collaboration workspace ticket verification |
| `POST /room/{room_id}/speech-audio` | Member credential | Bounded 16 kHz mono PCM16 WAV fallback transcription (`audio/wav`; supports English, Indic, and major global BCP-47 locales) |
| `POST /room/{room_id}/translate-caption` | Connected member | Optional text-only live caption translation via Groq LLM (`503` when `GROQ_API_KEY` is unset; preserves original transcript) |
| `WS /ws?room_id=...&ticket=...` | One-use WS ticket | WebRTC offer/answer/ICE relay, `room-users`/`user-joined`, `media-update`, `host-mute-all`, recording consent, `speech` (with validated `isFinal`, `utteranceId`, `language`, `languageSource`, `serverTs`), `inclusive-sign-caption`, `chat-message`, `emoji-reaction`, and collaboration state events |

### Inclusive Mode (`backend/routes/inclusive.py`)

| Method & Endpoint | Purpose |
| --- | --- |
| `GET /inclusive/capabilities` | Return supported Speech-to-Sign words (`52`) and Sign-to-Speech recognition labels (`20`) |
| `POST /inclusive/translate` | Sequence English text into validated sign gloss tokens and clip URLs |
| `GET /inclusive/clips/{filename}` | Serve `.mp4` sign clips or cached OpenCV/Pillow `.gif` animations (`202` while generating) |
| `GET /inclusive/tracker/*` | Serve static MediaPipe Holistic assets and TCN classifier files (`model.json`, weights binary) |

### Analytics & Error Monitoring (`backend/routes/analytics.py`)

| Method & Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /analytics/event` | Public (rate-limited, allowlisted) | Ingest client-observable events (`page_view`, auth outcomes, client failures); excludes bots & `/admin` traffic and rejects server-authoritative events |
| `POST /analytics/error` | Public (rate-limited, sanitized) | Ingest sanitized frontend runtime/UI errors (strips JWTs, Bearer headers, emails, JSON-quoted secrets, `AIza...` keys, query strings) |
| `GET /admin/analytics/overview` | Admin Bearer | Overview KPIs, UTC trend series, tracking start date, and Firebase Auth user totals (when Admin SDK is configured) |
| `GET /admin/analytics/website` | Admin Bearer | Unique visitors, page views, new vs returning split, conversion rate, and top pages |
| `GET /admin/analytics/users` | Admin Bearer | Firebase registered totals, signup/login events, DAU/WAU/MAU, and returning users |
| `GET /admin/analytics/meetings` | Admin Bearer | Server-authoritative meetings, joins, collaboration, AI assistant, and recording activity |
| `GET /admin/analytics/errors` | Admin Bearer | Error summary, trends, top recurring fingerprints, and filtered/paginated error logs |
| `POST /admin/analytics/cleanup` | Admin Bearer | Prune expired analytics events and error logs (`event_days`, `error_days`) |

### Smart Meeting Locker, Playback & AI Summarization (`backend/main.py`)

| Method & Endpoint | Auth / Credential | Purpose |
| --- | --- | --- |
| `GET /health` | Public | Backend health check (`{"status": "healthy"}`) |
| `POST /save-meeting` | Host Bearer + `recording_grant` | Upload consented recording, persist SQLite record, and trigger Groq Whisper transcription + summary |
| `GET /meetings` | Firebase Bearer | List owned and shared recordings for the signed-in user |
| `GET /meeting-history` | Firebase Bearer | List attended meetings from attendance records |
| `GET /meeting/{meeting_id}` | Owner / Shared UID Bearer | Fetch recording metadata, transcript, and AI summary |
| `DELETE /delete-meeting/{meeting_id}` | Owner Bearer | Delete a recording and associated media file |
| `GET /meeting/{meeting_id}/shares` | Owner Bearer | List recipient UIDs with view access |
| `POST /meeting/{meeting_id}/shares` | Owner Bearer | Grant read-only Locker access to a recipient Firebase UID |
| `DELETE /meeting/{meeting_id}/shares` | Owner Bearer | Revoke a recipient UID's Locker access |
| `POST /locker/media-session` | Firebase Bearer | Issue a short-lived signed playback ticket (`?ticket=...`) bound to the user and recording |
| `DELETE /locker/media-session` | Authenticated | Lock the user's Locker session and clear any legacy media cookie |
| `GET /video/{filename}` (`GET` / `HEAD`) | Playback ticket / Bearer | Stream saved `.mp4`/`.webm` recordings with HTTP byte-range (`206`) support |
| `GET /locker/status` | Firebase Bearer | Check Locker lock status and password setup |
| `POST /locker/password` | Firebase Bearer | Set or update personal Locker lock password |
| `POST /locker/password/reset` | Fresh Firebase Bearer | Reset Locker password after main-account re-authentication (`auth_time` ≤ 5 min) without deleting existing recordings |
| `POST /locker/lock` | Firebase Bearer | Lock personal Smart Meeting Locker |
| `POST /locker/unlock` | Firebase Bearer | Unlock personal Smart Meeting Locker |
| `POST /summarize/{meeting_id}` | Owner Bearer | Regenerate structured AI summary via Groq LLM |
| `POST /translate` | Firebase Bearer | Translate saved meeting text into a target language |

---

## 2. AI Assistant & Scheduler Service (`:3001`)

Defined in `ai-services/assistant/server.js`:

| Method & Endpoint | Purpose |
| --- | --- |
| `GET /health` | Check Express AI service readiness and active model |
| `POST /api/chat` | Stream AI answers via Server-Sent Events (SSE) grounded in live meeting transcripts (plus optional SerpAPI web search) |
| `POST /api/chat-simple` | Non-streaming JSON AI response for recap/Q&A requests |
| `POST /api/tts` | Synthesize spoken audio for AI responses |
| `POST /api/schedule` | Create scheduled meeting records (`scheduled_meetings.json`) and dispatch Brevo email invitations |
| `GET /api/schedule` | Retrieve scheduled meetings |
| `DELETE /api/schedule/:id` | Delete a scheduled meeting entry |
| `POST /api/schedule/:id/retry-invites` | Retry failed email invitation deliveries for a scheduled meeting |
| `POST /api/feedback` | Handle Portal contact and feedback form submissions |

---

## 3. Collaboration Workspace (`:3000`)

Defined in `frontend/collaboration/src/app/api/` and `frontend/collaboration/convex/`:

| Interface | Purpose |
| --- | --- |
| `POST /api/meeting-admission` | Exchange a FastAPI `collaboration-ticket` and signed bridge token for room admission |
| `GET` / `POST /api/livekit-token` | Generate LiveKit room tokens (when `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` are configured) |
| `POST /api/liveblocks-auth` | Authenticate authorized room participants for real-time Liveblocks document editing |
| **Convex Functions** (`convex/meetings.ts`, `documents.ts`, `meetingFiles.ts`, `accessRequests.ts`) | Real-time room state, file upload/tab selection, view/edit role enforcement, and access-request approval |
