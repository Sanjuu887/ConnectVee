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

const {
  AdmissionRequestError,
  MAX_CONSECUTIVE_HEARTBEAT_FAILURES,
  getRetryBackoffMs,
  getRecoveryBackoffMs,
  isFatalAdmissionStatus,
  isSameJoinedSession,
  parseJwtExpMs,
  runWithTransientRetry,
  shouldKeepSessionAliveOnHeartbeatError,
} = require("../src/app/meetings/collaborate/bridge-recovery.ts");

function makeJwtWithExp(expSeconds) {
  const hdr = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const pay = Buffer.from(JSON.stringify({ exp: expSeconds, sub: "cv:test" })).toString("base64url");
  return `${hdr}.${pay}.sig`;
}

test("parseJwtExpMs extracts JWT expiration safely without throwing on malformed values", () => {
  const exp = Math.floor(Date.now() / 1000) + 120;
  assert.equal(parseJwtExpMs(makeJwtWithExp(exp)), exp * 1000);
  assert.equal(parseJwtExpMs(""), null);
  assert.equal(parseJwtExpMs("not-a-jwt"), null);
  assert.equal(parseJwtExpMs("a.!!!.c"), null);
});

test("transient network and 5xx errors retry with bounded backoff and recover", async () => {
  const delays = [];
  let calls = 0;
  const result = await runWithTransientRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        throw new AdmissionRequestError("Upstream timeout", 503);
      }
      return { bridgeToken: makeJwtWithExp(Math.floor(Date.now() / 1000) + 120) };
    },
    {
      delay: async (ms) => {
        delays.push(ms);
      },
    },
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [500, 1500]);
  assert.equal(typeof result.bridgeToken, "string");
});

test("fatal 401/403/404/410 admission failures abort immediately without retry loop", async () => {
  for (const status of [400, 401, 403, 404, 410]) {
    assert.equal(isFatalAdmissionStatus(status), true);
    let calls = 0;
    await assert.rejects(
      runWithTransientRetry(
        async () => {
          calls += 1;
          throw new AdmissionRequestError("Revoked or expired", status);
        },
        { delay: async () => {} },
      ),
      (err) => err instanceof AdmissionRequestError && err.status === status && err.fatal === true,
    );
    assert.equal(calls, 1, `status ${status} must not retry`);
  }
  assert.equal(isFatalAdmissionStatus(429), false);
  assert.equal(isFatalAdmissionStatus(500), false);
  assert.equal(isFatalAdmissionStatus(503), false);
});

test("heartbeat keeps active host and guest sessions alive across brief network blips but stops on fatal or prolonged outage", () => {
  // Initial admission failure must always surface immediately
  assert.equal(
    shouldKeepSessionAliveOnHeartbeatError({
      hasActiveSession: false,
      fatal: false,
      consecutiveFailures: 1,
    }),
    false,
  );
  // Active session survives transient outages up to threshold
  for (let i = 1; i < MAX_CONSECUTIVE_HEARTBEAT_FAILURES; i++) {
    assert.equal(
      shouldKeepSessionAliveOnHeartbeatError({
        hasActiveSession: true,
        fatal: false,
        consecutiveFailures: i,
      }),
      true,
    );
  }
  // Prolonged outage eventually escalates to explicit error
  assert.equal(
    shouldKeepSessionAliveOnHeartbeatError({
      hasActiveSession: true,
      fatal: false,
      consecutiveFailures: MAX_CONSECUTIVE_HEARTBEAT_FAILURES,
    }),
    false,
  );
  // Fatal revocation immediately disconnects
  assert.equal(
    shouldKeepSessionAliveOnHeartbeatError({
      hasActiveSession: true,
      fatal: true,
      consecutiveFailures: 1,
    }),
    false,
  );
});

test("isSameJoinedSession prevents redundant session state updates across long-running 10s heartbeats", () => {
  const host = {
    meetingId: "m-1",
    oderId: "cv:room:host-1",
    userName: "Host",
    meetingCode: "0123456789abcdef",
  };
  assert.equal(isSameJoinedSession(null, host), false);
  assert.equal(isSameJoinedSession(host, { ...host }), true);
  assert.equal(isSameJoinedSession(host, { ...host, userName: "Host Updated" }), false);
  assert.equal(getRetryBackoffMs(99), 3000);
  assert.equal(getRecoveryBackoffMs(0), 1000);
  assert.equal(getRecoveryBackoffMs(99), 5000);
});
