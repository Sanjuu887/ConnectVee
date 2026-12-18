export function assistantRequest(res, timeout = 35000) {
  const disconnected = new AbortController();
  const close = () => disconnected.abort();
  res.once("close", close);
  const deadline = AbortSignal.timeout(timeout);
  return {
    signal: AbortSignal.any([deadline, disconnected.signal]),
    disconnected: disconnected.signal,
    deadline,
    cleanup: () => res.off("close", close),
  };
}

export function assistantFailure(error, deadline) {
  if (deadline.aborted || error?.name === "APIConnectionTimeoutError") return "The AI provider timed out. Try again.";
  if (error?.status === 429) return "The AI provider is rate limited. Try again shortly.";
  if (error?.status === 401 || error?.status === 403) return "The AI provider rejected the configured credentials.";
  return "The AI provider could not complete the request. Try again.";
}

