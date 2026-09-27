// api/proxy.js — Vercel Serverless Function to bypass CORS for CCTV/streams
export default async function handler(req, res) {
  // Allow requests from your frontend
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'Missing target URL' });
  }

  try {
    const targetUrl = decodeURIComponent(url);
    const response = await fetch(targetUrl);
    
    // Copy headers and status
    res.status(response.status);
    
    // Pipe the response data back to your frontend
    const data = await response.arrayBuffer();
    return res.send(Buffer.from(data));
  } catch (err) {
    return res.status(500).json({ error: 'Proxy failed to fetch stream', details: err.message });
  }
}