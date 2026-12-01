import { LRUCache } from "lru-cache";

const WINDOW_MS = 60_000;
const rateLimitCache = new LRUCache<string, { count: number; resetAt: number }>({
  max: 500,
  ttl: WINDOW_MS,
});

/** Fixed window from the first request. Polling must not keep extending the TTL. */
export function checkRateLimit(ip: string, max = 5): boolean {
  const now = Date.now();
  let bucket = rateLimitCache.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    rateLimitCache.set(ip, bucket);
  }
  if (bucket.count >= max) return false;
  bucket.count++;
  return true;
}

// Higher limit for internal sync endpoints; the same fixed-window semantics.
export function checkSyncRateLimit(ip: string, max = 300): boolean {
  return checkRateLimit(ip, max);
}
