/** Read retries only. Player commands must never be automatically replayed. */
export const GALAXY_READ_TIMEOUT = 20000;
export function galaxyReadRetryDelay(
  failures: number,
  retryAfter: string | null,
  now = Date.now(),
) {
  const backoff = Math.min(120000, 15000 * 2 ** Math.min(3, Math.max(0, failures - 1)));
  const seconds = retryAfter === null || retryAfter.trim() === '' ? NaN : Number(retryAfter);
  const hinted = Number.isFinite(seconds)
    ? seconds * 1000
    : retryAfter
      ? Date.parse(retryAfter) - now
      : 0;
  return Math.max(backoff, Math.min(120000, Number.isFinite(hinted) ? Math.max(0, hinted) : 0));
}
/** Deliberately excludes exception messages/details, profiles, tokens and owner IDs. */
export function galaxyReadDiagnostic(stage: string, error: unknown) {
  const candidate = error && typeof error === 'object' && 'code' in error ? error.code : null;
  const code =
    typeof candidate === 'string' && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(candidate)
      ? candidate
      : 'UNKNOWN';
  return { operation: 'galaxy-read', stage, code };
}

/** Also bounds session-token lookup, which does not itself consume the fetch signal. */
export function abortableGalaxyRead<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException('Galaxy read aborted', 'AbortError'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}
