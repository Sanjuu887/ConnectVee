import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_GRID_TILES_PER_PAGE,
  deduplicateParticipants,
  getEqualGridLayout,
  paginateParticipants,
  resolveGridMode,
} from "./videoGridLayout.js";

test("deduplicateParticipants removes duplicate IDs and invalid entries while preserving order", () => {
  const result = deduplicateParticipants([
    { id: "a", name: "Alice" },
    { id: "b", name: "Bob" },
    { id: "a", name: "Alice duplicate" },
    null,
    { name: "Missing id" },
    { id: "c", name: "Carol" },
  ]);
  assert.deepEqual(
    result.map((p) => p.id),
    ["a", "b", "c"],
  );
});

test("resolveGridMode adapts across solo, equal grid, speaker focus, pinned, and screen share", () => {
  assert.equal(resolveGridMode({ participantCount: 1 }), "solo");
  assert.equal(resolveGridMode({ participantCount: 2 }), "equal");
  assert.equal(resolveGridMode({ participantCount: 6 }), "equal");
  assert.equal(resolveGridMode({ participantCount: 9 }), "equal");
  assert.equal(resolveGridMode({ participantCount: 4, preferredLayout: "speaker" }), "stage-strip");
  assert.equal(resolveGridMode({ participantCount: 4, hasPinned: true }), "stage-strip");
  assert.equal(resolveGridMode({ participantCount: 4, hasScreenShare: true }), "stage-strip");
  // When screen share stops and nothing is pinned, auto layout restores equal grid
  assert.equal(resolveGridMode({ participantCount: 4, preferredLayout: "auto", hasScreenShare: false }), "equal");
});

test("getEqualGridLayout returns balanced responsive classes for 2, 3, 4, 5-6, and 7-9 tiles", () => {
  assert.match(getEqualGridLayout(2).colsClass, /md:grid-cols-2/);
  assert.match(getEqualGridLayout(3).colsClass, /lg:grid-cols-3/);
  assert.match(getEqualGridLayout(4).colsClass, /sm:grid-cols-2/);
  assert.match(getEqualGridLayout(6).colsClass, /lg:grid-cols-3/);
  assert.match(getEqualGridLayout(9).colsClass, /lg:grid-cols-3/);
  assert.match(getEqualGridLayout(9).maxTileHeightClass, /230px/);
});

test("paginateParticipants handles 10+ participant meetings cleanly", () => {
  const members = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `User ${i}` }));
  const p0 = paginateParticipants(members, 0);
  assert.equal(p0.items.length, MAX_GRID_TILES_PER_PAGE);
  assert.equal(p0.totalPages, 2);
  assert.equal(p0.hasPagination, true);

  const p1 = paginateParticipants(members, 1);
  assert.equal(p1.items.length, 3);
  assert.equal(p1.page, 1);

  // Out-of-bounds page clamps safely
  const clamped = paginateParticipants(members, 99);
  assert.equal(clamped.page, 1);
});
