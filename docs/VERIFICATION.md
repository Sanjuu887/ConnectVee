# ConnectVee Verification Summary

This document outlines how to verify ConnectVee locally, summarizes external provider and hardware test boundaries, and records verified technical milestones across the platform.

---

## 1. Current Verification Commands

Run all commands from the repository root (`ConnectVee/`):

| Check | Command | Coverage |
| --- | --- | --- |
| **Backend Imports** | `python -B backend/scripts/import_check.py` | Verifies FastAPI routes, Inclusive modules, and SQLite models load cleanly |
| **Backend Smoke Suite** | `npm run test:backend` | Room lifecycle, WebSocket signaling, Smart Locker storage/share policy, recording consent, Inclusive endpoints, and WAV fallback (against disposable storage) |
| **Meeting Unit Tests** | `npm run test:meeting` | Client WAV fallback, microphone sync, and ReLive rewind buffer tests |
| **AI Assistant Checks** | `node --check ai-services/assistant/server.js && npm run test:assistant` | AI syntax validation and request lifecycle tests |
| **Collaboration Security** | `npm run test:security` | Collaboration role and admission permission tests |
| **Collaboration Type Check** | `cd frontend/collaboration && npx tsc --noEmit` | TypeScript compilation across Next.js routes and Convex client types |
| **Portal & Meeting Builds** | `npm run build:portal` and `npm run build:meeting` | Vite production bundle compilation |
| **Collaboration Build** | `npm run build:collaboration` | Next.js production route compilation |
| **Browser E2E Suite** | `npm run test:e2e` | Isolated headless Chrome test for recording consent, ReLive rewind, Inclusive Mode, AI Assistant, and Collaboration bridge |

---

## 2. Recent Workspace Verification Checks

Executed on the cleaned repository structure (after removing legacy prototypes and unused assets):

| Check | Observed Result |
| --- | --- |
| `npm run build:portal` | Passed (exit `0`, Vite production bundle built cleanly across 37 active Portal files) |
| `npm run build:meeting` | Passed (exit `0`, Vite production bundle built cleanly) |
| `npx tsc --noEmit` (`frontend/collaboration`) | Passed (exit `0`, zero TypeScript errors) |
| `python -B backend/scripts/import_check.py` | Passed (exit `0`, `import ok`) |
| `node --check ai-services/assistant/server.js` | Passed (exit `0`) |
| `npx convex dev --once` (`frontend/collaboration`) | Passed (exit `0`, Convex functions including `meetingFiles:listRoomFiles` synced to active dev deployment) |

---

## 3. External Provider & Hardware Boundaries

Automated smoke and E2E suites validate core application boundaries locally, while the following flows require live credentials or physical hardware:

- **Firebase Authentication & Smart Locker Sharing**: Live two-account regression requires distinct verified user tokens (`LOCKER_TEST_OWNER_TOKEN` and `LOCKER_TEST_RECIPIENT_TOKEN`), and Admin revocation enforcement (`check_revoked=True`) requires `GOOGLE_APPLICATION_CREDENTIALS`. Without both tokens, `npm run test:backend` runs unauthenticated rejection and DB policy checks while explicitly skipping the two-token Firebase flow.
- **Groq LLM & Whisper Transcription**: Live AI Assistant Q&A, summary regeneration (`/summarize/{meeting_id}`), and Whisper transcription (`whisper-large-v3-turbo`) require `GROQ_API_KEY` in `backend/.env` and `ai-services/assistant/.env`.
- **Brevo Scheduled Invites**: Actual email dispatch requires valid Brevo credentials (`BREVO_API_KEY` / `BREVO_SMTP_KEY`, `BREVO_LOGIN`, `BREVO_FROM_EMAIL`) in `ai-services/assistant/.env`.
- **Collaboration Cloud Services**: Multi-user room editing and document sharing require configured Clerk, Convex, and Liveblocks credentials in `frontend/collaboration/.env.local`.
- **Physical Audio & Camera Hardware**: Automated headless Chrome runs validate canvas capture, consent transitions, and WebSocket message routing, whereas microphone Web Speech accuracy, live Sign-to-Speech camera gestures, and physical two-device speaker echo behavior require interactive testing on real hardware.

