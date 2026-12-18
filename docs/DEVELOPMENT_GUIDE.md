# Development Guide

Start with the root [README](../README.md) for full installation and quick-start instructions. All workspace commands below run from the repository root (`ConnectVee/`).

---

## Running Services Separately

If you prefer separate terminals instead of `npm run dev`, start the backend services first:

```powershell
npm run dev:backend   # FastAPI backend (:8000)
npm run dev:ai        # Express AI Assistant & email service (:3001)
npm run dev:collab    # Next.js Collaboration workspace (:3000)
npm run dev:login     # Portal React + Vite (:5173)
npm run dev:meeting   # Meeting React + Vite (:5174)
```

---

## Service Configuration Overview

Copy each service's `.env.example` template into its local environment file (all secret `.env*` files are gitignored):

| Process | Local File | Key Variables |
| --- | --- | --- |
| **Portal Frontend** | `frontend/portal/.env` | `VITE_FIREBASE_*` keys, plus optional `VITE_MEETING_APP_URL`, `VITE_BACKEND_URL`, `VITE_AI_BACKEND_URL` |
| **Meeting Frontend** | `frontend/meeting/.env.local` | Optional `VITE_LOGIN_APP_URL`, `VITE_COLLAB_APP_URL` |
| **FastAPI Backend** | `backend/.env` | `BACKEND_HOST`, `BACKEND_PORT`, `BACKEND_RELOAD`, `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS`, `LOCKER_SECURE_COOKIE`, `CORS_ORIGINS`, `GROQ_API_KEY`, `GROQ_MODEL`, `CONNECTVEE_COLLAB_BRIDGE_SECRET` |
| **AI Assistant** | `ai-services/assistant/.env` | `PORT`, `CORS_ORIGINS`, `GROQ_API_KEY`, `AI_MODEL`, optional `SERPAPI_KEY`, `BREVO_API_KEY`, `BREVO_SMTP_KEY`, `BREVO_LOGIN`, `BREVO_FROM_EMAIL`, `CONNECTVEE_MEETING_BACKEND_URL` |
| **Collaboration Workspace** | `frontend/collaboration/.env.local` | Clerk keys, `NEXT_PUBLIC_CONVEX_URL`, `LIVEBLOCKS_SECRET_KEY`, `CONNECTVEE_COLLAB_BRIDGE_SECRET`, `CONNECTVEE_MEETING_BACKEND_URL`, optional LiveKit keys |

> **Collaboration Font & Dependencies:** `frontend/collaboration` uses bundled local font `src/app/fonts/GeistVF.woff` (no runtime dependency on external Google Fonts). To restore locked Collaboration packages cleanly, run `npm --prefix frontend/collaboration ci --legacy-peer-deps`.

> **Convex Functions Sync:** After modifying files under `frontend/collaboration/convex/`, push changes to your dev deployment with `npx convex dev --once` (or `npx convex deploy` for production) from inside `frontend/collaboration`.

---

## Verification & Build Commands

```powershell
# Quick syntax, import & type checks
python -B backend/scripts/import_check.py
node --check ai-services/assistant/server.js
Push-Location frontend/collaboration ; .\node_modules\.bin\tsc.cmd --noEmit --incremental false ; Pop-Location

# Production builds
npm run build:portal
npm run build:meeting
npm run build:collaboration

# Unit & integration tests
npm run test:backend
npm run test:meeting
npm run test:assistant
npm run test:security

# Headless Chrome E2E verification
node tests/e2e/meeting_consent_browser.mjs --isolated-services --inclusive
node tests/e2e/meeting_consent_browser.mjs --isolated-services --assistant-only
node tests/e2e/meeting_consent_browser.mjs --isolated-services --software-encode --locker-save
```

---

## Troubleshooting

- **Hardware Frame Loss in Canvas Recording:** Chromium hardware video encoders can drop captured frames on Windows during canvas capture. Pass `--software-encode` to E2E capture scripts or launch Chrome using `powershell -File scripts/recording-browser.ps1` (`--disable-accelerated-video-encode --disable-gpu`).
- **Port Conflicts (`3000`, `3001`, `5173`, `5174`, `8000`):** Run `node scripts/kill-ports.js` before launching `npm run dev`.
- **Vite Proxy Target Overrides:** Export `CONNECTVEE_MEETING_HTTP_TARGET`, `CONNECTVEE_MEETING_WS_TARGET`, and `CONNECTVEE_AI_HTTP_TARGET` before starting `frontend/meeting` when testing against non-default backend ports.
- **Local HTTP Smart Locker Cookies:** Set `LOCKER_SECURE_COOKIE=0` in `backend/.env` for local `http://localhost` development where browsers reject `Secure` cookies; keep `LOCKER_SECURE_COOKIE=1` behind HTTPS in production.
- **Camera & Microphone Access:** Browsers require `localhost` or HTTPS (`@vitejs/plugin-basic-ssl`) for `getUserMedia` camera and microphone permissions.
