// When the app refreshes every feed by itself on open and resume (BG-03).

export const AUTO_REFRESH_AFTER_MS = 15 * 60 * 1000;

// Due when no refresh has completed yet, the last one is more than 15 minutes old, or it lies in
// the future because the clock moved back.
export function shouldAutoRefresh(lastSuccessAt: number | null, now: number): boolean {
  return (
    lastSuccessAt === null || lastSuccessAt > now || now - lastSuccessAt > AUTO_REFRESH_AFTER_MS
  );
}
