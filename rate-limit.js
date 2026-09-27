// Best-effort in-memory sliding window, keyed by client IP. Honest limitation:
// serverless functions are ephemeral and can run across multiple instances/regions,
// so this does NOT provide a hard, distributed guarantee — a determined attacker
// spreading requests across cold starts/regions can exceed it. For a real production
// guarantee, use Vercel's Firewall (dashboard, no code) or @upstash/ratelimit backed
// by Upstash Redis (both have free tiers). This is the "basic" layer you asked for,
// and it does stop casual flooding/scripted abuse from a single warm instance.
const buckets = new Map();

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(key, { windowMs, max }) {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    bucket = { start: now, count: 0 };
    buckets.set(key, bucket);
  }
  bucket.count++;
  // Periodic cleanup so the Map doesn't grow unbounded over a long-lived warm instance.
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now - v.start > windowMs * 2) buckets.delete(k);
  }
  return { allowed: bucket.count <= max, remaining: Math.max(0, max - bucket.count), resetMs: windowMs - (now - bucket.start) };
}