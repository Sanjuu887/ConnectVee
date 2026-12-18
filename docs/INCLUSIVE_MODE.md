# Two-Way Inclusive Mode

ConnectVee integrates bidirectional **Speech-to-Sign** and **Sign-to-Speech** workflows inside `frontend/meeting/src/features/inclusive/` and `backend/inclusive/`. Participants can enable Inclusive Mode in the pre-join screen or toggle it anytime from the live meeting `TopBar`.

---

## 1. Speech-to-Sign (`Speech-to-Avatar`)

Converts spoken English speech into sequential sign avatar animations and gloss captions inside `InclusivePanel.jsx`.

```text
Mic Audio (Web Speech API / Manual Phrase / PCM16 WAV Fallback)
   │
   ▼  WS `speech` event -> POST /inclusive/translate
Text Processing (`backend/inclusive/speech_to_sign.py`)
   │  Clause split -> Contraction expansion -> Lemmatization -> Vocabulary lookup (52 entries)
   ▼  GET /inclusive/clips/{filename}
Avatar Clip Rendering (`backend/inclusive/media_assets.py`)
   │  OpenCV (`opencv-python-headless`) + Pillow encode 53 `.mp4` clips into cached `.gif` frames
   ▼
Sequential Avatar & Gloss Playback (`InclusivePanel.jsx`)
```

### Key Details

- **Speech Input**: Prefers browser `SpeechRecognition`; when unavailable, falls back to a bounded 16 kHz mono PCM16 WAV upload (`POST /room/{room_id}/speech-audio` in `backend/inclusive/speech_to_text.py`) with strict size (`MAX_AUDIO_BYTES`), duration, rate-limit, and membership checks.
- **Vocabulary Coverage**: Maps words across `52` English entries backed by `53` `.mp4` sign clips in `backend/inclusive/assets/signs/`. Unsupported tokens are flagged clearly rather than faked.
- **GIF Caching**: `backend/inclusive/media_assets.py` transcodes `.mp4` clips on demand into `backend/.inclusive-cache/` (`HTTP 202` retry polling while encoding).

---

## 2. Sign-to-Speech

Detects signed gestures from a participant's webcam, publishes speaker-attributed captions to the room, and optionally voices them aloud to remote participants.

```text
Participant Webcam Stream (`backend/inclusive/sign-to-text/adapter.js`)
   │
   ▼  Local MediaPipe Holistic (`mediapipe/holistic.js` + `pose_landmark_full.tflite`)
Keypoint Feature Extraction (`sign-features.js`)
   │  57 pose & hand landmarks normalized by shoulder width/center across 24 frames (322 features/frame)
   ▼  Dilated Temporal Convolutional Network (`sign-classifier.js`)
Gesture Classification (`sign-model/model.json` + `weights-a1baecca7b42.bin`)
   │  3 dilated 1D `temporalBlock` layers (dilations 1, 2, 4) + LayerNorm + GELU + attention pooling
   ▼  Threshold & Margin Filter (`MIN_SCORE = 0.55`, `MIN_MARGIN = 0.12`) -> WS `inclusive-sign-caption`
FastAPI Room Validation (`backend/routes/rooms.py`)
   │
   ▼  `SignedSpeechSpeaker.jsx`
Remote Browser TTS (`window.speechSynthesis`, opt-in listener playback, self-echo suppressed)
```

### Trained Sign Labels (`20` Isolated Signs)

`bad`, `father`, `friend`, `good`, `good morning`, `hello`, `help`, `mother`, `sit`, `sorry`, `stand`, `stop`, `student`, `study`, `teacher`, `thank you`, `today`, `tomorrow`, `welcome`, `work`

---

## 3. Architecture & Runtime Boundaries

- **Backend**: `backend/inclusive/` (`speech_to_sign.py`, `speech_to_text.py`, `capabilities.py`, `media_assets.py`, `sign-to-text/`) and `backend/routes/inclusive.py`.
- **WebSocket Validation**: `backend/routes/rooms.py` verifies room membership, canonical sender names, caption opt-in, duplicate suppression, and recognized label validity before broadcasting.
- **Frontend Integration**: `frontend/meeting/src/features/inclusive/` shares `MeetingUI.jsx`'s media lifecycle (`syncMeetingMicrophone`, `streamRef`), live captions timeline, and `useWebRTC.js`'s single room WebSocket without spawning duplicate camera streams or connections.
- **Audio Loopback Prevention**: `SignedSpeechSpeaker.jsx` skips playback for the signer (`self-echo` prevention) and pauses local STT/WAV capture while speaking remote signs aloud.

---

## 4. Verification Entry Points

```powershell
python -B tests/integration/run_backend_smoke.py
npm run test:meeting
node tests/e2e/meeting_consent_browser.mjs --isolated-services --inclusive
```

Interactive physical webcam signing, live room microphone speech recognition, and two-speaker audio playback require real devices across two browser profiles (see [docs/VERIFICATION.md](VERIFICATION.md)).
