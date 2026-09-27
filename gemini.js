import { checkRateLimit, getClientIp } from './_lib/rate-limit.js';

const MODEL_CANDIDATES = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];
const MAX_PROMPT_CHARS = 4000;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }

  const key = process.env.GEMINI_API_KEY; // set in Vercel dashboard → Project → Settings → Environment Variables. Never in any client file.
  if (!key) { res.status(503).json({ error: 'AI service not configured' }); return; }

  const ip = getClientIp(req);
  // Deliberately much stricter than the data proxy — this endpoint spends real money.
  const rl = checkRateLimit('gemini:' + ip, { windowMs: 60_000, max: 8 });
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rl.resetMs / 1000)));
    res.status(429).json({ error: 'Rate limit exceeded — try again shortly' });
    return;
  }

  const prompt = req.body?.prompt;
  if (typeof prompt !== 'string' || !prompt.trim()) { res.status(400).json({ error: 'Missing prompt' }); return; }
  const trimmed = prompt.slice(0, MAX_PROMPT_CHARS);

  for (const model of MODEL_CANDIDATES) {
    try {
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: trimmed }] }] }),
        signal: AbortSignal.timeout(15000),
      });
      if (upstream.ok) {
        const data = await upstream.json();
        const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
        if (text) { res.status(200).json({ text }); return; }
        continue;
      }
      if (upstream.status === 401 || upstream.status === 403) break;
    } catch { /* try next model candidate */ }
  }
  res.status(502).json({ error: 'AI request failed' });
}