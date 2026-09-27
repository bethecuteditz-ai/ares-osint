import { ALLOWED_DOMAINS, MAX_RESPONSE_BYTES, ALLOWED_CONTENT_TYPES } from './_lib/allowed-domains.js';
import { assertSafeTarget, isIpLiteral } from './_lib/ssrf-guard.js';
import { checkRateLimit, getClientIp } from './_lib/rate-limit.js';

const REQUEST_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

function hostAllowed(hostname) {
  return ALLOWED_DOMAINS.has(hostname.toLowerCase());
}

async function safeFetch(urlString, hopsLeft) {
  const target = new URL(urlString);
  if (target.protocol !== 'https:') throw new Error('Only https:// targets are permitted');
  if (isIpLiteral(target.hostname)) throw new Error('IP-literal targets are not permitted');
  if (!hostAllowed(target.hostname)) throw new Error('Target host is not on the allowlist');
  await assertSafeTarget(target.hostname);

  const res = await fetch(target.toString(), {
    method: 'GET',
    redirect: 'manual',
    headers: { 'User-Agent': 'ARES-Proxy/1.0 (+https://your-deployment-domain.example)' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if ([301, 302, 303, 307, 308].includes(res.status)) {
    if (hopsLeft <= 0) throw new Error('Too many redirects');
    const location = res.headers.get('location');
    if (!location) throw new Error('Redirect with no Location header');
    const next = new URL(location, target);
    return safeFetch(next.toString(), hopsLeft - 1);
  }
  return res;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET') { res.status(405).json({ error: 'GET only' }); return; }

  const ip = getClientIp(req);
  const rl = checkRateLimit('proxy:' + ip, { windowMs: 60_000, max: 60 });
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rl.resetMs / 1000)));
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  const target = req.query?.url;
  if (!target || typeof target !== 'string') { res.status(400).json({ error: 'Missing url parameter' }); return; }

  let upstream;
  try {
    upstream = await safeFetch(target, MAX_REDIRECTS);
  } catch (err) {
    res.status(400).json({ error: 'Request rejected: ' + err.message });
    return;
  }

  if (!upstream.ok) { res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` }); return; }

  const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim();
  if (contentType && !ALLOWED_CONTENT_TYPES.includes(contentType)) {
    res.status(415).json({ error: `Unsupported content-type: ${contentType}` });
    return;
  }

  const declaredLen = Number(upstream.headers.get('content-length') || 0);
  if (declaredLen > MAX_RESPONSE_BYTES) { res.status(413).json({ error: 'Upstream response too large' }); return; }

  const reader = upstream.body?.getReader();
  const chunks = [];
  let total = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) { res.status(413).json({ error: 'Upstream response exceeded size cap' }); return; }
      chunks.push(value);
    }
  }
  const body = Buffer.concat(chunks.map(c => Buffer.from(c)));

  res.setHeader('Content-Type', contentType || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).send(body);
}
```[cite: 2]

Once you ensure this file is placed at **`api/proxy.js`**, push the update to GitHub with:
```bash
git add .
git commit -m "fix: move proxy to api folder matching vercel config"
git push origin main