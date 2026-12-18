const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

// Execute the real Convex handlers with a deterministic in-memory DB adapter.
// This is a policy unit test, not a live Convex or Clerk integration test.
require.extensions[".ts"] = (mod, filename) => mod._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename,
);
const files = require("../convex/meetingFiles.ts");
const requests = require("../convex/accessRequests.ts");
const meetings = require("../convex/meetings.ts");
const documents = require("../convex/documents.ts");

function fixture() {
  const tables = {
    meetings: [{ _id: "room", hostId: "host", status: "active" }, { _id: "other", hostId: "outsider", status: "active" }],
    meetingParticipants: [
      { _id: "pHost", meetingId: "room", oderId: "host", role: "host", isActive: true },
      { _id: "p1", meetingId: "room", oderId: "guest", role: "viewer", isActive: true },
      { _id: "p2", meetingId: "room", oderId: "former", role: "editor", isActive: false },
    ],
    meetingFiles: [{ _id: "file", meetingId: "room", uploaderId: "host", isActive: true }],
    fileEditAccess: [],
    fileAccessRequests: [{ _id: "request", meetingId: "room", fileId: "file", requesterId: "guest", requesterName: "Guest", status: "pending" }],
    accessRequests: [{ _id: "roomrequest", meetingId: "room", oderId: "guest", status: "pending" }],
    documents: [{ _id: "doc", ownerId: "host", title: "Private title" }],
    whiteboardData: [],
    pptSlides: [],
    pptImages: [],
    chatMessages: [],
    fileCursors: [],
  };
  function query(table) {
    let rows = tables[table].slice();
    const cursor = {
      withIndex(_index, callback) {
        const builder = { eq(key, value) { rows = rows.filter(row => row[key] === value); return builder; } };
        callback(builder);
        return cursor;
      },
      filter(callback) {
        const builder = {
          field: key => key,
          eq: (key, value) => row => row[key] === value,
          and: (...preds) => row => preds.every((pred) => pred(row)),
        };
        rows = rows.filter(callback(builder));
        return cursor;
      },
      order() { return cursor; },
      first: async () => rows[0] ?? null,
      collect: async () => rows,
    };
    return cursor;
  }
  const get = id => Object.values(tables).flat().find(row => row._id === id);
  const db = {
    get: async id => get(id) ?? null,
    query,
    patch: async (id, patch) => Object.assign(get(id), patch),
    insert: async (table, value) => {
      const id = table + "-" + tables[table].length;
      tables[table].push({ _id: id, ...value });
      return id;
    },
    delete: async (id) => {
      for (const table of Object.values(tables)) {
        const idx = table.findIndex((row) => row._id === id);
        if (idx !== -1) {
          table.splice(idx, 1);
          return;
        }
      }
    },
  };
  const ctx = subject => ({ db, scheduler: { runAt: async () => {} }, auth: { getUserIdentity: async () => subject ? { subject, name: subject } : null } });
  return { tables, ctx };
}

test("anonymous caller cannot impersonate host or participant in role/request queries", async () => {
  const {ctx} = fixture();
  assert.deepEqual(await requests.getPendingRequests._handler(ctx(null), {meetingId:"room", hostId:"host"}), []);
  assert.equal(await requests.getUserRequestStatus._handler(ctx(null), {meetingId:"room", oderId:"guest"}), null);
  assert.equal(await meetings.getUserRole._handler(ctx(null), {meetingId:"room", userId:"guest"}), null);
  assert.equal(await meetings.getUserRole._handler(ctx("former"), {meetingId:"room"}), null);
});

test("document title lookup does not expose private metadata", async () => {
  const {ctx} = fixture();
  await assert.rejects(documents.getByIds._handler(ctx(null), {ids:["doc"]}), /Unauthorized/);
  assert.deepEqual(await documents.getByIds._handler(ctx("outsider"), {ids:["doc"]}), [{id:"doc", name:"[Removed]"}]);
  assert.deepEqual(await documents.getByIds._handler(ctx("host"), {ids:["doc"]}), [{id:"doc", name:"Private title"}]);
});

test("only authorized file editor can write; approval replay and duplicate grant revocation", async () => {
  const {ctx, tables} = fixture();
  const update = { fileId:"file", fileContent:"edited" };
  await assert.rejects(files.updateFileContent._handler(ctx("guest"), update), /File edit access denied/);
  await assert.rejects(files.updateFileContent._handler(ctx("outsider"), update), /Room access denied/);
  await assert.rejects(files.respondToRequest._handler(ctx("guest"), {requestId:"request", approve:true}), /Only the file owner/);
  await files.respondToRequest._handler(ctx("host"), {requestId:"request", approve:true});
  await files.updateFileContent._handler(ctx("guest"), update);
  await assert.rejects(files.respondToRequest._handler(ctx("host"), {requestId:"request", approve:true}), /already been processed/);
  assert.equal(tables.fileEditAccess.length, 1);
  tables.fileEditAccess.push({...tables.fileEditAccess[0], _id:"legacy-duplicate"});
  await files.toggleUserAccess._handler(ctx("host"), {fileId:"file", targetUserId:"guest", targetUserName:"Guest", grantAccess:false});
  assert(tables.fileEditAccess.every(record => record.canEdit === false));
  await assert.rejects(files.updateFileContent._handler(ctx("guest"), update), /File edit access denied/);
  await assert.rejects(files.toggleUserAccess._handler(ctx("host"), {fileId:"file", targetUserId:"outsider", targetUserName:"Outsider", grantAccess:true}), /not an active participant/);
  await files.updateFileContent._handler(ctx("host"), update);
});