---

## 4. Recorded Engineering Milestones & Diagnostics

### A. Synchronized ReLive (Meeting Rewind) & Canvas Recording

- **MediaSource Playback & Echo Prevention**: Browser capture muxes camera-canvas video and mixed room audio into a rolling local buffer (`rewindBuffer.js`), excluding replay frames from capture and muting local STT/mic input during rewind playback to prevent acoustic loopback.
- **Windows Hardware Encoding Finding**: Early headless Chrome captures showed dropped encoded frames under default GPU video encoding (`~3.6–4.0s` decoded timestamp gaps). Passing `--disable-accelerated-video-encode --disable-gpu` (`--software-encode` in E2E scripts / `scripts/recording-browser.ps1`) resolved timestamp gaps in test runs (`243–244` frames, max video gap `~0.054s`, audio max gap `0.0217s` verified via `tests/inspect_recording_timestamps.py --max-video-gap 0.25`).
- **Mutual Room Consent**: Unanimous participant consent is enforced server-side in `backend/services/recording_consent.py`. Any refusal, late join, participant departure, or consent withdrawal invalidates the server `recording_grant` and clears local rewind buffers.

### B. Inclusive Mode (Speech-to-Sign & Sign-to-Speech)

- **Audio & WebSocket Isolation**: FastAPI validates room membership, canonical speaker names, opt-in state, and duplicate suppression across `speech` and `inclusive-sign-caption` messages.
- **WAV Fallback**: Added authenticated `POST /room/{room_id}/speech-audio` (`16 kHz` mono PCM16 WAV validation, per-member rate limits, clean `503` provider-unavailable handling).
- **Remote Audible Delivery**: Verified via isolated browser E2E that recognized sign captions trigger `window.speechSynthesis` read-aloud (`SignedSpeechSpeaker.jsx`) on opted-in remote peers while suppressing self-echo on the signer's client.

### C. Smart Meeting Locker & Security Boundaries

- **Owner & Recipient Isolation**: Verified that unauthenticated requests and non-owner/unshared UID requests receive HTTP `401` or `404` on metadata, byte-range `206` `/video/{filename}` streaming, summary regeneration, and share management routes.
- **Signed Playback Tickets**: Verified short-lived tickets from `/locker/media-session` (`?ticket=...` on `/video/{filename}`) authorize native HTML5 `<video>` byte-range seeking without exposing Firebase bearer tokens in URLs or relying on fragile cross-origin cookies.

### D. Live Provider Connectivity Milestones

- **Groq API & Whisper (`openai/gpt-oss-120b`, `whisper-large-v3-turbo`)**: Verified live model responses for SSE meeting Q&A (`/api/chat`), non-streaming summaries (`/api/chat-simple`), Locker Whisper transcription, summary regeneration (`/summarize/{meeting_id}`), and text translation (`/translate`).
- **Collaboration Bridge & Cloud Sync**: Verified synchronized HMAC `CONNECTVEE_COLLAB_BRIDGE_SECRET` validation (`HTTP 200` for valid secret, `HTTP 403` for mismatch), live Clerk JWT minting, Liveblocks room authorization, and Convex document sharing and host access revocation across two separate authenticated user sessions.

> **Historical Note:** Earlier development checkpoints (December 16–17, 2026) validated the migration from legacy standalone prototypes (`ConnectVee_Integrated`, `ai-backend/`) into the unified workspace structure (`frontend/`, `backend/`, `ai-services/`, `docs/`, `scripts/`, `tests/`). All obsolete prototypes and temporary backup folders were subsequently removed after verification.
