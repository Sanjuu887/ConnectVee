# ⚙️ ConnectVee Setup & Configuration Manual

This manual provides a detailed step-by-step guide to configuring, initializing, and running the ConnectVee platform. To make the platform fully operational, you must set up third-party accounts, generate API keys, and place them in the designated configuration files.

---

## 📋 System Prerequisites

Ensure you have the following installed on your host system:
1. **Node.js** (v18.0.0 or higher) — check with `node -v`
2. **Python** (v3.10.x or higher) — check with `python --version`
3. **Pip** (Python package installer) — check with `pip --version`
4. **Git** (optional, for version control)
5. **Ollama** (optional, for running local summaries using Llama/Qwen models)

---

## 🔑 Required Third-Party Services & API Keys

Before starting, register and acquire credentials for the following services:

### 1. Firebase (Gateway Authentication)
- Create a project on the [Firebase Console](https://console.firebase.google.com/).
- In project settings, add a new **Web App**.
- Copy the generated `firebaseConfig` credentials object.
- Go to the **Authentication** tab and enable **Email/Password**, **Google**, and **Microsoft** sign-in providers.

### 2. Groq Cloud (AI Chat Assistant)
- Create an account on the [Groq Console](https://console.groq.com/).
- Go to **API Keys** and click **Create API Key**. Copy this key (it begins with `gsk_`).

### 3. SerpAPI (Live Google Search integration)
- Create an account at [SerpAPI](https://serpapi.com/).
- Copy your private API key from your dashboard.

### 4. Brevo / Sendinblue (Meeting Email Invites)
- Create an account at [Brevo](https://www.brevo.com/).
- Go to **SMTP & API** settings in your profile.
- Create a new SMTP Key and copy the master key. Also note down your **SMTP Login** (username).
- Ensure you have verified a sender email address (e.g. your email) under **Senders & IPs**.

### 5. Clerk (Collaboration Authentication)
- Create an account at [Clerk](https://clerk.com/).
- Set up a application dashboard, choose your auth providers.
- Copy your **Publishable Key** (begins with `pk_test_`) and **Secret Key** (begins with `sk_test_`).

### 6. Convex (Real-time Database for Collab Suite)
- Create a database project on [Convex](https://www.convex.dev/).
- Deploy Convex mutations: Run `npx convex dev` in the collab directory to link the workspace.
- Note your Convex HTTP URL (e.g. `https://your-deployment.convex.cloud`).

### 7. Liveblocks (Collaborative Whiteboard Canvas Sync)
- Create an account at [Liveblocks](https://liveblocks.io/).
- Copy the **Public Key** (begins with `pk_dev_`) and **Secret Key** (begins with `sk_dev_`) from your dashboard.

### 8. OpenRouter or OpenAI (Python Backend summarization transcription)
- Register at [OpenRouter](https://openrouter.ai/) or [OpenAI](https://openai.com/).
- Generate an API Key (begins with `sk-`).

---

## 🛠️ Step-by-Step Credential Placement & Variables

Configure each module's environment configurations. All `.env.example` templates have been placed in their respective folders.

### Step 1: AI Backend Service Config (`ai-backend`)
1. Navigate to the `ai-backend/` folder.
2. Duplicate `.env.example` and rename it to `.env`.
3. Open `.env` and fill in your keys:
   ```env
   GROQ_API_KEY=gsk_yourGroqKeyHere
   SERPAPI_KEY=yourSerpApiKeyHere
   BREVO_SMTP_KEY=yourBrevoSmtpKeyHere
   BREVO_LOGIN=yourBrevoLoginEmailAddress
   BREVO_SENDER=yourVerifiedSenderEmailAddress
   ```

### Step 2: Portal Gateway Config (`firstlandpageloginpageint`)
1. Navigate to `firstlandpageloginpageint/src/config/firebase.js`.
2. Locate the `firebaseConfig` constant declaration (around line 7).
3. Paste the credentials copied from your Firebase Console Web App:
   ```javascript
   const firebaseConfig = {
     apiKey: "YOUR_FIREBASE_API_KEY",
     authDomain: "your-project-id.firebaseapp.com",
     projectId: "your-project-id",
     storageBucket: "your-project-id.firebasestorage.app",
     messagingSenderId: "your-messaging-sender-id",
     appId: "your-app-id",
     measurementId: "your-measurement-id"
   };
   ```

### Step 3: Python Collaboration Backend (`integrated_collab_overlay/backend`)
1. Navigate to `integrated_collab_rewind/integrated_collab_overlay/backend/`.
2. Duplicate `.env.example` and rename it to `.env`.
3. Open `.env` and populate:
   ```env
   BACKEND_HOST=0.0.0.0
   BACKEND_PORT=8000
   CORS_ORIGINS=*
   OPENAI_API_KEY=sk-your-openai-or-openrouter-key-here
   ```

### Step 4: Next.js Whiteboard App (`integrated_collab_overlay/collab`)
1. Navigate to `integrated_collab_rewind/integrated_collab_overlay/collab/`.
2. Duplicate `.env.example` and rename it to `.env.local`.
3. Open `.env.local` and configure:
   ```env
   # Convex Deployment Url
   NEXT_PUBLIC_CONVEX_URL=https://your-deployment-name.convex.cloud
   CONVEX_DEPLOYMENT=dev:your-deployment-name

   # Clerk Configurations
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_yourClerkPublishableKey
   CLERK_SECRET_KEY=sk_test_yourClerkSecretKey

   # Liveblocks Configurations
   LIVEBLOCKS_PUBLIC_KEY=pk_dev_yourLiveblocksPublicKey
   LIVEBLOCKS_SECRET_KEY=sk_dev_yourLiveblocksSecretKey
   ```
4. Open `convex/auth.config.ts` and update the Clerk issuer URL:
   ```typescript
   domain: "https://your-clerk-jwt-issuer-domain.clerk.accounts.dev"
   ```

### Step 5: Inclusive Avatar WebRTC Meeting System (`avatar11/meeting`)
1. **Server Setup**:
   - Navigate to `avatar11/meeting/server/`.
   - Duplicate `.env.example` and rename it to `.env`.
   - Update `BACKEND_URL` if you want other network clients to connect (e.g. `http://<your-lan-ip>:3000`).
2. **Frontend Setup**:
   - Navigate to `avatar11/meeting/frontend/`.
   - Duplicate `.env.example` and rename it to `.env`.
   - Update `VITE_BACKEND_URL` to point to the server URL (e.g. `http://localhost:3000`).

### Step 6: HTTPS Developer SSL Certificates (`.certs`)
For browser webcam capture and microphone access to operate, browsers require secure origins (HTTPS). 
1. Install `mkcert` or use `openssl` to generate certificates for `localhost` and your LAN IP.
   - Example command: `mkcert localhost 192.168.1.5` (replace with your LAN IP).
2. Save the files as `cert.pem` and `key.pem` inside the `.certs/` folder.

---

## 🚀 Running the Platform Components

Open multiple terminals in the respective subfolders to start the servers.

### 🔌 Run Port Cleaner (Optional)
If you ever encounter port collision errors:
```bash
# From the root directory:
node scripts/kill-ports.js
```

### 1. Launch AI Backend
```bash
cd ai-backend
npm install
npm run dev # Launches on Port 3001
```

### 2. Launch Gateway Portal
```bash
cd firstlandpageloginpageint
npm install
npm run dev # Launches Vite Client on Port 5173
```

### 3. Launch Python Overlay Backend (FastAPI)
```bash
cd integrated_collab_rewind/integrated_collab_overlay/backend
# Create virtual environment
python -m venv .venv
# Activate virtual environment (Windows)
.venv\Scripts\activate
# Install requirements
pip install -r requirements.txt
# Run FastAPI server via Uvicorn
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Launch Next.js Whiteboard
```bash
cd integrated_collab_rewind/integrated_collab_overlay/collab
npm install
# Link convex database (first time only)
npx convex dev
# Run development server
npm run dev # Launches Next.js Client on Port 3000
```

### 5. Launch Overlay React Frontend
```bash
cd integrated_collab_rewind/integrated_collab_overlay/frontend
npm install
npm run dev # Launches Vite client on Port 5174
```

### 6. Launch Rewind Playback DVR Server
```bash
cd integrated_collab_rewind/rewind-server
npm install
node server.js # Launches WebSocket server on Port 9000
```

### 7. Launch Avatar Meeting Coordinator (Server & Client)
- **Server**:
  ```bash
  cd avatar11/meeting/server
  npm install
  node server.js # Launches socket listener on Port 3000
  ```
- **Frontend**:
  ```bash
  cd avatar11/meeting/frontend
  npm install
  npm run dev # Launches Avatar meeting WebRTC interface on Port 5175
  ```
