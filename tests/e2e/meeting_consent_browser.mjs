import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

let origin = process.env.CONNECTVEE_TEST_URL || "http://127.0.0.1:5174";
let vite, backend, storage, browser;
async function startIsolatedServices() {
  storage = await mkdtemp(joinPath(tmpdir(), "connectvee-browser-"));
  backend = spawn("python", ["-B", "-c", [
    "import config, os, sys",
    "config.DB_FILE=os.path.join(sys.argv[1], 'browser.db')",
    "config.UPLOAD_FOLDER=os.path.join(sys.argv[1], 'uploads')",
    "import main, uvicorn, routes.rooms",
    "from fastapi import HTTPException",
    "exec(" + JSON.stringify("def fixture_verify(token):\n if token not in ('fixture.host.valid','fixture.other.valid'): raise HTTPException(401)\n return {'uid': token, 'name': token}") + ")",
    "routes.rooms.verify_token=fixture_verify",
    "import services.locker_auth; services.locker_auth.verify_token=fixture_verify",
    "exec(" + JSON.stringify("@main.app.middleware('http')\nasync def _fixture_allow_guest(req, call_next):\n resp = await call_next(req)\n if req.method == 'POST' and req.url.path == '/create-room' and resp.status_code == 200:\n  for r in routes.rooms.active_rooms.values(): r['require_auth'] = False\n return resp") + ")",
    "uvicorn.run(main.app, host='127.0.0.1', port=0)",
  ].join("; "), storage], { cwd: fileURLToPath(new URL("../../backend/", import.meta.url)) });
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("FastAPI startup timed out")), 30000);
    backend.stderr.on("data", (bytes) => {
      const match = bytes.toString().match(/Uvicorn running on http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    backend.once("error", (error) => { clearTimeout(timeout); reject(error); });
    backend.once("exit", (code) => { clearTimeout(timeout); reject(new Error("FastAPI exit " + code)); });
  });
  process.env.CONNECTVEE_MEETING_HTTP_TARGET = "http://127.0.0.1:" + port;
  process.env.CONNECTVEE_MEETING_WS_TARGET = "ws://127.0.0.1:" + port;
  const root = new URL("../../frontend/meeting/", import.meta.url);
  const requireFrontend = createRequire(new URL("package.json", root));
  const { createServer } = await import(pathToFileURL(requireFrontend.resolve("vite")).href);
  vite = await createServer({ root: fileURLToPath(root), server: { host: "127.0.0.1", port: Number(process.env.CONNECTVEE_TEST_PORT || 15175) } });
  await vite.listen();
  origin = vite.resolvedUrls.local[0].replace(/\/$/, "");
}

const launchOptions = {
  executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  defaultViewport: { width: 1440, height: 900 },
  args: ["--no-sandbox", "--use-fake-ui-for-media-stream", ...(process.argv.includes("--software-encode") ? ["--disable-accelerated-video-encode", "--disable-gpu"] : [])],
};
let room, otherRoom;
const isolated = process.argv.includes("--isolated-services");
const hostToken = isolated ? "fixture.host.valid" : process.env.CONNECTVEE_TEST_HOST_TOKEN;
const otherToken = isolated ? "fixture.other.valid" : process.env.CONNECTVEE_TEST_OTHER_TOKEN;
async function api(path, options = {}) {
  const response = await fetch(origin + "/api" + path, options);
  assert(response.ok, "Admission request failed: " + response.status + " " + path);
  return response.json();
}
async function createRoom(token, name) {
  return (await api("/create-room", {method:"POST", headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({meeting_name:name})})).room_id;
}
async function admitGuest(roomId, name) {
  const member = await api("/room/" + roomId + "/request-join", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_name:name})});
  await api("/room/" + roomId + "/approve/" + member.user_id, {method:"POST",headers:{Authorization:"Bearer "+hostToken}});
  return member.guest_credential;
}
async function fixtureTicket(roomId, label) {
  const credential = await admitGuest(roomId, label);
  return (await api("/room/" + roomId + "/signaling-ticket",{method:"POST",headers:{"X-Meeting-Guest":credential}})).ticket;
}
const traces = [];
const consentTrigger = 'button[aria-label="Recording consent"]';
const panel = 'section[aria-label="Recording consent"]';
const CONSENT_ACTIONS = new Set(["consent to recording", "decline recording", "withdraw consent"]);

