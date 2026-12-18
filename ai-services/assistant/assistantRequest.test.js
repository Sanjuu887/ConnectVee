import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";
import { assistantFailure, assistantRequest } from "./assistantRequest.js";

test("closing the response aborts the provider signal", () => {
  const response = new EventEmitter();
  const lifecycle = assistantRequest(response);
  assert.equal(lifecycle.signal.aborted, false);
  response.emit("close");
  assert.equal(lifecycle.signal.aborted, true);
  lifecycle.cleanup();
  assert.equal(response.listenerCount("close"), 0);
});

test("deadline aborts the provider signal and generates a safe timeout error", async () => {
  const lifecycle = assistantRequest(new EventEmitter(), 5);
  await sleep(20);
  assert(lifecycle.signal.aborted);
  assert.match(assistantFailure(new Error("private response body"), lifecycle.deadline), /timed out/);
  lifecycle.cleanup();
});

test("provider errors are classified without forwarding provider details", () => {
  const { signal } = new AbortController();
  assert.match(assistantFailure({ status: 429 }, signal), /rate limited/);
  assert.match(assistantFailure({ status: 401 }, signal), /rejected/);
  assert.doesNotMatch(assistantFailure(new Error("private response body"), signal), /private/);
});
