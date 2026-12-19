const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

function findText(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(findText).join(" ");
  if (node.props?.children !== undefined) return findText(node.props.children);
  return "";
}

test("BridgeConvexProvider shares one live ConvexReactClient, keeps heartbeats stable, re-auths on authEpoch bump, and preserves workspace across disconnects", async () => {
  const filePath = path.resolve(
    __dirname,
    "../src/app/meetings/collaborate/bridge-convex-provider.tsx",
  );
  const src = fs.readFileSync(filePath, "utf8");
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(codeOnly, /\.close\s*\(/, "BridgeConvexProvider must not close ConvexReactClient");

  let createdCount = 0;
  let closedCount = 0;
  const createdClients = [];
  let wsConnected = true;

  let hookIdx = 0;
  let hookSlots = [];
  let effectCleanups = [];
  const fakeReact = {
    createElement: (type, props, children) => ({ type, props, children }),
    useRef: (init) => {
      const i = hookIdx++;
      if (!hookSlots[i]) hookSlots[i] = { current: init };
      return hookSlots[i];
    },
    useState: (init) => {
      const i = hookIdx++;
      if (!hookSlots[i]) {
        hookSlots[i] = { value: typeof init === "function" ? init() : init };
      }
      const slot = hookSlots[i];
      const setState = (next) => {
        slot.value = typeof next === "function" ? next(slot.value) : next;
      };
      return [slot.value, setState];
    },
    useCallback: (fn, deps) => {
      const i = hookIdx++;
      const prev = hookSlots[i];
      if (!prev || deps.some((d, j) => !Object.is(d, prev.deps[j]))) {
        hookSlots[i] = { fn, deps };
      }
      return hookSlots[i].fn;
    },
    useEffect: (fn, deps) => {
      const i = hookIdx++;
      const prev = hookSlots[i];
      if (!prev || deps.some((d, j) => !Object.is(d, prev.deps[j]))) {
        if (prev?.cleanup) prev.cleanup();
        const cleanup = fn();
        hookSlots[i] = { deps, cleanup };
        if (typeof cleanup === "function") effectCleanups.push(cleanup);
      }
    },
  };

  class FakeConvexReactClient {
    constructor(url) {
      createdCount += 1;
      this.url = url;
      this.closed = false;
      createdClients.push(this);
    }
    connectionState() {
      return { isWebSocketConnected: wsConnected, hasInflightRequests: false };
    }
    close() {
      closedCount += 1;
      this.closed = true;
    }
  }

  const mockConvexAuth = { isLoading: true, isAuthenticated: false };
  const fakeConvexReact = {
    ConvexReactClient: FakeConvexReactClient,
    useConvexAuth: () => mockConvexAuth,
    ConvexProviderWithAuth: function FakeConvexProviderWithAuth(props) {
      return props.children;
    },
  };

  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });

  const savedUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://example.convex.cloud";

  const mod = new Module(filePath);
  mod.filename = filePath;
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "react") return fakeReact;
    if (request === "react/jsx-runtime") {
      return {
        Fragment: Symbol.for("react.fragment"),
        jsx: (type, props) => ({ type, props }),
        jsxs: (type, props) => ({ type, props }),
      };
    }
    if (request === "convex/react") return fakeConvexReact;
    return origLoad.call(this, request, parent, isMain);
  };
  try {
    mod._compile(outputText, filePath);
  } finally {
    Module._load = origLoad;
  }

  try {
    const render = (token, refreshToken, authEpoch = 0) => {
      hookIdx = 0;
      const el = mod.exports.BridgeConvexProvider({
        token,
        refreshToken,
        authEpoch,
        children: "WORKSPACE",
      });
      return el.props;
    };

    // 1. Initial mount
    const refresh1 = async () => "jwt-refreshed-1";
    const p1 = render("jwt-1", refresh1, 0);
    assert.equal(createdCount, 1);
    assert.equal(closedCount, 0);
    const auth1 = p1.useAuth();
    assert.equal(auth1.isAuthenticated, true);
    assert.equal(await auth1.fetchAccessToken({ forceRefreshToken: false }), "jwt-1");

    // 2. Normal 10s heartbeat token rotation (authEpoch unchanged) keeps fetchAccessToken identity stable
    const refresh2 = async () => "jwt-refreshed-2";
    const p2 = render("jwt-2", refresh2, 0);
    assert.equal(p2.client, p1.client);
    const auth2 = p2.useAuth();
    assert.equal(auth2.fetchAccessToken, auth1.fetchAccessToken);
    assert.equal(await auth2.fetchAccessToken({ forceRefreshToken: false }), "jwt-2");
    assert.equal(await auth2.fetchAccessToken({ forceRefreshToken: true }), "jwt-refreshed-2");

    // 3. Recovery authEpoch bump changes fetchAccessToken identity so ConvexProviderWithAuth re-calls setAuth()
    const pRecovered = render("jwt-recovered", refresh2, 1);
    assert.equal(pRecovered.client, p1.client);
    assert.notEqual(pRecovered.useAuth().fetchAccessToken, auth2.fetchAccessToken);
    assert.equal(
      await pRecovered.useAuth().fetchAccessToken({ forceRefreshToken: false }),
      "jwt-recovered",
    );

    // 4. Refresh failure returns null safely without throwing or closing client
    const pFailRefresh = render("jwt-recovered", async () => { throw new Error("network down"); }, 1);
    assert.equal(await pFailRefresh.useAuth().fetchAccessToken({ forceRefreshToken: true }), null);
    assert.equal(closedCount, 0);

    // 5. Simulated unmount + StrictMode remount must NOT close or replace singleton client
    for (const cleanup of effectCleanups) cleanup();
    effectCleanups = [];
    hookSlots = [];
    assert.equal(closedCount, 0);
    assert.equal(createdClients[0].closed, false);

    const p3 = render("jwt-3", refresh2, 1);
    assert.equal(createdCount, 1);
    assert.equal(p3.client, p1.client);
    assert.equal(await p3.useAuth().fetchAccessToken({ forceRefreshToken: false }), "jwt-3");

    // 6. BridgeAuthGate lifecycle:
    //    (a) Blocks children BEFORE initial confirmed auth
    const gateEl = p3.children;
    hookSlots = [];
    const renderGate = (extraProps = {}) => {
      hookIdx = 0;
      return gateEl.type({
        client: p3.client,
        onAuthRejected: extraProps.onAuthRejected,
        recoveryError: extraProps.recoveryError,
        onRetry: extraProps.onRetry,
        children: "WORKSPACE",
      });
    };

    mockConvexAuth.isLoading = true;
    mockConvexAuth.isAuthenticated = false;
    let rejectedCount = 0;
    const onAuthRejected = () => { rejectedCount += 1; };
    const initialLoading = renderGate({ onAuthRejected });
    assert.equal(findText(initialLoading).includes("WORKSPACE"), false);
    assert.match(findText(initialLoading), /Authenticating shared workspace/);
    assert.equal(rejectedCount, 0);

    //    (b) Initial auth succeeds -> mounts WORKSPACE
    mockConvexAuth.isLoading = false;
    mockConvexAuth.isAuthenticated = true;
    wsConnected = true;
    const readyView = renderGate({ onAuthRejected });
    assert.equal(findText(readyView).includes("WORKSPACE"), true);
    assert.equal(findText(readyView).includes("Reconnecting"), false);

    //    (c) Subsequent auth drop / disconnect -> KEEPS WORKSPACE mounted with non-blocking banner
    mockConvexAuth.isLoading = false;
    mockConvexAuth.isAuthenticated = false;
    const reconnectingView = renderGate({ onAuthRejected });
    assert.equal(findText(reconnectingView).includes("WORKSPACE"), true);
    assert.match(findText(reconnectingView), /Reconnecting shared workspace/);
    assert.equal(rejectedCount, 1);

    //    (d) Re-render while still disconnected does NOT spam onAuthRejected
    renderGate({ onAuthRejected });
    assert.equal(rejectedCount, 1);

    //    (e) Recovery succeeds -> banner disappears and rejectedRef resets
    mockConvexAuth.isAuthenticated = true;
    wsConnected = true;
    const restoredView = renderGate({ onAuthRejected });
    assert.equal(findText(restoredView).includes("WORKSPACE"), true);
    assert.equal(findText(restoredView).includes("Reconnecting"), false);

    //    (f) A later disconnect triggers recovery again (rejectedRef was reset)
    mockConvexAuth.isAuthenticated = false;
    renderGate({ onAuthRejected });
    assert.equal(rejectedCount, 2);

    //    (g) Fatal recovery error shows clear disconnected screen + Retry button
    const errorView = renderGate({
      onAuthRejected,
      recoveryError: "Collaboration access revoked by the host",
      onRetry: () => {},
    });
    assert.match(findText(errorView), /Shared Workspace Disconnected/);
    assert.match(findText(errorView), /Collaboration access revoked by the host/);
    assert.match(findText(errorView), /Retry Connection/);

    for (const cleanup of effectCleanups) cleanup();
    assert.equal(closedCount, 0);
  } finally {
    if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_CONVEX_URL;
    else process.env.NEXT_PUBLIC_CONVEX_URL = savedUrl;
  }
});
