const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    filename,
  );

const {
  resolveIsPopupAuth,
  chooseAdmissionStrategy,
  shouldReloadOnPopupAuthSync,
  isEmbeddedTicketSession,
  shouldBypassClerkInClient,
} = require("../src/app/meetings/collaborate/auth-flow.ts");

test("iframe never enters popup auth mode even with stale pending popup marker", () => {
  assert.equal(
    resolveIsPopupAuth({
      isInIframe: true,
      isPopupAuthParam: true,
      hasExplicitRoomId: true,
      handoffIsPopup: true,
      pendingPopupMatchesRoom: true,
    }),
    false,
  );
});

test("standalone popup window enters popup auth mode", () => {
  assert.equal(
    resolveIsPopupAuth({
      isInIframe: false,
      isPopupAuthParam: true,
      hasExplicitRoomId: true,
      handoffIsPopup: false,
      pendingPopupMatchesRoom: false,
    }),
    true,
  );
  assert.equal(
    resolveIsPopupAuth({
      isInIframe: false,
      isPopupAuthParam: false,
      hasExplicitRoomId: true,
      handoffIsPopup: false,
      pendingPopupMatchesRoom: true,
    }),
    true,
  );
  assert.equal(
    resolveIsPopupAuth({
      isInIframe: false,
      isPopupAuthParam: false,
      hasExplicitRoomId: false,
      handoffIsPopup: true,
      pendingPopupMatchesRoom: false,
    }),
    true,
  );
});

test("embedded iframe uses room ticket immediately without waiting for Clerk cookies", () => {
  assert.equal(
    chooseAdmissionStrategy({
      isPopupAuth: false,
      isClerkAuthenticated: false,
      isClerkLoading: true,
      isInIframe: true,
      roomId: "0123456789abcdef",
      ticket: "signed-room-ticket",
    }),
    "ticket",
  );
});

test("standalone Clerk auth continues to win when authenticated and reports missing room/ticket", () => {
  assert.equal(
    chooseAdmissionStrategy({
      isPopupAuth: false,
      isClerkAuthenticated: true,
      isClerkLoading: false,
      isInIframe: false,
      roomId: "0123456789abcdef",
      ticket: "signed-room-ticket",
    }),
    "clerk",
  );
  assert.equal(
    chooseAdmissionStrategy({
      isPopupAuth: false,
      isClerkAuthenticated: true,
      isClerkLoading: false,
      isInIframe: false,
      roomId: "",
      ticket: "signed-room-ticket",
    }),
    "missing-room",
  );
  assert.equal(
    chooseAdmissionStrategy({
      isPopupAuth: false,
      isClerkAuthenticated: true,
      isClerkLoading: false,
      isInIframe: false,
      roomId: "0123456789abcdef",
      ticket: "",
    }),
    "missing-ticket",
  );
});

test("unauthenticated standalone access without a ticket stays on Clerk sign-in", () => {
  assert.equal(
    chooseAdmissionStrategy({
      isPopupAuth: false,
      isClerkAuthenticated: false,
      isClerkLoading: false,
      isInIframe: false,
      roomId: "0123456789abcdef",
      ticket: "",
    }),
    "skip",
  );
});

test("popup auth sync never reloads an iframe that already has active ticket or Clerk auth", () => {
  assert.equal(shouldReloadOnPopupAuthSync({ isInIframe: true, hasActiveAuth: true }), false);
  assert.equal(shouldReloadOnPopupAuthSync({ isInIframe: false, hasActiveAuth: false }), false);
  assert.equal(shouldReloadOnPopupAuthSync({ isInIframe: true, hasActiveAuth: false }), true);
});

test("isEmbeddedTicketSession bypasses ClerkProvider only inside iframe with valid room ticket", () => {
  const room = "0123456789abcdef";
  // Iframe with hash ticket -> bypass Clerk SDK (prevents accounts.dev redirect loop)
  assert.equal(
    isEmbeddedTicketSession({
      pathname: "/meetings/collaborate",
      isInIframe: true,
      search: `?roomId=${room}&theme=dark`,
      hash: "#ticket=signed-ticket",
    }),
    true,
  );
  // Iframe after hash was stripped, ticket preserved in sessionStorage -> still bypass Clerk
  assert.equal(
    isEmbeddedTicketSession({
      pathname: "/meetings/collaborate",
      isInIframe: true,
      search: `?roomId=${room}&theme=dark`,
      hash: "",
      storedTicket: "signed-ticket",
    }),
    true,
  );
  // Standalone tab with ticket -> keep ClerkProvider
  assert.equal(
    isEmbeddedTicketSession({
      pathname: "/meetings/collaborate",
      isInIframe: false,
      search: `?roomId=${room}&theme=dark`,
      hash: "#ticket=signed-ticket",
    }),
    false,
  );
  // Iframe without ticket -> keep ClerkProvider
  assert.equal(
    isEmbeddedTicketSession({
      pathname: "/meetings/collaborate",
      isInIframe: true,
      search: `?roomId=${room}&theme=dark`,
      hash: "",
    }),
    false,
  );
  // Other routes -> keep ClerkProvider
  assert.equal(
    isEmbeddedTicketSession({
      pathname: "/documents/123",
      isInIframe: true,
      search: `?roomId=${room}`,
      hash: "#ticket=signed-ticket",
    }),
    false,
  );
});

test("shouldBypassClerkInClient never falls back to Clerk inside an embedded /meetings/collaborate iframe", () => {
  assert.equal(
    shouldBypassClerkInClient({ pathname: "/meetings/collaborate", isInIframe: true }),
    true,
  );
  assert.equal(
    shouldBypassClerkInClient({ pathname: "/meetings/collaborate/sub", isInIframe: true }),
    true,
  );
  // Standalone tab continues using Clerk authentication
  assert.equal(
    shouldBypassClerkInClient({ pathname: "/meetings/collaborate", isInIframe: false }),
    false,
  );
  // Non-collaboration routes continue using Clerk authentication
  assert.equal(
    shouldBypassClerkInClient({ pathname: "/documents/123", isInIframe: true }),
    false,
  );
});
