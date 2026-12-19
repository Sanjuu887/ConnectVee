// Pure recovery helpers for embedded Collaboration ticket sessions.
// Contains no secrets, storage access, or React state so behavior can be tested directly.

export const HEARTBEAT_INTERVAL_MS = 10_000;
export const MAX_TRANSIENT_REFRESH_RETRIES = 3;
export const MAX_CONSECUTIVE_HEARTBEAT_FAILURES = 6;
export const MAX_AUTH_RECOVERY_ATTEMPTS = 3;

export class AdmissionRequestError extends Error {
  readonly status: number;
  readonly fatal: boolean;

  constructor(message: string, status: number, fatal: boolean = isFatalAdmissionStatus(status)) {
    super(message);
    this.name = "AdmissionRequestError";
    this.status = status;
    this.fatal = fatal;
  }
}

export function isFatalAdmissionStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 410;
}

export function getRetryBackoffMs(attempt: number): number {
  const schedule = [500, 1500, 3000];
  const idx = Math.max(0, Math.min(schedule.length - 1, Math.floor(attempt)));
  return schedule[idx];
}

export function getRecoveryBackoffMs(attempt: number): number {
  const schedule = [1000, 2500, 5000];
  const idx = Math.max(0, Math.min(schedule.length - 1, Math.floor(attempt)));
  return schedule[idx];
}

export function parseJwtExpMs(token: string): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const jsonStr =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(jsonStr);
    return typeof payload?.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function shouldKeepSessionAliveOnHeartbeatError(input: {
  hasActiveSession: boolean;
  fatal: boolean;
  consecutiveFailures: number;
  maxTransientFailures?: number;
}): boolean {
  if (!input.hasActiveSession) return false;
  if (input.fatal) return false;
  const max = input.maxTransientFailures ?? MAX_CONSECUTIVE_HEARTBEAT_FAILURES;
  return input.consecutiveFailures < max;
}

export interface JoinedSessionSummary {
  meetingId: string;
  oderId: string;
  userName: string;
  meetingCode: string;
}

export function isSameJoinedSession(
  prev: JoinedSessionSummary | null,
  next: JoinedSessionSummary,
): boolean {
  if (!prev) return false;
  return (
    prev.meetingId === next.meetingId &&
    prev.oderId === next.oderId &&
    prev.userName === next.userName &&
    prev.meetingCode === next.meetingCode
  );
}

export async function runWithTransientRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries?: number;
    isFatal?: (err: unknown) => boolean;
    delay?: (ms: number) => Promise<void>;
    onRetry?: (attempt: number, delayMs: number, err: unknown) => void;
    shouldAbort?: () => boolean;
  } = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? MAX_TRANSIENT_REFRESH_RETRIES;
  const isFatal =
    options.isFatal ?? ((err: unknown) => err instanceof AdmissionRequestError && err.fatal);
  const delay = options.delay ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.shouldAbort?.()) {
      throw lastError ?? new Error("Operation cancelled");
    }
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (isFatal(err) || attempt === maxRetries || options.shouldAbort?.()) {
        throw err;
      }
      const waitMs = getRetryBackoffMs(attempt);
      options.onRetry?.(attempt + 1, waitMs, err);
      await delay(waitMs);
    }
  }
  throw lastError;
}
