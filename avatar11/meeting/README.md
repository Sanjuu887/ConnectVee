# Inclusive Meeting

Inclusive Meeting is a real-time web meeting application with:

- Peer-to-peer video and audio via WebRTC
- Real-time room/event signaling via Socket.IO
- Speech-to-text capture in browser (Web Speech API)
- Text-to-sign avatar playback using mapped FBX animations
- Optional sign-detection input routed from an external Python WebSocket service

This repository contains two apps:

- `server/`: Node.js + Express + Socket.IO backend
- `frontend/`: React + TypeScript + Vite client

## 1) What This Project Does

At a high level:

1. A user creates a 6-digit meeting code.
2. Other users join with the code.
3. Socket.IO exchanges signaling events so peers can establish WebRTC connections.
4. Video/audio flows directly peer-to-peer.
5. When mic is enabled, speech recognition transcribes spoken text.
6. Transcribed text is sent to peers and converted into sign animation playlist URLs.
7. The avatar plays those animations in sequence.

There is also a sign-detection mode (for inclusive users) that streams webcam frames to `/ws/sign`, which is proxied by the Node server to a Python WebSocket service at `ws://127.0.0.1:3001`.

## 2) Tech Stack

Backend:

- Node.js, Express
- Socket.IO
- CORS, dotenv
- http-proxy-middleware (WebSocket proxy for sign detection)

Frontend:

- React 19 + TypeScript
- Vite
- Tailwind CSS
- socket.io-client
- three + @react-three/fiber + @react-three/drei

Browser APIs:

- WebRTC (`RTCPeerConnection`, ICE, media tracks)
- MediaDevices (`getUserMedia`)
- Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)

## 3) Folder Structure

Top-level key files:

- `dev-helper.js`: installs deps if needed and starts backend + frontend
- `setup.bat`, `setup.sh`: dependency installation helpers
- `validate-setup.js`: local setup validator
- `env-info.js`: prints environment/runtime metadata
- `welcome.js`: project walkthrough banner/help text

Backend:

- `server/server.js`: REST API, Socket.IO room logic, signaling, WS proxy, static serving
- `server/package.json`: backend scripts/dependencies
- `server/.env`: backend runtime env vars

Frontend:

- `frontend/src/main.tsx`: app entry + routes (`/`, `/room/:code`)
- `frontend/src/pages/Home.tsx`: create/join screen
- `frontend/src/pages/MeetingRoom.tsx`: full meeting experience and orchestration
- `frontend/src/components/VideoGrid.tsx`: local/remote tiles
- `frontend/src/components/AvatarPanel.tsx`: incoming speech -> animation queue UI
- `frontend/src/components/AvatarViewer3D.tsx`: 3D avatar + FBX animation playback
- `frontend/src/components/Controls.tsx`: mic/cam/avatar/sign/leave controls
- `frontend/src/components/SignTicker.tsx`: global sign-word ticker
- `frontend/src/hooks/useSpeechRecognition.ts`: speech recognition lifecycle/restart logic
- `frontend/src/utils/peerManager.ts`: WebRTC peer creation and track handling
- `frontend/src/utils/socketManager.ts`: socket event emit/listen wrapper
- `frontend/src/utils/animationConverter.ts`: text-to-animation mapping
- `frontend/src/utils/runtimeConfig.ts`: backend URL resolution
- `frontend/src/utils/api.ts`: REST client methods
- `frontend/src/styles/index.css`: Tailwind + custom styles

## 4) Prerequisites

- Node.js 18+
- npm
- Modern browser (Chrome/Edge preferred for speech + WebRTC testing)

Optional but required for full sign-detection mode:

- A Python WebSocket service running on `ws://127.0.0.1:3001`
- Dataset assets available at `../dataset` relative to `meeting/server`
- `signMapping.json` available at `../signMapping.json` relative to `meeting/server`

## 5) Environment Variables

Backend (`server/.env`):

- `PORT` (default `3000`)
- `HOST` (default `0.0.0.0`)
- `BACKEND_URL` (display/logging URL)

Frontend (`frontend/.env`):

- `VITE_BACKEND_URL` (optional; defaults to `http://<current-hostname>:3000`)

## 6) Install and Run

### Windows (quick install)

```bat
setup.bat
```

### macOS/Linux (quick install)

```bash
bash setup.sh
```

### Manual install

```bash
cd server
npm install

cd ../frontend
npm install
```

### Start backend

```bash
cd server
npm start
```

Backend URL: `http://localhost:3000`

### Start frontend (separate terminal)

```bash
cd frontend
npm run dev
```

Frontend URL: `http://localhost:5173`

### Helper: start both from root

```bash
node dev-helper.js
```

## 7) Full Process: How It Works

### A) Meeting creation and join