test("signed integrated admission binds role, room, member and authenticated Clerk identity", async () => {
  const { ctx, tables } = fixture();
  const secret = "fixture-bridge-secret-" + "x".repeat(40);
  const old = process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
  process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET = secret;
  const { createHmac } = require("node:crypto");
  const sign = claims => {
    const assertion = JSON.stringify(claims);
    return { assertion, signature: createHmac("sha256", secret).update(assertion).digest("hex") };
  };
  const claims = { room:"a".repeat(16), member:"host-"+"b".repeat(24), role:"host", clerk:"host", name:"Host", exp:Date.now()+10000 };
  try {
    const proof = sign(claims);
    await assert.rejects(meetings.getOrCreate._handler(ctx("outsider"), proof), /Invalid or expired/);
    await assert.rejects(meetings.getOrCreate._handler(ctx("host"), {...proof, assertion: JSON.stringify({...claims,room:"c".repeat(16)})}), /Invalid meeting admission signature/);
    await assert.rejects(meetings.getOrCreate._handler(ctx("host"), sign({...claims, exp:Date.now()-1})), /Invalid or expired/);
    const guest = {...claims, member:"guest-"+"d".repeat(24), role:"participant", clerk:"guest", name:"Guest"};
    await assert.rejects(meetings.getOrCreate._handler(ctx("guest"), sign(guest)), /host has not opened/);
    const hostSession = await meetings.getOrCreate._handler(ctx("host"), proof);
    const guestSession = await meetings.getOrCreate._handler(ctx("guest"), sign(guest));
    assert.equal(guestSession.role,"viewer");
    assert.equal(guestSession.meetingId,hostSession.meetingId);
    await assert.rejects(meetings.getOrCreate._handler(ctx("guest"), sign({...guest,role:"host"})), /Room identity mismatch/);
    await assert.rejects(meetings.join._handler(ctx("outsider"), {meetingCode:"integrated:"+claims.room}), /verified meeting admission/);
    await assert.rejects(meetings.getById._handler(ctx("outsider"), {meetingId:hostSession.meetingId}), /membership expired/);
    const row = tables.meetingParticipants.find(r=>r.meetingId===hostSession.meetingId && r.oderId==="guest");
    const priorExpiry = row.bridgeExpiresAt;
    row.bridgeExpiresAt = Date.now()+10000;
    await meetings.expireBridgeMembership._handler(ctx("host"), {participantId:row._id, expectedExpiry:priorExpiry});
    assert.equal(row.isActive,true);
    row.bridgeExpiresAt = Date.now()-1;
    await meetings.expireBridgeMembership._handler(ctx("host"), {participantId:row._id, expectedExpiry:row.bridgeExpiresAt});
    assert.equal(row.isActive,false);
    await assert.rejects(meetings.getById._handler(ctx("guest"), {meetingId:hostSession.meetingId}), /membership expired/);
    await assert.rejects(requests.requestEditAccess._handler(ctx("guest"), {meetingId:hostSession.meetingId}), /membership expired/);

    // Reopening Collaboration in the same meeting room after an ended session starts a new active room cleanly
    const endedRoom = tables.meetings.find((m) => m._id === hostSession.meetingId);
    endedRoom.status = "ended";
    endedRoom.endedAt = Date.now();
    await assert.rejects(meetings.getOrCreate._handler(ctx("guest"), sign(guest)), /host has not opened/);
    const reopenedHost = await meetings.getOrCreate._handler(ctx("host"), sign({ ...claims, exp: Date.now() + 10000 }));
    assert.notEqual(reopenedHost.meetingId, hostSession.meetingId);
    const reopenedGuest = await meetings.getOrCreate._handler(ctx("guest"), sign({ ...guest, exp: Date.now() + 10000 }));
    assert.equal(reopenedGuest.meetingId, reopenedHost.meetingId);
    assert.equal(reopenedGuest.role, "viewer");
    await assert.rejects(meetings.getOrCreate._handler(ctx("guest"), sign({ ...guest, role: "host", exp: Date.now() + 10000 })), /Room identity mismatch/);
  } finally {
    if (old === undefined) delete process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
    else process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET = old;
  }
});

