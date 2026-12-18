const EPOCH_MS = typeof performance !== "undefined" ? performance.now() : Date.now();

export function getInfinityElapsedSec() {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return Math.max(0, (now - EPOCH_MS) / 1000);
}
