const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

function loadTs(filePath, mocks = {}) {
  const fullPath = path.resolve(filePath);
  const src = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = new Module(fullPath);
  mod.filename = fullPath;
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request in mocks) return mocks[request];
    if (request === "@/lib/collab-bridge-jwt") {
      return loadTs(path.resolve(__dirname, "../src/lib/collab-bridge-jwt.ts"), mocks);
    }
    if (request === "../../../../convex/_generated/api") {
      return { api: { meetings: { getOrCreate: "meetings:getOrCreate" } } };
    }
    return origLoad.call(this, request, parent, isMain);
  };
  try {
    mod._compile(outputText, fullPath);
  } finally {
    Module._load = origLoad;
  }
  return mod.exports;
}

test("middleware allows /meetings/collaborate and /api/meeting-admission while protecting all other routes", async () => {
  const protectedCalls = [];
  const createRouteMatcher = (patterns) => (req) =>
    patterns.some((p) => {
      const re = new RegExp("^" + p + "$");
      return re.test(req.nextUrl.pathname);
    });
  const clerkMiddleware = (handler) => handler;
  const mw = loadTs(path.resolve(__dirname, "../src/middleware.ts"), {
    "@clerk/nextjs/server": { clerkMiddleware, createRouteMatcher },
  });

  const run = async (pathname) => {
    const auth = {
      protect: async () => {
        protectedCalls.push(pathname);
      },
    };
    await mw.default(auth, { nextUrl: { pathname } });
  };

  await run("/meetings/collaborate");
  await run("/meetings/collaborate?roomId=abc");
  await run("/api/meeting-admission");
  assert.deepEqual(protectedCalls, []);

  await run("/");
  await run("/documents");
  await run("/documents/123");
  await run("/meetings");
  await run("/api/liveblocks-auth");
  await run("/api/livekit-token");
  assert.deepEqual(protectedCalls, [
    "/",
    "/documents",
    "/documents/123",
    "/meetings",
    "/api/liveblocks-auth",
    "/api/livekit-token",
  ]);
});

test("/api/meeting-admission accepts valid room-scoped ticket without Clerk session and rejects missing/invalid/expired/wrong-room tickets", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const bridgeSecret = "test-admission-secret-" + "k".repeat(40);
  const roomA = "a".repeat(16);
  const memberA = "host-" + "b".repeat(24);
  const savedEnv = {
    CONNECTVEE_COLLAB_BRIDGE_SECRET: process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET,
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
    COLLAB_BRIDGE_JWT_PRIVATE_KEY: process.env.COLLAB_BRIDGE_JWT_PRIVATE_KEY,
    CONNECTVEE_MEETING_BACKEND_URL: process.env.CONNECTVEE_MEETING_BACKEND_URL,
  };
  const origFetch = global.fetch;

  process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET = bridgeSecret;
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://example.convex.cloud";
  process.env.COLLAB_BRIDGE_JWT_PRIVATE_KEY = privatePem;
  process.env.CONNECTVEE_MEETING_BACKEND_URL = "https://backend.example.com";

  let lastConvexToken = "";
  class FakeConvexHttpClient {
    setAuth(tok) {
      lastConvexToken = tok;
    }
    async mutation(_ref, args) {
      const claims = JSON.parse(args.assertion);
      return {
        meetingId: "m-1",
        role: claims.role === "host" ? "host" : "viewer",
        oderId: claims.clerk,
        userName: claims.name,
        meetingCode: claims.room,
      };
    }
  }

  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(init.headers["X-Collab-Bridge"], bridgeSecret);
    if (body.ticket === "valid-ticket" && url.endsWith(`/room/${roomA}/collaboration-verify`)) {
      const assertion = JSON.stringify({
        room: roomA,
        member: memberA,
        name: "Host",
        role: "host",
        clerk: `cv:${roomA}:${memberA}`,
        purpose: "collaboration-admission",
        exp: Date.now() + 10_000,
      });
      const signature = crypto.createHmac("sha256", bridgeSecret).update(assertion).digest("hex");
      return new Response(JSON.stringify({ assertion, signature }), { status: 200 });
    }
    if (body.ticket === "wrong-room-assertion") {
      const assertion = JSON.stringify({
        room: "c".repeat(16),
        member: memberA,
        name: "Host",
        role: "host",
        clerk: `cv:${"c".repeat(16)}:${memberA}`,
        purpose: "collaboration-admission",
        exp: Date.now() + 10_000,
      });
      const signature = crypto.createHmac("sha256", bridgeSecret).update(assertion).digest("hex");
      return new Response(JSON.stringify({ assertion, signature }), { status: 200 });
    }
    return new Response(JSON.stringify({ detail: "Meeting membership no longer active" }), { status: 403 });
  };

  try {
    const route = loadTs(path.resolve(__dirname, "../src/app/api/meeting-admission/route.ts"), {
      "@clerk/nextjs/server": {
        auth: async () => ({ userId: null, getToken: async () => null }),
      },
      "convex/browser": { ConvexHttpClient: FakeConvexHttpClient },
    });

    // 1. Missing ticket without Clerk -> 401
    const unauth = await route.POST(
      new Request("https://connect-vee.vercel.app/api/meeting-admission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: roomA }),
      }),
    );
    assert.equal(unauth.status, 401);

    // 2. Valid ticket -> 200 with verified RS256 bridgeToken and no-store cache header
    const ok = await route.POST(
      new Request("https://connect-vee.vercel.app/api/meeting-admission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: roomA, ticket: "valid-ticket" }),
      }),
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "no-store");
    const okJson = await ok.json();
    assert.equal(okJson.authMode, "ticket");
    assert.equal(okJson.meetingCode, roomA);
    assert.equal(okJson.bridgeToken, lastConvexToken);
    const [hdr, pay, sig] = okJson.bridgeToken.split(".");
    assert.equal(
      crypto.verify("RSA-SHA256", Buffer.from(`${hdr}.${pay}`), publicKey, Buffer.from(sig, "base64url")),
      true,
    );

    // 3. Invalid/expired ticket -> 403
    const bad = await route.POST(
      new Request("https://connect-vee.vercel.app/api/meeting-admission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: roomA, ticket: "expired-or-invalid" }),
      }),
    );
    assert.equal(bad.status, 403);

    // 4. Mismatched room claim in assertion -> 403
    const wrongRoom = await route.POST(
      new Request("https://connect-vee.vercel.app/api/meeting-admission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: roomA, ticket: "wrong-room-assertion" }),
      }),
    );
    assert.equal(wrongRoom.status, 403);
  } finally {
    global.fetch = origFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
