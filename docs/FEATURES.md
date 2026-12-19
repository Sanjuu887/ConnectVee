# ConnectVee Features

This document summarizes the implemented capabilities across ConnectVee, where they live in the codebase, and current functional boundaries.

---

## Feature Summary Matrix

| Feature | Status | Primary Modules |
| --- | --- | --- |
| **Inclusive Mode (Speech-to-Sign & Sign-to-Speech)** | Implemented | `frontend/meeting/src/features/inclusive/InclusivePanel.jsx`, `SignedSpeechSpeaker.jsx`, `backend/inclusive/`, `backend/routes/inclusive.py` |
| **AI Meeting Assistant** | Implemented | `frontend/meeting/src/components/AIAssistantPanel.jsx`, `ai-services/assistant/server.js` |
| **Live Captions** | Implemented | `frontend/meeting/src/components/LiveCaptionsBar.jsx`, `backend/routes/rooms.py` |
| **Live Collaboration** | Implemented | `frontend/meeting/src/components/MeetingUI.jsx`, `backend/services/collab_invites.py`, `frontend/collaboration/src/app/`, `frontend/collaboration/convex/` |
| **ReLive – Meeting Rewind** | Implemented | `frontend/meeting/src/components/RewindPanel.jsx`, `frontend/meeting/src/hooks/useCanvasCapture.js`, `backend/services/recording_consent.py` |
| **Smart Meeting Locker** | Implemented | `frontend/meeting/src/pages/MeetingLockerPage.jsx`, `MeetingDetailPage.jsx`, `frontend/meeting/src/features/locker/ShareControls.jsx`, `backend/main.py` |
| **Meeting Scheduling & Email Invites** | Implemented | `frontend/portal/src/components/auth/Dashboard.jsx`, `ai-services/assistant/server.js`, `emailService.js` |
| **Real-Time Multilingual Speech-to-Speech** | Planned | Not yet implemented (post-meeting `/translate` text translation is active inside Smart Locker) |

---

## 1. Inclusive Mode

ConnectVee supports two-way communication between hearing and Deaf or hard-of-hearing callers inside the same WebRTC room:

- **Live Mode Switching**: Users can choose **Normal Mode** or **Inclusive Mode** in `PreJoinStudio` and toggle Inclusive Mode on or off anytime during an active meeting via the `TopBar`.
- **Speech-to-Sign**: Captures spoken English (via browser `SpeechRecognition`, manual phrase entry, or bounded 16 kHz mono PCM16 WAV fallback), maps tokens across `52` English entries in `backend/inclusive/speech_to_sign.py`, and plays synchronized `.mp4`/`.gif` sign animations sequentially in `InclusivePanel.jsx`.
- **Sign-to-Speech**: Runs MediaPipe Holistic + a 24-frame dilated Temporal Convolutional Network (`sign-classifier.js`) in the browser across `20` trained signs, publishes server-attributed captions over WebSocket, and optionally speaks remote signs aloud via `SignedSpeechSpeaker.jsx` without audio loopback.

See [docs/INCLUSIVE_MODE.md](INCLUSIVE_MODE.md) for the full technical pipeline.

---

## 2. AI Meeting Assistant

- **Context-Aware Q&A**: Streams concise answers via SSE (`POST /api/chat`) using the active room's speaker-attributed transcript.
- **Summaries & Action Items**: Dedicated actions recap recent points and generate structured meeting takeaways on demand.
- **Spoken Output (TTS)**: Supports voice playback (`POST /api/tts` with browser `window.speechSynthesis` fallback) and stops playback cleanly when toggled off, closed, or switched across tabs.
- **Privacy First**: AI answers remain private to the user unless explicitly confirmed for sharing into group chat.

---

## 3. Live Captions

- Enabled by default when entering a meeting room and toggleable anytime from the meeting controls (persisted in browser storage).
- Merges both spoken speech captions and recognized Sign-to-Speech captions into one attribution-verified transcript timeline (`LiveCaptionsBar.jsx`).

---

## 4. Live Collaboration

- Launches a room-isolated Next.js workspace (`:3000`) featuring shared rich-text documents (TipTap), presentations, whiteboards, and file uploads (`meetingFiles.ts`).
- **Automatic Invitations & Sync**: When the host opens collaboration, all connected room members—and late joiners—receive an automatic in-meeting invitation with **Accept** and **Decline** actions.
- **Permission Model**: Accepting grants **View Only** access by default; participants can submit edit requests, hosts manage active viewers/editors and revoke access immediately (`collab_invites.py` + Convex guards), and documents remain strictly scoped per meeting room. Embedded ticket sessions automatically refresh JWTs and recover from transient disconnects without losing workspace state (`bridge-recovery.ts`).

---

## 5. ReLive – Meeting Rewind

- Uses browser-local `MediaRecorder` over a `1280×720` (`16:9`) aspect-ratio-preserving canvas (`useCanvasCapture.js`, `containFit` for single participant, multi-participant grids, and screen sharing) and mixed room audio alongside a rolling rewind timeline buffer (`rewindBuffer.js`).
- Individuals can seek backward, pause, adjust playback speed, and return to live independently without disturbing other participants.
- Protected by a server-enforced mutual recording consent state machine (`backend/services/recording_consent.py`): joining, leaving, or declining consent clears buffered capture and revokes the host's save grant.

---

## 6. Smart Meeting Locker

- Authenticated archive for consented recordings stored against each user's Firebase UID in SQLite (`backend/meetings.db`) and local media storage (`backend/uploads/`).
- **Transcription & Summaries**: Uses Groq Whisper (`whisper-large-v3-turbo`) to transcribe saved recordings and Groq LLM (`openai/gpt-oss-120b`) to build structured summaries (with owner-triggered summary regeneration via `POST /summarize/{meeting_id}`).
- **Playback, Search & Export**: Streams recordings using short-lived signed playback tickets (`?ticket=...` from `POST /locker/media-session`) with byte-range (`206`) seeking, search/filter controls (`All`, `My Recordings`, `Shared`), recent attended history, post-meeting translation (`POST /translate`), and `.txt` / `.md` exports.
- **Access & Lock Controls**: Owners can grant/revoke read-only access by recipient Firebase UID, lock/unlock their personal Locker (`POST /locker/lock`, `/locker/unlock`), enter through the Portal **Open Locker** password gate, and reset a forgotten Locker password via fresh main-account re-authentication (`POST /locker/password/reset`) while preserving existing recordings.

---

## 7. Meeting Scheduling & Email Invitations

- Hosts can schedule future meetings from the Portal Dashboard by setting title, date, start time, duration, and participant email addresses.
- `ai-services/assistant/emailService.js` dispatches ConnectVee-branded HTML invitation emails (via Brevo API / SMTP) with room codes, localized timestamps, retry support (`POST /api/schedule/:id/retry-invites`), and invite URLs that preserve room parameters through Portal authentication.
