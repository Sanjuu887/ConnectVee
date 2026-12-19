const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

test("BridgeConvexProvider shares one live ConvexReactClient, never calls close(), and stays stable across token rotation and remounts", async () => {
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
  let lastProviderProps = null;

  // Minimal deterministic React hook runtime for testing hook identity & lifecycle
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
      lastProviderProps = props;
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
    const render = (token, refreshToken) => {
      hookIdx = 0;
      const el = mod.exports.BridgeConvexProvider({ token, refreshToken, children: "ok" });
      return el.props;
    };

    // 1. Initial mount
    const refresh1 = async () => "jwt-refreshed-1";
    const p1 = render("jwt-1", refresh1);
    assert.equal(createdCount, 1);
    assert.equal(closedCount, 0);
    const auth1 = p1.useAuth();
    assert.equal(auth1.isAuthenticated, true);
    assert.equal(await auth1.fetchAccessToken({ forceRefreshToken: false }), "jwt-1");

    // 2. Token rotation with a new refreshToken callback keeps fetchAccessToken & useAuth stable
    const refresh2 = async () => "jwt-refreshed-2";
    const p2 = render("jwt-2", refresh2);
    assert.equal(p2.client, p1.client);
    const auth2 = p2.useAuth();
    assert.equal(auth2.fetchAccessToken, auth1.fetchAccessToken);
    assert.equal(auth2.isAuthenticated, true);
    assert.equal(await auth2.fetchAccessToken({ forceRefreshToken: false }), "jwt-2");
    assert.equal(await auth2.fetchAccessToken({ forceRefreshToken: true }), "jwt-refreshed-2");

    // 3. Simulated unmount + StrictMode remount must NOT close or replace client
    for (const cleanup of effectCleanups) cleanup();
    effectCleanups = [];
    hookSlots = [];
    assert.equal(closedCount, 0);
    assert.equal(createdClients[0].closed, false);

    const p3 = render("jwt-3", refresh2);
    assert.equal(createdCount, 1);
    assert.equal(p3.client, p1.client);
    assert.equal(p3.client.closed, false);
    assert.equal(await p3.useAuth().fetchAccessToken({ forceRefreshToken: false }), "jwt-3");

    // 4. Auth transition to empty token clears isAuthenticated without closing client
    const p4 = render("", refresh2);
    assert.equal(p4.useAuth().isAuthenticated, false);
    assert.equal(await p4.useAuth().fetchAccessToken({ forceRefreshToken: false }), null);
    assert.equal(closedCount, 0);

    // 5. Re-authenticating reuses the same live client
    const p5 = render("jwt-4", refresh2);
    assert.equal(p5.client, p1.client);
    assert.equal(p5.useAuth().isAuthenticated, true);
    assert.equal(await p5.useAuth().fetchAccessToken({ forceRefreshToken: false }), "jwt-4");

    // 6. BridgeAuthGate blocks children until Convex confirms isAuthenticated === true
    const gateEl = p5.children;
    mockConvexAuth.isLoading = true;
    mockConvexAuth.isAuthenticated = false;
    hookSlots = [];
    hookIdx = 0;
    let rejectedCount = 0;
    const loadingView = gateEl.type({ onAuthRejected: () => { rejectedCount += 1; }, children: "WORKSPACE" });
    assert.notEqual(loadingView.props.children, "WORKSPACE");
    assert.equal(rejectedCount, 0);

    mockConvexAuth.isLoading = false;
    mockConvexAuth.isAuthenticated = false;
    hookSlots = [];
    hookIdx = 0;
    gateEl.type({ onAuthRejected: () => { rejectedCount += 1; }, children: "WORKSPACE" });
    assert.equal(rejectedCount, 1);

    mockConvexAuth.isLoading = false;
    mockConvexAuth.isAuthenticated = true;
    hookSlots = [];
    hookIdx = 0;
    const readyView = gateEl.type({ onAuthRejected: () => { rejectedCount += 1; }, children: "WORKSPACE" });
    assert.equal(readyView.props.children, "WORKSPACE");
  } finally {
    if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_CONVEX_URL;
    else process.env.NEXT_PUBLIC_CONVEX_URL = savedUrl;
  }
});
