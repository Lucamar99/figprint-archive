// Basic in-memory rate limiter. NOTE: on serverless each instance has its own
// memory, so this is a speed bump, not a hard guarantee. Real limits are the
// Supabase quotas/RLS; add a platform/WAF limiter before public launch.
const hits = new Map<string, number[]>();
export function rateLimit(key: string, limit = 10, windowMs = 60_000, now = Date.now()): boolean {
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) { hits.set(key, arr); return false; }
  arr.push(now); hits.set(key, arr);
  return true;
}
