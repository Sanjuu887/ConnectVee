const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    filename,
  );

const bridgeJwt = require("../src/lib/collab-bridge-jwt.ts");
const meetings = require("../convex/meetings.ts");
const documents = require("../convex/documents.ts");
const roomAccess = require("../convex/roomAccess.ts");

function makeDbFixture() {
  const tables = {
    meetings: [],
    meetingParticipants: [],
    meetingFiles: [],
    fileEditAccess: [],
    fileAccessRequests: [],
    accessRequests: [],
    documents: [{ _id: "doc-1", ownerId: "user_host", title: "Private Personal Doc" }],
    whiteboardData: [],
    pptSlides: [],
    pptImages: [],
    chatMessages: [],
    fileCursors: [],
  };
  function query(table) {
    let rows = tables[table].slice();
    const cursor = {
      withIndex(_index, cb) {
        const b = { eq(k, v) { rows = rows.filter((r) => r[k] === v); return b; } };
        cb(b);
        return cursor;
      },
      filter(cb) {
        const b = {
          field: (k) => k,
          eq: (k, v) => (r) => r[k] === v,
          and: (...ps) => (r) => ps.every((p) => p(r)),
        };
        rows = rows.filter(cb(b));
        return cursor;
      },
      order() { return cursor; },
      first: async () => rows[0] ?? null,
      collect: async () => rows,
    };
    return cursor;
  }
  const get = (id) => Object.values(tables).flat().find((r) => r._id === id);
  const db = {
    get: async (id) => get(id) ?? null,
    query,
    patch: async (id, patch) => Object.assign(get(id), patch),
    insert: async (table, val) => {
      const id = `${table}-${tables[table].length}`;
      tables[table].push({ _id: id, ...val });
      return id;
    },
    delete: async (id) => {
      for (const rows of Object.values(tables)) {
        const i = rows.findIndex((r) => r._id === id);
        if (i !== -1) { rows.splice(i, 1); return; }
      }
    },
  };
  const ctx = (identity) => ({
    db,
    scheduler: { runAt: async () => {} },
    auth: { getUserIdentity: async () => identity },
  });
  return { tables, ctx };
}

test("RS256 bridge JWT signs, verifies against public-only JWKS, and binds room/member/role", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const jwksUri = bridgeJwt.buildJwksDataUriFromPrivateKey(privatePem);
  assert.match(jwksUri, /^data:application\/json;base64,/);
  const jwks = JSON.parse(Buffer.from(jwksUri.split(",")[1], "base64").toString("utf8"));
  assert.equal(jwks.keys.length, 1);
  assert.equal(jwks.keys[0].d, undefined);
  assert.equal(jwks.keys[0].alg, "RS256");

  const roomId = "a".repeat(16);
  const memberId = "host-" + "b".repeat(24);
  const { token, expiresAt } = bridgeJwt.signCollabBridgeJwt({
    subject: `cv:${roomId}:${memberId}`,
    name: "Host",
    roomId,
    memberId,
    role: "host",
    ttlSeconds: 120,
    privateKeyPem: privatePem,
  });
  assert.ok(expiresAt > Date.now() + 60_000);

  const [hdr, pay, sig] = token.split(".");
  assert.equal(
    crypto.verify("RSA-SHA256", Buffer.from(`${hdr}.${pay}`), publicKey, Buffer.from(sig, "base64url")),
    true,
  );
  const claims = JSON.parse(Buffer.from(pay, "base64url").toString("utf8"));
  assert.equal(claims.aud, bridgeJwt.COLLAB_BRIDGE_JWT_AUDIENCE);
  assert.equal(claims.scope, "collab_room");
  assert.equal(claims.collab_room, roomId);
  assert.equal(claims.collab_member, memberId);
  assert.equal(claims.collab_role, "host");
  assert.equal(claims.purpose, "collaboration-embed");
});