async function ensureConsentOpen(page) {
  const alreadyOpen = await page.$(panel);
  if (alreadyOpen) return;
  const trigger = await page.waitForSelector(consentTrigger, { visible: true, timeout: 15000 });
  await trigger.click();
  await page.waitForSelector(panel, { visible: true, timeout: 15000 });
}

async function click(page, labels) {
  const lower = labels.map((label) => label.toLowerCase());
  if (lower.some((name) => CONSENT_ACTIONS.has(name))) {
    await ensureConsentOpen(page);
  }
  const button = await page.waitForFunction((names) =>
    [...document.querySelectorAll("button")].find((item) => {
      if (item.disabled) return false;
      const text = (item.textContent || "").trim().toLowerCase();
      const aria = (item.getAttribute("aria-label") || "").trim().toLowerCase();
      return names.includes(text) || names.includes(aria);
    }), { timeout: 15000 }, lower);
  await button.asElement().click();
}

async function status(page, label) {
  await ensureConsentOpen(page);
  const ratioMatch = label.match(/^(\d+\/\d+)\s+consented$/i);
  await page.waitForFunction((selector, expected, ratio) => {
    const node = document.querySelector(selector);
    if (!node) return false;
    const normalized = (node.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (ratio) return normalized.includes(ratio.toLowerCase());
    return normalized.includes(expected.toLowerCase());
  }, { timeout: 15000 }, panel, label, ratioMatch ? ratioMatch[1] : null);
}

async function join(label, path, host = false) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const trace = { label, page, events: [] };
  traces.push(trace);
  page.on("pageerror", (error) => trace.events.push(error.message));
  page.on("console", (message) => {
    if (/Connecting to room|Media acquisition|WebSocket connection .* failed/.test(message.text())) {
      trace.events.push(message.text());
    }
  });
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  cdp.on("Network.webSocketFrameError", ({ errorMessage }) => trace.events.push(errorMessage));
  for (const event of ["webSocketFrameSent", "webSocketFrameReceived"]) {
    cdp.on("Network." + event, ({ response }) => {
      try {
        const message = JSON.parse(response.payloadData);
        if (message.type === "room-users" || message.appType?.includes("recording")) {
          trace.events.push([event, message.appType || message.type, message.active, message.votes]);
        }
      } catch { /* Non-JSON traffic is unrelated to consent. */ }
    });
  }
  const url = new URL(path, origin);
  const roomId = url.pathname.startsWith("/join/") ? url.pathname.split("/").pop() : url.searchParams.get("room");
  if (host) {
    url.hash = new URLSearchParams({locker_token:roomId === room ? hostToken : otherToken}).toString();
  } else {
    const credential = await admitGuest(roomId, label);
    await page.evaluateOnNewDocument((id, token) => sessionStorage.setItem("connectvee_guest:" + id, token), roomId, credential);
  }
  await page.goto(url.href, { timeout: 15000 });
  await click(page, ["Allow Camera & Microphone"]);
  await click(page, host ? ["Start Meeting", "Start Without Devices"] : ["Join Meeting", "Join Without Devices"]);
  await status(page, "Consent to recording");
  return { context, page };
}

