# integrated_collab_rewind

A complete copy of **integrated_collab_overlay** with the **Live Rewind (DVR)** feature fully integrated.

No existing code in `integrated_collab_overlay` was changed — the rewind feature is additive.

---

## Folder Structure

```
integrated_collab_rewind/
├── integrated_collab_overlay/    ← full copy of the original app (unchanged files)
│   ├── frontend/                 ← Vite + React meeting UI
│   │   └── src/components/
│   │       ├── RewindPanel.jsx   ← NEW: Live Rewind panel component
│   │       └── MeetingUI.jsx     ← UPDATED: wires RewindPanel to "Rewind" button
│   ├── backend/                  ← Python FastAPI backend
│   └── collab/                   ← Next.js collaboration app
├── rewind-server/                ← Rewind WebSocket server (Node.js, port 9000)
│   ├── server.js
│   └── public/                   ← Standalone rewind HTML pages (live, host, client)
└── package.json                  ← Root scripts to start all services
```

---

## How the Rewind Button Works

1. In the meeting UI top bar there is a **Rewind** button (↩ icon).
2. Clicking it toggles the **Live Rewind** panel on the right side of the screen.
3. Inside the panel:
   - **Enable Live Rewind** toggle — activates the DVR buffer.
   - **Duration selector** — choose 5 s, 10 s, 15 s, 20 s, or 25 s.
   - **Rewind Ns button** — replays the last N seconds of your local video.
   - **Jump to Live** button — instantly snaps back to the live stream.
4. The rewind is **personal only** — other participants are not affected.
5. Frames are captured locally at 10 fps and also sent to the **rewind-server** (port 9000) for server-side DVR buffering.

---

## Running the Integration

### 1 — Install dependencies

```bash
# From integrated_collab_rewind/
npm install          # installs concurrently

npm install --prefix integrated_collab_overlay/frontend
npm install --prefix rewind-server
```

### 2 — Start all services

```bash
# Rewind server (port 9000) + Frontend dev server
npm run dev

# Or include the Python backend too:
npm run dev:full
```

### Individual services

| Service          | Command                                                   | Port |
| ---------------- | --------------------------------------------------------- | ---- |
| Frontend (Vite)  | `npm run dev --prefix integrated_collab_overlay/frontend` | 5173 |
| Rewind server    | `node rewind-server/server.js`                            | 9000 |
| Python backend   | `python integrated_collab_overlay/backend/main.py`        | 8000 |
| Collab (Next.js) | `npm run dev --prefix integrated_collab_overlay/collab`   | 3000 |

---

## What Changed vs. the Original

| File                                      | Change                                                                                 |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `frontend/src/components/RewindPanel.jsx` | **New file** — full Live Rewind panel                                                  |
| `frontend/src/components/MeetingUI.jsx`   | Added `import RewindPanel` + renders `<RewindPanel>` when `activeFeature === "Rewind"` |

All other files are identical copies — no existing logic was modified.