test("bridge identity is confined to its assigned room, blocked from documents/create/join, and promotes cleanly on Clerk login", async () => {
  const { tables, ctx } = makeDbFixture();
  const secret = "bridge-test-secret-" + "z".repeat(40);
  const oldSecret = process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
  process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET = secret;
  const sign = (claims) => {
    const assertion = JSON.stringify(claims);
    return { assertion, signature: crypto.createHmac("sha256", secret).update(assertion).digest("hex") };
  };

  try {
    const roomA = "1".repeat(16);
    const roomB = "2".repeat(16);
    const hostMember = "host-" + "a".repeat(24);
    const hostPlaceholder = `cv:${roomA}:${hostMember}`;
    const bridgeHost = {
      subject: hostPlaceholder,
      name: "Host",
      scope: "collab_room",
      collab_room: roomA,
      collab_member: hostMember,
      collab_role: "host",
    };

    // Bridge JWT cannot touch personal/org documents or standalone create/join
    await assert.rejects(documents.getByIds._handler(ctx(bridgeHost), { ids: ["doc-1"] }), /Clerk authentication required/);
    await assert.rejects(documents.getById._handler(ctx(bridgeHost), { id: "doc-1" }), /Document access denied/);
    await assert.rejects(documents.create._handler(ctx(bridgeHost), { title: "Hack" }), /Clerk authentication required/);
    await assert.rejects(meetings.create._handler(ctx(bridgeHost), { title: "Hack" }), /Clerk authentication required/);
    await assert.rejects(meetings.join._handler(ctx(bridgeHost), { meetingCode: "ABCD-EFGH-IJKL" }), /Clerk authentication required/);

    // Wrong-purpose assertion rejected
    await assert.rejects(
      meetings.getOrCreate._handler(
        ctx(bridgeHost),
        sign({
          room: roomA,
          member: hostMember,
          name: "Host",
          role: "host",
          clerk: hostPlaceholder,
          purpose: "wrong-purpose",
          exp: Date.now() + 10_000,
        }),
      ),
      /Invalid or expired meeting admission/,
    );

    // Host opens embedded iframe FIRST (ticket-only bridge JWT)
    const iframeSession = await meetings.getOrCreate._handler(
      ctx(bridgeHost),
      sign({
        room: roomA,
        member: hostMember,
        name: "Host",
        role: "host",
        clerk: hostPlaceholder,
        purpose: "collaboration-admission",
        exp: Date.now() + 10_000,
      }),
    );
    assert.equal(iframeSession.role, "host");
    assert.equal(iframeSession.meetingCode, roomA);

    // Bridge JWT for Room B cannot enter Room A
    const bridgeWrongRoom = { ...bridgeHost, collab_room: roomB };
    await assert.rejects(
      roomAccess.requireRoom(ctx(bridgeWrongRoom), iframeSession.meetingId),
      /Room access denied/,
    );
    await assert.rejects(
      meetings.getOrCreate._handler(
        ctx(bridgeWrongRoom),
        sign({
          room: roomA,
          member: hostMember,
          name: "Host",
          role: "host",
          clerk: hostPlaceholder,
          purpose: "collaboration-admission",
          exp: Date.now() + 10_000,
        }),
      ),
      /Room access denied/,
    );

    // Unauthenticated direct access still rejected
    await assert.rejects(roomAccess.requireRoom(ctx(null), iframeSession.meetingId), /Authentication required/);

    // Host uploads a file while in iframe placeholder identity
    tables.meetingFiles.push({ _id: "f-1", meetingId: iframeSession.meetingId, uploaderId: hostPlaceholder, isActive: true });

    // Host later signs into Clerk in a standalone new tab -> atomically promotes ownership
    const clerkHost = { subject: "user_clerk_real_host", name: "Host" };
    const tabSession = await meetings.getOrCreate._handler(
      ctx(clerkHost),
      sign({
        room: roomA,
        member: hostMember,
        name: "Host",
        role: "host",
        clerk: "user_clerk_real_host",
        purpose: "collaboration-admission",
        exp: Date.now() + 10_000,
      }),
    );
    assert.equal(tabSession.meetingId, iframeSession.meetingId);
    assert.equal(tabSession.role, "host");
    assert.equal(tables.meetings[0].hostId, "user_clerk_real_host");
    assert.equal(tables.meetingFiles[0].uploaderId, "user_clerk_real_host");
  } finally {
    if (oldSecret === undefined) delete process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
    else process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET = oldSecret;
  }
});