1. Home page calls `POST /api/create-meeting`.
2. Server generates unique 6-digit code and creates `rooms[code]`.
3. User navigates to `/room/:code`.
4. In meeting room, user enters name and role (`normal` or `inclusive`).
5. Client opens Socket.IO connection.
6. Client initializes local media stream.
7. Client emits `join-meeting` with code/name/type.
8. Server stores user state and emits:
   - `existing-users` to new user
   - `user-joined` to room peers

### B) WebRTC connection setup

For each remote peer:

1. `PeerManager.createPeerConnection(peerId, initiator)` is called.
2. Local tracks are added to `RTCPeerConnection`.
3. Initiator creates offer and sends via socket event `send-answer` (used for both offer/answer payloads in this codebase).
4. Receiver sets remote description, creates answer, sends back with `send-answer`.
5. ICE candidates are exchanged over `ice-candidate`.
6. On `ontrack`, remote stream is attached to video tile.

### C) Audio/video controls

- Mic toggle updates local track enabled state and emits `toggle-mic`.
- Camera toggle updates local video track state and emits `toggle-camera`.
- Server broadcasts status updates (`user-mic-changed`, `user-camera-changed`) for UI badges.

### D) Speech -> text -> avatar

1. Enabling mic starts speech recognition hook.
2. Final transcript chunks are generated by Web Speech API.
3. Each transcript is sent to each peer as `send-speech-text` with `messageId`.
4. Peers receive `receive-speech-text`.
5. Inclusive avatar panel calls `textToAnimationUrls(text)`.
6. Mapping lookup converts words into FBX animation URLs.
7. `AvatarViewer3D` queues and plays each FBX animation clip in order.

### E) Sign detection mode (camera -> Python service)

1. Inclusive user toggles sign-detect mode.
2. Frontend opens webcam + WebSocket to `/ws/sign`.
3. Server proxies `/ws/sign` to `ws://127.0.0.1:3001`.
4. Frontend sends JPEG frames every 100 ms.
5. Python service replies with `{ type: "prediction", word, confidence }`.
6. Frontend emits `send-sign-text`.
7. Server broadcasts `receive-sign-text` to room.
8. `SignTicker` displays live detected words.

## 8) REST API

Base URL: `http://localhost:3000/api`

### `POST /create-meeting`

Creates a new room.

Response:

```json
{ "code": "123456" }
```

### `POST /validate-code`

Checks if room exists.

Request:

```json
{ "code": "123456" }
```

Response:

```json
{ "valid": true }
```

### `GET /sign-mapping`

Loads sign mapping JSON from `../signMapping.json`.

### `GET /health`

Health check endpoint.

## 9) Socket Events

Client -> Server:

- `join-meeting`
- `send-answer`
- `ice-candidate`
- `toggle-mic`
- `toggle-camera`
- `toggle-inclusive`
- `send-speech-text`
- `send-sign-text`
- `peer-signal`
- `leave-meeting`

Server -> Client:

- `existing-users`
- `user-joined`
- `user-left`
- `receive-answer`
- `ice-candidate`
- `user-mic-changed`
- `user-camera-changed`
- `user-inclusive-changed`
- `receive-speech-text`
- `receive-sign-text`
- `peer-signal`

## 10) Notes and Constraints

- Room size is limited to 4 peers (`MAX_PEERS_PER_ROOM = 4`).
- Speech recognition depends on browser support.
- Avatar animation requires valid mapping and accessible FBX files.
- Sign-detection mode depends on external Python WS service.
- Backend serves frontend static files from `frontend/dist` for production-style hosting.

## 11) Troubleshooting

Server not starting:

- Check Node/npm versions.
- Ensure port 3000 is free.
- Verify `server/.env` is valid.

Frontend cannot connect backend:

- Confirm backend is running on expected host/port.
- Set `VITE_BACKEND_URL` in `frontend/.env` if needed.

No remote video/audio:

- Allow mic/camera permissions in browser.
- Confirm both users are in same meeting code.
- Check firewall/NAT constraints in non-local networks.

Avatar not animating:

- Verify `/api/sign-mapping` returns data.
- Ensure dataset FBX paths in mapping are valid and reachable.
- Confirm incoming speech events are received.

Sign detect not working:

- Start Python WS server on `127.0.0.1:3001`.
- Check browser console for WS errors.
- Confirm proxy path `/ws/sign` is reachable.

## 12) Useful Commands

From root:

```bash
node env-info.js
node validate-setup.js
node dev-helper.js
```

Backend:

```bash
cd server
npm start
npm run dev
```

Frontend:

```bash
cd frontend
npm run dev
npm run build
npm run preview
npm run lint
```

## 13) Current Status Summary

Implemented:

- End-to-end meeting flow with room management
- P2P video/audio and real-time participant state updates
- Speech transcription broadcast and avatar playback pipeline
- Sign-detection relay and in-room word ticker

Not included by default in this repo:

- Python sign-detection WS server implementation
- Dataset + signMapping assets (expected externally by current paths)
- Auth, persistence, TURN, production hardening