try {
  if (process.argv.includes("--isolated-services")) await startIsolatedServices();
  if (!hostToken || !otherToken) throw new Error("Supply two real Firebase tokens for non-isolated browser tests");
  room = await createRoom(hostToken, "Consent");
  otherRoom = await createRoom(otherToken, "Separate");
  browser = await puppeteer.launch(launchOptions);
  const host = await join("host", "/meeting?host=true&room=" + room, true);
  const inclusiveGuestPath =
    process.argv.includes("--inclusive") || process.argv.includes("--inclusive-only")
      ? "/join/" + room + "?mode=inclusive"
      : "/join/" + room;
  const guest = await join("guest", inclusiveGuestPath);
  const other = await join("separate room", "/meeting?room=" + otherRoom, true);
  if (process.argv.includes("--locker-save")) {
    assert(isolated, "Locker save fixture requires disposable storage");
    await status(host.page, "0/2 consented");
    await click(host.page, ["Consent to recording"]);
    await click(guest.page, ["Consent to recording"]);
    await status(host.page, "2/2 consented");
    await status(guest.page, "Recording enabled");
    await host.page.bringToFront();
    await new Promise(resolve => setTimeout(resolve, 1000));
    const caption = "Locker recording fixture " + room;
    await host.page.evaluate(text => window.mockSpeech(text), caption);
    await new Promise(resolve => setTimeout(resolve, 3200));
    await click(host.page, ["Leave"]);
    await status(host.page, "Recording off");
    await click(host.page, ["Save to Locker"]);
    // Saving navigates away; query the persisted result rather than reading a
    // Puppeteer response body after the originating page has navigated.
    const headers = { Authorization: "Bearer " + hostToken };
    let saved;
    for (let attempt = 0; attempt < 40 && !saved; attempt++) {
      const result = await api("/meetings", { headers, signal: AbortSignal.timeout(5000) });
      saved = result.meetings.find(item => item.meeting_name === "Consent");
      if (!saved) await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert(saved, "Recording was not persisted");
    const detail = await api("/meeting/" + saved.meeting_id, { headers, signal: AbortSignal.timeout(5000) });
    assert(detail.transcript.includes(caption));
    assert.equal(detail.is_owner, true);
    const url = origin + "/api/video/" + encodeURIComponent(detail.video_url);
    const recording = await fetch(url, { headers });
    assert.equal(recording.status, 200);
    const bytes = Buffer.from(await recording.arrayBuffer());
    assert(bytes.length > 1000);
    const range = await fetch(url, { headers: { ...headers, Range: "bytes=0-99" } });
    assert.equal(range.status, 206);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(0, 100));
    assert.equal((await fetch(url, { headers: { Authorization: "Bearer " + otherToken } })).status, 404);
    assert.equal((await fetch(url)).status, 401);
    if (process.env.CONNECTVEE_SAVED_RECORDING_OUTPUT) await writeFile(process.env.CONNECTVEE_SAVED_RECORDING_OUTPUT, bytes);
    console.log("PASS actual browser recording saved to Locker, transcript associated, owner range playback and unauthorized access denied (" + bytes.length + " bytes)");
  } else if (process.argv.includes("--assistant-only")) {
    const caption = "I will review the private budget on Friday " + room;
    await host.page.evaluate(async ({ roomId, text, ticket }) => {
      const socket = new WebSocket("ws://" + location.host + "/ws-backend/ws?room_id=" + roomId + "&ticket=" + ticket);
      await new Promise((resolve, reject) => {
        socket.onerror = reject;
        socket.onmessage = (event) => {
          if (JSON.parse(event.data).type === "room-users") resolve();
        };
      });
      socket.send(JSON.stringify({ type: "app-message", appType: "speech", text }));
    }, { roomId: room, text: caption, ticket: await fixtureTicket(room, "Caption fixture") });
    await click(host.page, ["AI Assistant"]);
    await host.page.type(".ai-chat-input", "action items");
    await host.page.keyboard.press("Enter");
    await host.page.waitForFunction((text) => [...document.querySelectorAll(".ai-msg-ai")].some(
      (message) => message.textContent.includes(text) && message.textContent.includes("Action Items"),
    ), {}, caption);
    for (const participant of [guest, other]) await click(participant.page, ["Chat"]);
    // Live Captions are enabled by default and show the room caption, while the private AI answer stays out of chat until shared
    assert(!await guest.page.evaluate(() => document.body.innerText.includes("Action Items:")));
    assert(!await other.page.evaluate((text) => document.body.innerText.includes(text) || document.body.innerText.includes("Action Items:"), caption));
    await click(host.page, ["Share to meeting chat"]);
    await click(host.page, ["Cancel"]);
    assert(!await guest.page.evaluate(() => document.body.innerText.includes("Action Items:")));
    await click(host.page, ["Share to meeting chat"]);
    await click(host.page, ["Confirm share"]);
    await guest.page.waitForFunction((text) => document.body.innerText.includes("Action Items:") && document.body.innerText.includes(text), {}, caption);
    assert(!await other.page.evaluate((text) => document.body.innerText.includes(text), caption));
    await click(host.page, ["AI Assistant"]);
    await host.page.waitForSelector(".ai-chat-input", { hidden: true });
    await click(host.page, ["AI Assistant"]);
    await host.page.waitForSelector(".ai-chat-input");
    assert.equal((await host.page.$$(".ai-msg-ai")).length, 0);
    console.log("PASS controlled caption through real signaling, private local assistant answer, confirmed share, room isolation and reopen");
    await host.page.setRequestInterception(true);
    const matches = (request) => request.url().endsWith("/ai-api/api/chat");
    const submitted = new Promise((resolve) => {
      host.page.on("request", (request) => {
        // Deliberately leave the request pending. No provider reply is simulated.
        if (matches(request)) resolve(JSON.parse(request.postData()));
        else void request.continue().catch(() => {});
      });
    });
    const cancelled = new Promise((resolve) => {
      host.page.on("requestfailed", (request) => {
        if (matches(request)) resolve(request.failure()?.errorText);
      });
    });
    await host.page.type(".ai-chat-input", "summary");
    await host.page.keyboard.press("Enter");
    const payload = await Promise.race([submitted, new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Assistant request was not issued")), 5000))]);
    assert.equal(payload.meetingContext, true);
    assert(payload.systemOverride.includes(caption));
    await click(host.page, ["AI Assistant"]);
    assert.match(await Promise.race([cancelled, new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Panel close did not abort the request")), 5000))]), /ABORTED/i);
    console.log("PASS live caption context in provider request, cancelled on panel close");
  } else {
  if (!process.argv.includes("--inclusive-only")) {
  await status(host.page, "0/2 consented");
  await status(guest.page, "Your consent pending");
  const chat = 'input[placeholder^="Type a message"]';
  for (const participant of [host, guest, other]) await click(participant.page, ["Chat"]);
  const privateMessage = "room-private-" + room;
  await host.page.bringToFront();
  await host.page.waitForSelector(chat, { visible: true });
  await host.page.type(chat, privateMessage);
  await host.page.keyboard.press("Enter");
  await guest.page.waitForFunction((text) => document.body.innerText.includes(text), { timeout: 5000 }, privateMessage);
  assert(!await other.page.evaluate((text) => document.body.innerText.includes(text), privateMessage));
  console.log("PASS room chat is visible to the invited room and absent in the separate room");
  await click(host.page, ["Rewind"]);
  const toggle = 'button[aria-label="Enable live rewind"]';
  await host.page.waitForSelector(toggle);
  await host.page.click(toggle);
  const slider = 'input[aria-label="Rewind position"]';
  await host.page.waitForFunction((selector) => Number(document.querySelector(selector)?.max) > 2200,
    { timeout: 10000 }, slider);
  await host.page.focus(slider);
  await host.page.keyboard.press("Home");
  await host.page.waitForFunction(() => document.body.innerText.includes("BACK TO LIVE"), { timeout: 5000 });
  const playback = 'video[aria-label="Rewind playback"]';
  await host.page.waitForFunction((selector) => {
    const video = document.querySelector(selector);
    return video && !video.paused && video.readyState >= 2;
  }, { timeout: 8000 }, playback);
  // Playback can begin during decoder verification; wait for the controls to be enabled.
  await host.page.waitForSelector('button[aria-label="Pause rewind"]:not([disabled])');
  await host.page.click('button[aria-label="Pause rewind"]');
  await host.page.waitForFunction((selector) => document.querySelector(selector)?.paused === true, {}, playback);
  await host.page.select('select[aria-label="Playback speed"]', "1.5");
  await host.page.waitForFunction((selector) => document.querySelector(selector)?.playbackRate === 1.5, {}, playback);
  await host.page.waitForSelector('button[aria-label="Resume rewind"]:not([disabled])', { timeout: 10000 });
  await host.page.click('button[aria-label="Resume rewind"]');
  await click(host.page, ["BACK TO LIVE"]);
  assert(!await guest.page.$(slider));
  console.log("PASS real browser rewind timeline, seek, return to live and independent playback controls");

  await click(host.page, ["Consent to recording"]);
  await click(guest.page, ["Decline recording"]);
  await status(guest.page, "Your consent declined");
  await status(host.page, "1/2 consented");
  await status(host.page, "Recording enabled");
  await guest.page.waitForSelector('[data-recording-excluded="true"]');
  await click(guest.page, ["Consent to recording"]);
  await status(host.page, "2/2 consented");
  await status(guest.page, "Your consent granted");
  await status(guest.page, "Recording enabled");
  await status(other.page, "0/1 consented");
  await status(other.page, "Recording off");
  await click(guest.page, ["Withdraw consent"]);
  await status(guest.page, "Your consent declined");
  await status(host.page, "1/2 consented");
  await status(host.page, "Recording enabled");
  await click(host.page, ["Withdraw consent"]);
  await status(host.page, "Recording off");
  await host.page.waitForSelector(playback, { hidden: true });
  await click(host.page, ["Consent to recording"]);
  await click(guest.page, ["Consent to recording"]);
  await status(guest.page, "Recording enabled");
  const late = await join("late participant", "/join/" + room);
  await status(host.page, "2/3 consented");
  await status(host.page, "Recording enabled");
  await status(late.page, "Your consent pending");
  await click(late.page, ["Consent to recording"]);
  await status(late.page, "3/3 consented");
  await late.context.close();
  await status(host.page, "2/2 consented");
  await status(host.page, "Recording enabled");
  await status(guest.page, "Recording enabled");
  console.log("PASS participant-wise browser profiles: independent decline/exclusion, withdrawal, late join, leave and separate-room recording state");
  }

  // Verify Normal mode stays locked and prompts to leave and rejoin via lobby
  await click(host.page, ["Inclusive Mode"]);
  await host.page.waitForFunction(() =>
    document.body.innerText.includes("To change your meeting mode, leave this meeting and rejoin through the lobby."));
  await click(host.page, ["Stay in Meeting"]);

  const inclusive = 'aside[aria-label="Inclusive Mode"]';
  let inclusiveViewer = guest;
  if (process.argv.includes("--inclusive") || process.argv.includes("--inclusive-only")) {
    await guest.page.waitForSelector(inclusive, { visible: true });
    const devices = await guest.page.evaluate(async () => {
      const result = {};
      for (const kind of ["audio", "video"]) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
          try {
            if (kind === "audio") {
              const recorder = new MediaRecorder(stream);
              result.audio = await new Promise((resolve, reject) => {
                recorder.onerror = () => reject(new Error("Microphone recorder failed"));
                recorder.ondataavailable = (event) => resolve(event.data.size);
                recorder.start();
                setTimeout(() => recorder.stop(), 450);
              });
            } else result.video = stream.getVideoTracks()[0].readyState;
          } finally { stream.getTracks().forEach((track) => track.stop()); }
        } catch (error) { result[kind] = error.name + ": " + error.message; }
      }
      return result;
    });
    console.log("Real device probe (audio bytes or device error):", devices);
    assert.equal(await guest.page.$$(inclusive + ' input[type="checkbox"]').then((list) => list.length), 0);
    if (devices.video !== "live") {
      await guest.page.waitForFunction((selector) =>
        document.querySelector(selector)?.textContent.includes("Turn on your meeting camera"), {}, inclusive);
    }
    await guest.page.select(inclusive + " select", "en-IN");
    assert.equal(await guest.page.$eval(inclusive + " select", (select) => select.value), "en-IN");
    const inventory = await guest.page.evaluate(async () => (await fetch("/api/inclusive/capabilities")).json());
    assert.equal(inventory.speech_signs.length, 52);
    assert.equal(inventory.recognition_labels.length, 20);
    assert(inventory.speech_signs.includes("hello") && inventory.recognition_labels.includes("hello"));
    console.log("Browser speech status:", await guest.page.$eval(inclusive, (element) =>
      [...element.querySelectorAll("p")].find((item) => item.textContent.includes("Speech-to-Avatar"))?.textContent));
    // Known caption at the signaling boundary. The recognizers themselves
    // are not exercised by this fixture.
    await host.page.evaluate(async ({roomId,ticket}) => {
      const socket = new WebSocket("ws://" + location.host + "/ws-backend/ws?room_id=" + roomId + "&ticket=" + ticket);
      await new Promise((resolve, reject) => {
        socket.onerror = reject;
        socket.onmessage = (event) => {
          if (JSON.parse(event.data).type === "room-users") resolve();
        };
      });
      for (const [appType, payload] of [
        ["speech", { text: "hello" }],
        ["inclusive-sign-state", { enabled: true }],
        ["inclusive-sign-caption", { text: "hello" }],
      ]) socket.send(JSON.stringify({ type: "app-message", appType, ...payload }));
      window.inclusiveFixtureSocket = socket;
    }, {roomId:room,ticket:await fixtureTicket(room,"Inclusive fixture")});
    await guest.page.waitForFunction(() =>
      [...document.querySelectorAll('img[alt^="Avatar signing"]')].some((img) => img.complete && img.naturalWidth > 0),
      { timeout: 15000 });
    await guest.page.waitForSelector(inclusive + " .inclusive-caption");
    assert(!await host.page.$(".inclusive-caption, .inclusive-caption-strip"));
    assert(!await other.page.$(".inclusive-caption, .inclusive-caption-strip"));
    await click(other.page, ["Inclusive Mode"]);
    await other.page.waitForFunction(() =>
      document.body.innerText.includes("To change your meeting mode, leave this meeting and rejoin through the lobby."));
    await click(other.page, ["Stay in Meeting"]);
    assert(!await other.page.$(inclusive));
    await host.page.evaluate(() => window.inclusiveFixtureSocket.close());
    assert(await guest.page.$(inclusive));
    await guest.context.close();
    const rejoined = await join("rejoined participant", "/join/" + room + "?mode=inclusive");
    inclusiveViewer = rejoined;
    await rejoined.page.waitForSelector(inclusive);
    assert(!await rejoined.page.$(inclusive + " .inclusive-caption"));
    console.log("PASS controlled Inclusive caption delivery, real avatar rendering, mode locking, opt-in and room isolation");
  }
  await guest.page.waitForSelector(inclusive, { visible: true }).catch(async () => {
    // When running without --inclusive, spawn an Inclusive Mode participant cleanly via Pre-Join URL
    inclusiveViewer = await join("inclusive participant", "/join/" + room + "?mode=inclusive");
    await inclusiveViewer.page.waitForSelector(inclusive, { visible: true });
  });
  console.log("Inclusive browser media status:", await inclusiveViewer.page.$eval(inclusive, (element) =>
    [...element.querySelectorAll("span")].map((span) => span.textContent).filter((text) =>
      /^(Camera|Microphone) (on|off)$/.test(text)).join(", ")));
  // Verify independent panels: open AI Assistant alongside Rewind without losing either panel
  await click(host.page, ["AI Assistant"]);
  await host.page.waitForSelector(".ai-chat-input");
  await click(host.page, ["Rewind"]);
  await host.page.waitForSelector('button[aria-label="Enable live rewind"]');
  assert(await host.page.$(".ai-chat-input"));
  await click(host.page, ["Rewind"]);
  assert(!await other.page.$(".ai-chat-input"));
  await click(host.page, ["Collaboration"]);
  const collaboration = await host.page.waitForSelector('iframe[title="Collaboration App"]');
  assert.equal(await collaboration.evaluate((frame) => new URL(frame.src).searchParams.get("roomId")), room);
  console.log("PASS mode lock, independent panels, Inclusive panel, private assistant panel, and room-scoped collaboration iframe launch");
  }
} catch (error) {
  for (const { label, page, events } of traces) {
    const body = page.isClosed() ? "" : await Promise.race([page.evaluate(() => document.body.innerText.slice(0, 500)).catch(() => ""), new Promise(resolve => setTimeout(() => resolve("page unavailable"), 2000))]);
    console.error(label, JSON.stringify({ body, events }));
  }
  throw error;
} finally {
  await browser?.close();
  vite?.httpServer?.closeAllConnections?.();
  await vite?.close();
  if (backend && backend.pid && backend.exitCode === null && backend.signalCode === null) {
    const stopped = once(backend, "exit");
    backend.kill();
    await stopped;
  }
  if (storage) await rm(storage, { recursive: true, force: true });
}