test("expired integrated participants cannot receive file or meeting edit grants", async () => {
  const { ctx, tables } = fixture();
  const room = tables.meetings[0];
  room.integratedRoom = true;
  const host = tables.meetingParticipants[0];
  host.bridgeMemberId = "host-member";
  host.bridgeExpiresAt = Date.now() + 30000;
  const guest = tables.meetingParticipants[1];
  guest.bridgeMemberId = "guest-member";
  guest.bridgeExpiresAt = Date.now() - 1000;
  // Deliberately keep isActive true to simulate scheduler delay.
  await assert.rejects(files.respondToRequest._handler(ctx("host"), {requestId:"request", approve:true}), /no longer in the meeting/);
  await assert.rejects(files.toggleUserAccess._handler(ctx("host"), {fileId:"file", targetUserId:"guest", targetUserName:"Forged", grantAccess:true}), /not an active participant/);
  await assert.rejects(requests.changeParticipantRole._handler(ctx("host"), {meetingId:"room", oderId:"guest", newRole:"editor"}), /not an active participant/);
  await assert.rejects(requests.approveRequest._handler(ctx("host"), {requestId:"roomrequest"}), /no longer an eligible participant/);
  assert.equal(guest.role, "viewer");
  assert.equal(tables.fileEditAccess.length, 0);
});

test("enforces 500 KB max file size, 8 files per room, stale revision checks, and clears empty rooms", async () => {
  const { ctx, tables } = fixture();
  tables.meetingFiles = [];
  tables.accessRequests = [];
  tables.fileAccessRequests = [];

  // Viewer cannot upload until host approves unique requestCode
  await assert.rejects(
    files.shareFile._handler(ctx("guest"), {
      meetingId: "room",
      fileName: "viewer.docx",
      fileType: "text/plain",
      fileSize: 100,
      fileUrl: "content-based",
      fileContent: "hello",
    }),
    /Room access denied/,
  );

  // Viewer requests edit access -> receives 6-char requestCode -> host approves
  const reqRes = await requests.requestEditAccess._handler(ctx("guest"), { meetingId: "room" });
  assert.match(reqRes.requestCode, /^[A-Z0-9]{6}$/);
  await requests.approveRequest._handler(ctx("host"), { requestId: reqRes.requestId });
  assert.equal(tables.meetingParticipants.find((p) => p.oderId === "guest").role, "editor");

  // Reject files > 500 KB
  await assert.rejects(
    files.shareFile._handler(ctx("host"), {
      meetingId: "room",
      fileName: "oversized.docx",
      fileType: "text/plain",
      fileSize: 500 * 1024 + 1,
      fileUrl: "content-based",
      fileContent: "x",
    }),
    /500 KB/,
  );

  // Allow up to 8 files per room and reject 9th
  let activeId = null;
  let activeRev = null;
  for (let i = 1; i <= 8; i++) {
    const res = await files.shareFile._handler(ctx("host"), {
      meetingId: "room",
      fileName: `doc-${i}.docx`,
      fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      fileSize: 1024,
      fileUrl: "content-based",
      fileContent: `<p>v1-${i}</p>`,
    });
    activeId = res.fileId;
    activeRev = res.revision;
  }
  await assert.rejects(
    files.shareFile._handler(ctx("host"), {
      meetingId: "room",
      fileName: "doc-9.docx",
      fileType: "text/plain",
      fileSize: 128,
      fileUrl: "content-based",
      fileContent: "ninth",
    }),
    /Maximum of 8 shared files/,
  );

  // Editor publishes with matching revision; stale revision is rejected cleanly
  const pub1 = await files.updateFileContent._handler(ctx("guest"), {
    fileId: activeId,
    fileContent: "<p>v2-by-guest</p>",
    expectedLastEditedAt: activeRev,
  });
  await assert.rejects(
    files.updateFileContent._handler(ctx("host"), {
      fileId: activeId,
      fileContent: "<p>stale-overwrite</p>",
      expectedLastEditedAt: activeRev,
    }),
    /Stale revision/,
  );
  await files.updateFileContent._handler(ctx("host"), {
    fileId: activeId,
    fileContent: "<p>v3-by-host</p>",
    expectedLastEditedAt: pub1.lastEditedAt,
  });

  // Revoke editor access -> guest drops to viewer and cannot publish anymore
  await requests.revokeEditAccess._handler(ctx("host"), { meetingId: "room", oderId: "guest" });
  assert.equal(tables.meetingParticipants.find((p) => p.oderId === "guest").role, "viewer");
  await assert.rejects(
    files.updateFileContent._handler(ctx("guest"), {
      fileId: activeId,
      fileContent: "<p>unauthorized</p>",
    }),
    /File edit access denied/,
  );

  // Leaving until room becomes empty clears room files, requests, whiteboard & chat
  tables.whiteboardData.push({ _id: "wb-1", meetingId: "room", canvasData: "data:", lastUpdatedBy: "host", lastUpdatedAt: Date.now() });
  tables.chatMessages.push({ _id: "chat-1", meetingId: "room", senderId: "host", senderName: "Host", message: "hi", sentAt: Date.now() });
  await meetings.leave._handler(ctx("guest"), { meetingId: "room" });
  assert.equal(tables.meetingFiles.length, 8);
  await meetings.leave._handler(ctx("host"), { meetingId: "room" });
  assert.equal(tables.meetingFiles.length, 0);
  assert.equal(tables.whiteboardData.length, 0);
  assert.equal(tables.chatMessages.length, 0);
  assert.equal(tables.accessRequests.length, 0);
});
