import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import net from "node:net";

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const pyScript = `
import os, json, uvicorn
from fastapi import FastAPI
from unittest.mock import patch
from pathlib import Path
import sys
sys.path.insert(0, os.getcwd())
import routes.rooms as rooms
import routes.scheduled as scheduled

TOKENS = {
    "host.tok": {"uid": "uid-host-1", "name": "Host Name", "email": "host@example.com", "email_verified": True},
    "invited.tok": {"uid": "uid-guest-1", "name": "Invited Profile Name", "email": "invited@example.com", "email_verified": True},
    "stranger.tok": {"uid": "uid-stranger-1", "name": "Stranger Name", "email": "stranger@example.com", "email_verified": True},
}
def fake_verify(token):
    if token not in TOKENS:
        from fastapi import HTTPException
        raise HTTPException(401, "Invalid token")
    return TOKENS[token]

rooms.verify_token = fake_verify
scheduled.verify_token = fake_verify
app = FastAPI()
app.include_router(rooms.router)
app.include_router(scheduled.router)
uvicorn.run(app, host="127.0.0.1", port=int(os.environ["TEST_PY_PORT"]), log_level="warning")
`;

const pyPort = await freePort();
const aiPort = await freePort();
const pyProc = spawn("python", ["-B", "-c", pyScript], {
  cwd: join(process.cwd(), "backend"),
  env: { ...process.env, TEST_PY_PORT: String(pyPort) },
  stdio: ["ignore", "pipe", "pipe"],
});
const aiProc = spawn(process.execPath, ["server.js"], {
  cwd: join(process.cwd(), "ai-services", "assistant"),
  env: {
    ...process.env,
    PORT: String(aiPort),
    CONNECTVEE_MEETING_BACKEND_URL: `http://127.0.0.1:${pyPort}`,
    CONNECTVEE_LOGIN_APP_URL: "http://127.0.0.1:5173",
    CONNECTVEE_MEETING_APP_URL: "http://127.0.0.1:5174",
    BREVO_SMTP_KEY: "",
    BREVO_LOGIN: "",
    BREVO_FROM_EMAIL: "",
    SMTP_HOST: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

const scheduleFile = join(process.cwd(), "ai-services", "assistant", "scheduled_meetings.json");
let createdMeetingId = null;

try {
  await Promise.all([
    waitForHealth(`http://127.0.0.1:${pyPort}/room/nonexistent`),
    waitForHealth(`http://127.0.0.1:${aiPort}/health`),
  ]);

  // 1. Schedule validation: reject invalid email
  const badEmail = await fetch(`http://127.0.0.1:${aiPort}/api/schedule`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer host.tok" },
    body: JSON.stringify({
      title: "Architecture Sync",
      dateTime: new Date(Date.now() + 3600000).toISOString(),
      participants: ["not-an-email"],
      timeZone: "Asia/Kolkata",
      durationMinutes: 45,
    }),
  });
  assert.equal(badEmail.status, 400);

  // 2. Schedule valid meeting with duplicate casing emails, timezone, duration
  const schedRes = await fetch(`http://127.0.0.1:${aiPort}/api/schedule`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer host.tok" },
    body: JSON.stringify({
      title: "Architecture Sync",
      description: "Design review",
      dateTime: new Date(Date.now() + 3600000).toISOString(),
      participants: ["Invited@Example.com", "invited@example.com"],
      timeZone: "Asia/Kolkata",
      durationMinutes: 45,
    }),
  });
  assert.equal(schedRes.status, 200);
  const sched = await schedRes.json();
  createdMeetingId = sched.meeting.id;
  assert.equal(sched.meeting.participants.length, 1);
  assert.equal(sched.meeting.timeZone, "Asia/Kolkata");
  assert.equal(sched.meeting.durationMinutes, 45);
  assert.ok(sched.joinUrl.includes("meetingName=Architecture%20Sync"));
  assert.ok(sched.joinUrl.includes("&invite="));
  // Ethereal or none must NEVER report sent: true as if delivered via Brevo/SMTP
  if (sched.emailMode !== "brevo" && sched.emailMode !== "smtp") {
    assert.equal(sched.emailResults[0].sent, false);
  }

  // 3. Scheduled room enforces authentication & invited email access
  const roomCheck = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}`).then((r) => r.json());
  assert.equal(roomCheck.exists, true);
  assert.equal(roomCheck.requires_auth, true);
  assert.equal(roomCheck.expired, false);

  const unauthJoin = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/request-join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_name: "Anon", mode: "normal" }),
  });
  assert.equal(unauthJoin.status, 401);

  const strangerJoin = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/request-join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer stranger.tok" },
    body: JSON.stringify({ user_name: "Stranger Edited", mode: "normal" }),
  });
  assert.equal(strangerJoin.status, 403);

  const invitedJoin = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/request-join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer invited.tok" },
    body: JSON.stringify({ user_name: "Custom Display Name", mode: "inclusive" }),
  });
  assert.equal(invitedJoin.status, 200);
  const invitedMember = await invitedJoin.json();
  assert.equal(invitedMember.name, "Custom Display Name");
  assert.equal(invitedMember.email, "invited@example.com");
  assert.equal(invitedMember.mode, "inclusive");

  // Pending list shows participant identity + meeting name; cancel removes it cleanly
  const pendingBefore = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/pending`, {
    headers: { Authorization: "Bearer host.tok" },
  }).then((r) => r.json());
  assert.equal(pendingBefore.requests.length, 1);
  assert.equal(pendingBefore.requests[0].email, "invited@example.com");
  assert.equal(pendingBefore.requests[0].meetingName, "Architecture Sync");

  await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/cancel-join`, {
    method: "POST",
    headers: { Authorization: "Bearer invited.tok" },
  });
  const pendingAfter = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/pending`, {
    headers: { Authorization: "Bearer host.tok" },
  }).then((r) => r.json());
  assert.equal(pendingAfter.requests.length, 0);

  // 4. PATCH update + expired room enforcement
  const patchRes = await fetch(`http://127.0.0.1:${aiPort}/api/schedule/${createdMeetingId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer host.tok" },
    body: JSON.stringify({
      title: "Architecture Sync Updated",
      dateTime: new Date(Date.now() - 4 * 3600000).toISOString(),
      durationMinutes: 30,
    }),
  });
  assert.equal(patchRes.status, 200);
  const expiredJoin = await fetch(`http://127.0.0.1:${pyPort}/room/${sched.roomId}/request-join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer invited.tok" },
    body: JSON.stringify({ user_name: "Late Guest", mode: "normal" }),
  });
  assert.equal(expiredJoin.status, 410);

  // 5. Clean up scheduled record
  const delRes = await fetch(`http://127.0.0.1:${aiPort}/api/schedule/${createdMeetingId}`, {
    method: "DELETE",
    headers: { Authorization: "Bearer host.tok" },
  });
  assert.equal(delRes.status, 200);

  console.log("PASS scheduling validation, timezone/duration metadata, honest email delivery status, invite auth enforcement, custom display name, pending cancel, and expiry");
} finally {
  pyProc.kill();
  aiProc.kill();
  await Promise.allSettled([once(pyProc, "exit"), once(aiProc, "exit")]);
}
