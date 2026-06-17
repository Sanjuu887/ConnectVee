# 🎥 ConnectVee Platform

ConnectVee is an advanced, multi-service collaborative video conferencing and sign-language inclusive meeting platform. It integrates WebRTC video rooms, real-time speech-to-sign avatar animation rendering, browser-side sign language gesture translation, YouTube-style video playback rewind (DVR buffering), collaborative whiteboards and documents, and an AI-driven meeting assistant with live Google Search integration.

---

## System Architecture Design

The platform uses a decoupled, service-oriented architecture containing multiple frontend clients and backend servers working together over HTTP, WebSockets, and WebRTC protocols.

```mermaid
graph TD
    subgraph ClientTier ["Client Tier (Frontend / Clients)"]
        LP["Landing & Login Page <br/> React + Firebase Auth"]
        VC["Video & Collaboration Room <br/> React Client"]
        WB["Whiteboard / Collab <br/> Next.js + Clerk"]
        AM["Avatar Meeting Client <br/> React + Socket.IO Client"]
        ASL["ASL Web Camera Detection <br/> TFJS Model"]
    end

    subgraph ServiceTier ["Service Tier (Backend Services)"]
        NodeAPI["AI Express Backend <br/> Port 3001"]
        FastAPI["Python Video Backend <br/> Port 8000"]
        NextServer["Next.js Server <br/> Port 3000 (Collab)"]
        Convex["Convex Cloud DB <br/> Real-time Storage"]
        Liveblocks["Liveblocks <br/> Presence / Cursor Sync"]
        RewindWS["Rewind WS Server <br/> Port 9000"]
        MeetWS["Socket.IO Server <br/> Port 3000 (Avatar)"]
    end

    subgraph ExternalAPIs ["External APIs (External Providers)"]
        Firebase["Firebase Authentication"]
        Groq["Groq LLM API"]
        SerpAPI["SerpAPI Google Search"]
        Brevo["Brevo SMTP Server"]
        Clerk["Clerk Auth Provider"]
    end

    %% Authentication Flow
    LP -->|Authenticates| Firebase
    WB -->|Authenticates| Clerk

    %% AI Backend Flow
    VC -->|Chat & Schedule requests| NodeAPI
    NodeAPI -->|Ultra-fast Inference| Groq
    NodeAPI -->|Google search results| SerpAPI
    NodeAPI -->|Email meeting invites| Brevo

    %% Video Rewind Flow
    VC -->|Streams video chunks| RewindWS
    VC -->|Requests stream rewind| RewindWS
    RewindWS -->|In-memory DVR buffer| RewindWS

    %% Collab Canvas Flow
    WB -->|Database hooks| Convex
    WB -->|Cursor & Canvas sync| Liveblocks

    %% Sign & Avatar Flow
    AM -->|Sign Language Model| ASL
    AM -->|Voice & Signal events| MeetWS
    MeetWS -->|Broadcasts speech text| AM
    AM -->|Animates 3D Avatar| AM
    FastAPI -->|Speech-to-Text Transcription| OpenAI["Whisper / Ollama"]
```

---

## 📁 Positioned Hierarchy & Folder Visualization

Below is the directory structure of the repository, highlighting what each folder contains, its role, and its position in the ecosystem.

