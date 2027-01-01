// A same-origin invalidation signal only. The BFF remains authoritative.
export function savedSessionChannel() {
  try { return new BroadcastChannel('pachi-saved-session'); }
  catch { return null; } // Unavailable in some browser contexts.
}

export function invalidateSavedSession() {
  const channel = savedSessionChannel();
  channel?.postMessage('invalidate');
  channel?.close();
}
