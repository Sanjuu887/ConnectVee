const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    filename,
  );

const files = require("../convex/meetingFiles.ts");
const meetings = require("../convex/meetings.ts");

function makeFixture() {
  const now = Date.now();
  const roomA = "a".repeat(16);
  const roomB = "b".repeat(16);
  const tables = {
    meetings: [
      { _id: "mA", hostId: "hostA", meetingCode: "integrated:" + roomA, integratedRoom: true, status: "active" },
      { _id: "mB", hostId: "hostB", meetingCode: "integrated:" + roomB, integratedRoom: true, status: "active" },
    ],
    meetingParticipants: [
      { _id: "pHostA", meetingId: "mA", oderId: "hostA", role: "host", isActive: true, bridgeMemberId: "host-a", bridgeExpiresAt: now + 60_000 },
      { _id: "pGuestA", meetingId: "mA", oderId: "guestA", role: "viewer", isActive: true, bridgeMemberId: "guest-a", bridgeExpiresAt: now + 60_000 },
      { _id: "pHostB", meetingId: "mB", oderId: "hostB", role: "host", isActive: true, bridgeMemberId: "host-b", bridgeExpiresAt: now + 60_000 },
    ],
    meetingFiles: [],
    fileEditAccess: [],
    fileAccessRequests: [],
    accessRequests: [],
    whiteboardData: [],
    pptSlides: [],
    pptImages: [],
    chatMessages: [],
    fileCursors: [],
  };
  function query(table) {
    let rows = tables[table].slice();
    const cursor = {
      withIndex(_idx, cb) {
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
    insert: async (table, value) => {
      const id = `${table}-${tables[table].length}`;
      tables[table].push({ _id: id, ...value });
      return id;
    },
    delete: async (id) => {
      for (const rows of Object.values(tables)) {
        const idx = rows.findIndex((r) => r._id === id);
        if (idx !== -1) { rows.splice(idx, 1); return; }
      }
    },
  };
  const storage = {
    generateUploadUrl: async () => "https://storage.example/upload",
    getUrl: async (sid) => `https://storage.example/${sid}`,
    delete: async () => {},
  };
  const ctx = (subject, collabRoom) => ({
    db,
    storage,
    auth: {
      getUserIdentity: async () => ({
        subject,
        name: subject,
        ...(collabRoom ? { scope: "collab_room", collab_room: collabRoom } : {}),
      }),
    },
  });
  return { tables, ctx, roomA, roomB };
}

test("uploaded documents appear for both participants and isolate strictly across rooms", async () => {
  const { ctx, roomA, roomB } = makeFixture();
  const pdfDataUrl = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 test").toString("base64");

  // Host A uploads PDF to Room A
  const uploaded = await files.shareFile._handler(ctx("hostA", roomA), {
    meetingId: "mA",
    fileName: "Agenda.pdf",
    fileType: "application/pdf",
    fileSize: 13,
    fileUrl: pdfDataUrl,
  });
  assert.ok(uploaded.fileId);

  // Guest A sees uploaded PDF in listRoomFiles and getActiveFile
  const listA = await files.listRoomFiles._handler(ctx("guestA", roomA), { meetingId: "mA" });
  assert.equal(listA.length, 1);
  assert.equal(listA[0].fileName, "Agenda.pdf");
  assert.equal(listA[0].fileUrl, pdfDataUrl);
  const activeA = await files.getActiveFile._handler(ctx("guestA", roomA), { meetingId: "mA" });
  assert.equal(activeA._id, uploaded.fileId);

  // Room B host CANNOT read or upload into Room A
  await assert.rejects(files.listRoomFiles._handler(ctx("hostB", roomB), { meetingId: "mA" }), /Room access denied/);
  await assert.rejects(files.getActiveFile._handler(ctx("hostB", roomB), { meetingId: "mA" }), /Room access denied/);
  await assert.rejects(
    files.shareFile._handler(ctx("hostB", roomB), {
      meetingId: "mA",
      fileName: "Injected.txt",
      fileType: "text/plain",
      fileSize: 5,
      fileUrl: "data:text/plain;base64,aGVsbG8=",
    }),
    /Room access denied/,
  );

  // Viewer cannot call storePptImage or storePptSlide
  await assert.rejects(
    files.storePptImage._handler(ctx("guestA", roomA), {
      meetingId: "mA",
      fileId: "temp-1",
      imageName: "slide1.png",
      storageId: "s-1",
    }),
    /Room access denied/,
  );
  await assert.rejects(
    files.storePptSlide._handler(ctx("guestA", roomA), {
      meetingId: "mA",
      fileId: "temp-1",
      slideIndex: 0,
      content: "<p>hack</p>",
    }),
    /Room access denied/,
  );
});

test("whiteboard syncs bidirectionally for editors, hydrates new joiners, rejects oversized payloads, and isolates rooms", async () => {
  const { tables, ctx, roomA, roomB } = makeFixture();

  // Host draws on Room A whiteboard
  await files.updateWhiteboard._handler(ctx("hostA", roomA), {
    meetingId: "mA",
    canvasData: "data:image/jpeg;base64,stroke1",
    stickyNotes: JSON.stringify([{ id: "n1", x: 10, y: 20, text: "Hello", color: "#fef08a" }]),
    textBoxes: JSON.stringify([]),
    updaterId: "hostA",
  });

  // Guest A (even as viewer) receives the persisted whiteboard state
  const wbForGuest = await files.getWhiteboard._handler(ctx("guestA", roomA), { meetingId: "mA" });
  assert.equal(wbForGuest.canvasData, "data:image/jpeg;base64,stroke1");
  assert.equal(wbForGuest.lastUpdatedBy, "hostA");
  assert.equal(JSON.parse(wbForGuest.stickyNotes)[0].text, "Hello");

  // Viewer cannot overwrite whiteboard
  await assert.rejects(
    files.updateWhiteboard._handler(ctx("guestA", roomA), {
      meetingId: "mA",
      canvasData: "data:image/jpeg;base64,unauthorized",
      updaterId: "guestA",
    }),
    /Room access denied/,
  );

  // Room B host cannot read or overwrite Room A whiteboard
  await assert.rejects(files.getWhiteboard._handler(ctx("hostB", roomB), { meetingId: "mA" }), /Room access denied/);
  await assert.rejects(
    files.updateWhiteboard._handler(ctx("hostB", roomB), {
      meetingId: "mA",
      canvasData: "data:image/jpeg;base64,crossroom",
      updaterId: "hostB",
    }),
    /Room access denied/,
  );

  // Promote Guest A to editor -> Guest A draws -> Host A receives Guest A's update
  tables.meetingParticipants.find((p) => p.oderId === "guestA").role = "editor";
  await files.updateWhiteboard._handler(ctx("guestA", roomA), {
    meetingId: "mA",
    canvasData: "data:image/jpeg;base64,stroke2",
    stickyNotes: JSON.stringify([{ id: "n1", x: 10, y: 20, text: "Updated", color: "#fef08a" }]),
    textBoxes: JSON.stringify([{ id: "t1", x: 50, y: 60, text: "Title" }]),
    updaterId: "guestA",
  });
  const wbForHost = await files.getWhiteboard._handler(ctx("hostA", roomA), { meetingId: "mA" });
  assert.equal(wbForHost.canvasData, "data:image/jpeg;base64,stroke2");
  assert.equal(wbForHost.lastUpdatedBy, "guestA");
  assert.equal(JSON.parse(wbForHost.textBoxes)[0].text, "Title");

  // Oversized snapshot (> 900 KB) rejected cleanly
  await assert.rejects(
    files.updateWhiteboard._handler(ctx("hostA", roomA), {
      meetingId: "mA",
      canvasData: "x".repeat(900 * 1024 + 10),
      updaterId: "hostA",
    }),
    /too large/,
  );
});

test("host and guest room-scoped bridge identities can query getParticipants/getUserRole and sync document edits", async () => {
  const { tables, ctx, roomA, roomB } = makeFixture();
  const anonCtx = { db: ctx("hostA", roomA).db, auth: { getUserIdentity: async () => null } };

  // Anonymous call to meetings:getParticipants must still reject
  await assert.rejects(meetings.getParticipants._handler(anonCtx, { meetingId: "mA" }), /Authentication required/);

  // Both host and guest succeed with valid room-scoped bridge identities
  const hostView = await meetings.getParticipants._handler(ctx("hostA", roomA), { meetingId: "mA" });
  const guestView = await meetings.getParticipants._handler(ctx("guestA", roomA), { meetingId: "mA" });
  assert.equal(hostView.length, 2);
  assert.equal(guestView.length, 2);
  assert.equal(await meetings.getUserRole._handler(ctx("hostA", roomA), { meetingId: "mA" }), "host");
  assert.equal(await meetings.getUserRole._handler(ctx("guestA", roomA), { meetingId: "mA" }), "viewer");

  // Cross-room host cannot read Room A participants
  await assert.rejects(meetings.getParticipants._handler(ctx("hostB", roomB), { meetingId: "mA" }), /Room access denied/);

  // Host uploads DOCX -> Guest sees it -> Promote guest to editor -> Guest edits -> Host reads updated content
  const doc = await files.shareFile._handler(ctx("hostA", roomA), {
    meetingId: "mA",
    fileName: "Spec.docx",
    fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    fileSize: 120,
    fileUrl: "content-based",
    fileContent: "<p>v1</p>",
  });
  tables.meetingParticipants.find((p) => p.oderId === "guestA").role = "editor";
  const pub = await files.updateFileContent._handler(ctx("guestA", roomA), {
    fileId: doc.fileId,
    fileContent: "<p>v2-from-guest</p>",
    expectedLastEditedAt: doc.revision,
  });
  const activeForHost = await files.getActiveFile._handler(ctx("hostA", roomA), { meetingId: "mA" });
  assert.equal(activeForHost.fileContent, "<p>v2-from-guest</p>");
  assert.equal(activeForHost.lastEditedAt, pub.lastEditedAt);
});
