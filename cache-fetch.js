// cache-fetch.js — TTL cache around fetch() for slow-changing public datasets
// (TLEs, airport/power-plant CSVs) so repeat visits and re-toggles skip re-downloading.
export async function cachedFetchText(url, ttlMs = 2 * 60 * 60 * 1000) {
  const key = 'aresCache:' + url;
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (cached && Date.now() - cached.t < ttlMs) return cached.v;
  } catch {}
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  const text = await res.text();
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v: text })); } catch {} // storage full/disabled — non-fatal
  return text;
}