```
connectvee_final/
├── .certs/                          # Local HTTPS Development SSL Certificates
│   ├── cert.pem                     # Local certificate (placeholder)
│   └── key.pem                      # Local private key (placeholder)
├── ai-backend/                      # Express Node.js Service (Port 3001)
│   ├── server.js                    # Chat, Text-To-Speech (TTS), and Brevo scheduling router
│   └── .env.example                 # Template environment parameters
├── avatar11/                        # Inclusive 3D Avatar & Sign Language Component
│   ├── asl/                         # Real-time Sign-To-Text translation engine
│   │   ├── asl-browser/             # Web browser client with TF.js ASL models
│   │   │   ├── model/               # TF.js model weights and schema files
│   │   │   └── main.js              # Camera capture and gesture classification logic
│   │   └── realtime_tcn_top41.py    # Python server for live TCN model execution
│   └── meeting/                     # Multi-peer inclusive WebRTC meetings (Socket.IO)
│       ├── server/                  # Node.js socket coordinator (Port 3000)
│       └── frontend/                # React Vite client hosting avatars & peer video feeds
├── firstlandpageloginpageint/       # ConnectVee Portal Gateway
│   ├── src/
│   │   ├── config/firebase.js       # Client Firebase initialization (Auth only)
│   │   └── services/authService.js  # Sign-up, Sign-in, and OAuth provider controls
│   ├── package.json                 # Portal dependencies configuration
│   └── vite.config.js               # Frontend bundler parameters
├── integrated_collab_rewind/        # Unified Collaboration & DVR Playback System
│   ├── integrated_collab_overlay/   # Core Collaboration Suite
│   │   ├── backend/                 # FastAPI Python server (Port 8000)
│   │   │   ├── uploads/             # Audio/Video temporary files storage
│   │   │   ├── models/db.py         # SQLite connection setup (meetings.db)
│   │   │   └── main.js              # Meeting recorders, whispers, & summarization endpoints
│   │   ├── collab/                  # Next.js Whiteboard & Document Room (Port 3000)
│   │   │   ├── convex/              # Convex database schemas and mutations
│   │   │   └── liveblocks.config.ts # Liveblocks user presence and type declarations
│   │   └── frontend/                # React Vite meeting overlay dashboard client
│   └── rewind-server/               # Express WebSocket DVR Playback Server (Port 9000)
│       └── server.js                # Video frames cache buffer for scrubbing/rewind
└── scripts/                         # Operational Helper Utilities
    └── kill-ports.js                # Clean script to free occupied ports (3000, 3001, 8000, 9000)
```

---

## 🔍 Detailed Component Analysis

### 1. Gateway & Authentication (`firstlandpageloginpageint`)
- **Gateway Portal**: This React-Vite client acts as the entrance to the ConnectVee ecosystem. Users land here, sign up, or sign in.
- **Firebase Auth Integration**: Exclusively handles user authentication (Email/Password, Google OAuth, Microsoft OAuth). Database/Firestore is omitted to prevent billing dependencies.
- **Redirection Hub**: Redirects logged-in users to meeting rooms, forwarding parameters like Room IDs and names.

### 2. AI Meeting Assistant (`ai-backend`)
- **Intellectual Engine**: Uses **Groq Cloud LLM** (typically using `llama-3.3-70b-versatile`) to generate responses to queries asked during meetings.
- **Live Google Search**: Leverages **SerpAPI** to run real-time search queries when users ask about current events (e.g., stock rates, current news), augmenting the LLM context.
- **Invitations Service**: Configured with **Brevo SMTP** client to automatically dispatch HTML email invitations to meeting participants containing the room code and network join URL.
- **TTS Generator**: Fetches server-side text-to-speech MP3 files using a Google Translate crawler, falling back to browser Speech Synthesis.

### 3. Collaboration & DVR Rewind (`integrated_collab_rewind`)
- **Video Scrubbing & DVR Buffer (`rewind-server`)**: A WebSocket relay server caching video frame buffers in memory. Users in the meeting can drag the progress bar backwards in time (up to 30 minutes) to scrub through the meeting recording while it is still running, just like a YouTube live video.
- **Overlay Frontend & Backend (`integrated_collab_overlay`)**:
  - **Python FastAPI Service**: Handles database operations on `meetings.db` (SQLite) and leverages `faster-whisper` + local `Ollama` models to transcribe meeting audio recordings and generate structured summarizations.
  - **Next.js Collaboration Suite (`collab`)**: Creates shared canvases/whiteboards. Uses **Liveblocks** for multiplayer cursors and **Convex** for real-time document storage and request queues.

### 4. Inclusive Avatar Meeting System (`avatar11`)
- **3D Sign Avatar**: Translates spoken speech into sign language. When a user speaks, their speech-to-text is broadcast across WebSockets via Socket.IO. The listening inclusive peers render a 3D avatar that fetches FBX sign animations corresponding to the spoken words.
- **Webcam Sign Translation (`asl`)**: A browser-side TensorFlow.js model classification module that captures a user's webcam, extracts key hand coordinates, and predicts American Sign Language (ASL) words in real-time.

---

## 💡 Crucial Operational Highlights

- **Shared LAN Connections**: Many of the configuration profiles support routing over LAN (binding to `0.0.0.0`). This lets devices connected on the same Wi-Fi join the meeting servers run by a single host machine.
- **Local Dev Server Certs**: For features like webcam sign detection and microphone streaming to work properly, local modern browsers require HTTPS. The `.certs` folder contains SSL certificate files that can be signed locally to bypass security barriers.
- **Port Management**: With several servers running simultaneously (Vite clients, Express backends, Python FastAPIs), ports can easily conflict. The utility script `node scripts/kill-ports.js` can be executed to release all ConnectVee ports.
