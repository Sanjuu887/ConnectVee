# ConnectVee

**Communicate Conversations Beyond Boundaries**

ConnectVee is an AI-powered, inclusive video conferencing platform that brings online meetings, sign-language communication, AI assistance, and real-time collaboration into one place. It helps Deaf, hard-of-hearing, and hearing participants communicate and collaborate naturally inside the same meeting room.

**Live Demo:** [https://connectvee-portal.vercel.app/](https://connectvee-portal.vercel.app/)

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Problem Statement](#2-problem-statement)
- [3. Our Solution](#3-our-solution)
- [4. How ConnectVee Works](#4-how-connectvee-works)
- [5. Key Features](#5-key-features)
- [6. Technology Stack](#6-technology-stack)
- [7. System Architecture](#7-system-architecture)
- [8. Project Structure](#8-project-structure)
- [9. Prerequisites](#9-prerequisites)
- [10. Installation](#10-installation)
- [11. Environment Configuration](#11-environment-configuration)
- [12. Running the Project](#12-running-the-project)
- [13. Team MeetEX](#13-team-meetex)
- [14. Achievement](#14-achievement)
- [15. Future Scope](#15-future-scope)
- [Additional Documentation](#additional-documentation)

---

## 1. Project Overview

Online meetings should be accessible to everyone, regardless of hearing ability or communication needs. ConnectVee brings the core meeting workflow together in one unified platform:

- Video conferencing and live speaker-attributed captions
- Two-way Speech-to-Sign and Sign-to-Speech communication
- AI-powered meeting assistance
- Shared documents, presentations, and whiteboards for real-time collaboration
- Individual time-travel playback (ReLive) and consent-backed recording
- Secure archive storage, transcripts, and summaries in Smart Meeting Locker

The goal is to make online meetings more accessible, interactive, and productive without forcing participants to juggle separate tools.

---

## 2. Problem Statement

Traditional video conferencing platforms leave several everyday gaps:

- **Communication Barriers**: Deaf and hearing participants struggle to communicate naturally together inside the same live meeting.
- **Accessibility Limitations**: One-way captions alone do not provide a complete two-way sign-language communication experience.
- **Lost Meeting Information**: Key decisions, explanations, and follow-ups are hard to recover once a fast-paced call ends.
- **Fragmented Collaboration**: Teams often have to switch between separate apps for video calls, shared documents, whiteboards, and chat.
- **Recording and Privacy Concerns**: Participants need clear recording consent during meetings and controlled access to saved content afterward.

---

## 3. Our Solution

ConnectVee combines communication, accessibility, and collaboration into one connected workspace. By integrating two-way sign-and-speech workflows, a quiet AI meeting assistant, live collaborative editing, individual meeting rewind, and a permission-controlled Smart Meeting Locker, participants can join, collaborate, and review sessions in a single flow.

---

## 4. How ConnectVee Works

1. **Create an Account**: Users register and verify their email or sign in through the ConnectVee Portal.
2. **Create or Join a Meeting**: A host starts a new room or schedules a session and shares the invitation link.
3. **Enter the Meeting**: Participants test their camera and microphone in the pre-join lobby, select **Normal Mode** or **Inclusive Mode**, and join after host approval when required.
4. **Communicate and Collaborate**: Attendees use live video, captions, Inclusive Mode, AI Meeting Assistant, ReLive rewind, and the Collaboration workspace inside one room.
5. **Review the Meeting**: With room recording consent granted, saved recordings, transcripts, and AI-generated summaries are available in **Smart Meeting Locker**.

---

## 5. Key Features

### 5.1 Inclusive Mode

Supports two-way communication between hearing and Deaf or hard-of-hearing participants through two workflows:

- **Speech-to-Sign**: Converts supported spoken English or manually entered phrases into sign-language animation clips displayed sequentially through an avatar.
- **Sign-to-Speech**: Recognizes supported signs through a webcam and converts them into attributed captions and spoken output for opted-in listeners.

### 5.2 AI Meeting Assistant

- Answers questions using the live meeting transcript via SSE streaming.
- Generates discussion recaps and action items.
- Supports spoken answers through Text-to-Speech (TTS).
- Keeps responses private to the user unless explicitly confirmed for sharing in meeting chat.

### 5.3 Live Collaboration

- Provides shared documents, presentations, whiteboards, and room file sharing.
- Supports real-time multi-user editing and live presence.
- Automatically sends room invitations when the host opens collaboration, shares a document, or starts drawing/adding content on the shared whiteboard (with cooldown deduplication).
- Enforces host-controlled permissions (View Only default, edit requests, and Manage Access / revocation).

### 5.4 ReLive – Meeting Rewind

- Lets individual participants review earlier portions of an active meeting without interrupting others.
- Provides pause, backward seeking, playback-speed controls, and return-to-live.
- Operates only when mutual room-wide recording consent is enabled.

### 5.5 Smart Meeting Locker

- Stores consented meeting recordings and metadata in a personal authenticated archive.
- Generates full transcripts and structured AI summaries.
- Supports owner-controlled sharing and revocation by user UID.
- Lets users lock and unlock their personal Locker (with main-account re-authenticated password reset that preserves existing recordings) and export notes in `.txt` and `.md` formats.

### 5.6 Admin Analytics & Error Monitoring

- Available inside `/admin` under **Analytics & Monitoring** (separate admin authentication, RBAC-protected).
- Tracks first-party anonymous website traffic (excluding bots and admin routes), auth outcomes, server-authoritative meeting/collaboration/assistant/recording counts, live Firebase Auth registered-user totals (when Admin SDK credentials are configured), and sanitized runtime/API error logs.
- Backed by schema migration v3 (`analytics_meta`, `analytics_events`, `monitoring_errors`); set `ANALYTICS_HASH_SALT` in production for stable visitor/user hashes across restarts. See [docs/PRODUCTION_OPERATIONS.md](docs/PRODUCTION_OPERATIONS.md).

> **Additional Capabilities & Scope Note:** ConnectVee also includes live speaker-attributed captions, peer-to-peer WebRTC video conferencing, and meeting scheduling with Brevo email invitations. Real-time multilingual speech-to-speech translation is not currently implemented; the active release focuses on English sign-and-speech workflows and post-meeting text translation inside Smart Meeting Locker.

---

## 6. Technology Stack

| Component | Technologies |
| --- | --- |
| **Portal Frontend** | React, Vite, Tailwind CSS, React Router |
| **Meeting Frontend** | React, Vite, WebRTC, Web Speech API |
| **Collaboration** | Next.js, TypeScript, Clerk, Convex, Liveblocks |
| **Backend** | Python, FastAPI, Uvicorn, WebSockets |
| **AI Assistant** | Node.js, Express, Groq SDK |
| **Authentication** | Firebase Authentication, Clerk |
| **Database & Storage** | SQLite (`meetings.db`), Convex, Local Media Storage |
| **AI Processing** | Groq LLM (`openai/gpt-oss-120b`), Groq Whisper (`whisper-large-v3-turbo`) |
| **Sign Recognition** | MediaPipe Holistic, Temporal Convolutional Network (TCN) |
| **Avatar Rendering** | OpenCV, Pillow, video/GIF clips |
| **Email Invitations** | Brevo (SMTP / API via Nodemailer) |
| **Real-Time Communication** | WebRTC, WebSockets, Liveblocks |
| **Deployment** | Vercel (Portal, Meeting, Collaboration), Render (FastAPI Backend, AI Assistant), Convex |

---

## 7. System Architecture

ConnectVee connects five coordinated services (locally during development, and deployed across Vercel, Render, and Convex in production) for authentication, WebRTC signaling, AI processing, collaboration, and media storage. The diagram below illustrates the layered architecture and communication paths across the platform.

![ConnectVee System Architecture](docs/assets/connectvee-system-architecture.png)

### Main Services

| Service | Port | Responsibility |
| --- | --- | --- |
| **Portal Frontend** | `5173` | Authentication, dashboard, meeting creation, and meeting scheduling |
| **Meeting Frontend** | `5174` | Pre-join lobby, WebRTC calls, captions, Inclusive Mode, AI Assistant, ReLive, and Locker UI |
| **Collaboration Workspace** | `3000` | Shared documents, presentations, whiteboards, and role-based access control |
| **FastAPI Backend** | `8000` | Room management, WebSocket signaling, recording consent, Inclusive APIs, and Smart Locker |
| **AI Assistant** | `3001` | Live transcript Q&A, summaries, Text-to-Speech, scheduling, and Brevo invitations |

### How the Services Communicate

- The **Portal Frontend** calls the FastAPI backend for authenticated room creation/history and the AI Assistant service for meeting scheduling and invitations.
- The **Meeting Frontend** connects to FastAPI over HTTP APIs and WebSocket signaling (`/ws`), while **WebRTC** handles peer-to-peer audio and video directly between participant browsers.
- The **AI Assistant** handles transcript-grounded Q&A, summaries, speech output (TTS), and email invitation delivery.
- The **Collaboration Workspace** validates room admission tickets with FastAPI and uses **Clerk** for authentication, **Convex** for document/room persistence, and **Liveblocks** for real-time collaborative editing.
- **SQLite** stores meeting records, metadata, and sharing permissions, local media storage holds saved recordings, and **Groq** provides LLM reasoning and Whisper transcription.

---

## 8. Project Structure

```text
ConnectVee/
├── ai-services/
│   └── assistant/                   # Express AI Assistant, TTS & Brevo email scheduler
│       ├── server.js
│       ├── emailService.js
│       └── package.json
├── backend/                         # FastAPI backend, signaling & Inclusive Mode APIs
│   ├── inclusive/                   # Speech-to-Sign, WAV fallback & holistic TCN sign model
│   ├── models/                      # SQLite schema & Locker lock helpers
│   ├── routes/                      # Room/WebRTC WebSocket & Inclusive Mode routers
│   ├── scripts/                     # Backend import verification helper
│   ├── services/                    # Firebase auth, consent, collab invites & upload helpers
│   ├── uploads/                     # Saved meeting recordings (created at runtime)
│   ├── main.py
│   ├── config.py
│   ├── meetings.db                  # SQLite database (created/updated locally)
│   └── requirements.txt
├── frontend/
│   ├── portal/                      # Landing page, Firebase Auth & Dashboard (:5173)
│   │   └── src/
│   ├── meeting/                     # Lobby, MeetingUI, Inclusive Mode, ReLive & Locker (:5174)
│   │   └── src/
│   └── collaboration/               # Next.js Collaborative Workspace (:3000)
│       ├── src/
│       └── convex/
├── docs/                            # Project documentation & diagrams
│   ├── assets/
│   │   └── connectvee-system-architecture.png
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── DEVELOPMENT_GUIDE.md
│   ├── FEATURES.md
│   ├── INCLUSIVE_MODE.md
│   ├── UI_REVIEW.md
│   └── VERIFICATION.md
├── scripts/                         # Port cleanup & recording browser utilities
├── tests/                           # Integration and end-to-end tests
├── package.json                     # Workspace run, build & test scripts
├── README.md
├── SETUP.md
└── .gitignore
```

### Folder Overview

- **`frontend/`**: Contains the Portal (`5173`), Meeting (`5174`), and Collaboration (`3000`) applications.
- **`backend/`**: Contains FastAPI APIs, WebSocket room signaling, SQLite database persistence, Smart Locker streaming, and Inclusive Mode pipelines.
- **`ai-services/`**: Contains the Express AI Assistant service and Brevo email scheduling integration.
- **`docs/`**: Contains technical documentation and the system architecture diagram asset.
- **`scripts/`**: Contains local development utilities such as port cleanup (`kill-ports.js`).
- **`tests/`**: Contains backend integration tests, scheduling checks, and headless Chromium E2E tests.

---

## 9. Prerequisites

Ensure the following tools and provider accounts are available before setting up ConnectVee:

- **Node.js 24+** (or project-supported version) and **npm 11+**
- **Python 3.13+** (or project-supported version)
- **Git**
- **Google Chrome** or **Microsoft Edge** (for WebRTC, MediaPipe Holistic, and speech APIs)
- Provider configurations as needed: **Firebase**, **Groq**, **Brevo**, **Clerk**, **Convex**, and **Liveblocks**

---

## 10. Installation

### Step 1: Clone the Repository

```powershell
git clone https://github.com/Sanjuu887/ConnectVee.git
cd ConnectVee
```

### Step 2: Install Node Dependencies

```powershell
npm ci
npm run install:all
```

### Step 3: Create a Python Virtual Environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
```

### Step 4: Create Environment Files

Copy the provided templates into local `.env` files without overwriting existing configurations:

```powershell
if (!(Test-Path frontend/portal/.env)) { Copy-Item frontend/portal/.env.example frontend/portal/.env }
if (!(Test-Path frontend/meeting/.env.local)) { Copy-Item frontend/meeting/.env.example frontend/meeting/.env.local }
if (!(Test-Path frontend/collaboration/.env.local)) { Copy-Item frontend/collaboration/.env.example frontend/collaboration/.env.local }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path ai-services/assistant/.env)) { Copy-Item ai-services/assistant/.env.example ai-services/assistant/.env }
```

---

## 11. Environment Configuration

ConnectVee uses service-specific environment files. Use the `.env.example` templates as the source of truth for all required and optional variables, and never commit real API keys, passwords, service-account JSON files, or private tokens to Git.

### Portal (`frontend/portal/.env`)

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_storage_bucket
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

### Backend (`backend/.env`)

```env
BACKEND_HOST=0.0.0.0
BACKEND_PORT=8000
FIREBASE_PROJECT_ID=your_firebase_project_id
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
CONNECTVEE_COLLAB_BRIDGE_SECRET=your_shared_secret
```

### AI Assistant (`ai-services/assistant/.env`)

```env
PORT=3001
GROQ_API_KEY=your_groq_api_key
AI_MODEL=openai/gpt-oss-120b
BREVO_API_KEY=your_brevo_api_key
BREVO_SMTP_KEY=your_brevo_smtp_key
BREVO_LOGIN=your_brevo_smtp_login
BREVO_FROM_EMAIL=your_verified_sender@example.com
CONNECTVEE_MEETING_BACKEND_URL=http://127.0.0.1:8000
```

### Collaboration (`frontend/collaboration/.env.local`)

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
NEXT_PUBLIC_CONVEX_URL=your_convex_deployment_url
LIVEBLOCKS_SECRET_KEY=your_liveblocks_secret_key
CONNECTVEE_COLLAB_BRIDGE_SECRET=your_shared_secret
CONNECTVEE_MEETING_BACKEND_URL=http://127.0.0.1:8000
```

---

## 12. Running the Project

Activate your Python virtual environment and start all five services concurrently from the repository root:

```powershell
npm run dev
```

| Service | Local URL |
| --- | --- |
| **Portal Frontend** | `http://localhost:5173` |
| **Meeting Frontend** | `http://localhost:5174` |
| **Collaboration Workspace** | `http://localhost:3000` |
| **FastAPI Backend** | `http://localhost:8000` |
| **Backend API Docs (Swagger)** | `http://localhost:8000/docs` |
| **AI Assistant** | `http://localhost:3001` |

### Production Deployment

| Service | Platform | Service Name | Production URL |
| --- | --- | --- | --- |
| **Portal** | Vercel | `connectvee-portal` | `https://connectvee-portal.vercel.app` |
| **Meeting** | Vercel | `connectvee-meeting` | `https://connectvee-meeting.vercel.app` |
| **Collaboration** | Vercel | `connect-vee` | `https://connect-vee.vercel.app` |
| **Main Backend** | Render | `connectvee-backend` | `https://connectvee-backend.onrender.com` |
| **AI Assistant** | Render | `connectvee-ai-assistant` | `https://connectvee-ai-assistant.onrender.com` |

### Useful Workspace Scripts

| Category | Commands |
| --- | --- |
| **Individual Services** | `npm run dev:backend`, `npm run dev:ai`, `npm run dev:collab`, `npm run dev:login`, `npm run dev:meeting` |
| **Production Builds** | `npm run build:portal`, `npm run build:meeting`, `npm run build:collaboration` |
| **Tests** | `npm run test:backend`, `npm run test:meeting`, `npm run test:security`, `npm run test:assistant`, `npm run test:e2e` |

Refer to the root [package.json](package.json) for exact script definitions.

---

## 13. Team MeetEX

ConnectVee was developed by **Team MeetEX**, with members contributing across frontend engineering, AI features, sign-language recognition, authentication, and meeting infrastructure.

| # | Team Member | Role | Contribution | GitHub |
| --- | --- | --- | --- | --- |
| 1 | **Sanjay Dharmireddi** | Team Lead & AI/ML Developer | Led project development, implemented Speech-to-Sign, and handled overall architecture and integration. | [GitHub](https://github.com/Sanjuu887) |
| 2 | **Hariprasad Tankala** | Sign Language Recognition Developer | Developed Sign-to-Speech, gesture recognition, and processing. | [GitHub](https://github.com/Hariprasad1604) |
| 3 | **Nitish Naidu Chodagiri** | Integration & Authentication Developer | Integrated Speech-to-Sign and Sign-to-Speech workflows and authentication. | [GitHub](https://github.com/nithishnaidu918) |
| 4 | **Khadeer Sajid Mohammad** | Frontend Developer | Developed the main frontend and Inclusive Mode UI. | [GitHub](https://github.com/khadeermohammad-dev) |
| 5 | **Sowjanya Vangala** | AI Features Developer | Developed the AI Meeting Assistant, Smart Meeting Locker, summaries, and transcripts. | [GitHub](https://github.com/vangalasowjanya006-bit) |
| 6 | **Madhabathula Mahalakshmi** | Meeting Platform Developer | Worked on WebRTC, meeting creation/joining, and collaboration. | [GitHub](https://github.com/madhabathulamahalakshmi) |

---

## 14. Achievement

- **Award**: **2nd Runner-Up (3rd Place)** – Prajwalan 2K26
- **Project**: ConnectVee
- **Team**: Team MeetEX

---

## 15. Future Scope

ConnectVee can be extended further through the following planned enhancements:

- **Expanded Sign Language Recognition**: Support a larger vocabulary and continuous multi-word sign-language sentences.
- **Advanced Sign Avatar**: Upgrade avatar animation with real-time skeletal rendering and smoother sign transitions.
- **Multilingual Communication**: Develop real-time speech translation between participants speaking different languages.
- **Scalable Meeting Infrastructure**: Introduce scalable media routing (SFU/TURN) for larger multi-party meetings and stronger connectivity.
- **Calendar Integration**: Add Google Calendar and Outlook calendar integration alongside email meeting invitations.

---

## Additional Documentation

For deeper technical details, refer to:

- [System Architecture](docs/ARCHITECTURE.md)
- [API Documentation](docs/API.md)
- [Feature Documentation](docs/FEATURES.md)
- [Inclusive Mode](docs/INCLUSIVE_MODE.md)
- [Development Guide](docs/DEVELOPMENT_GUIDE.md)
- [Verification Notes](docs/VERIFICATION.md)

---

**ConnectVee – Communicate Conversations Beyond Boundaries.**
Built with accessibility, communication, and collaboration in mind by **Team MeetEX**.
