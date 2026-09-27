import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method not allowed' }), { status: 405 });
  let body; try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'invalid JSON' }), { status: 400 }); }
  const required = ['event_type', 'source', 'lat', 'lon', 'occurred_at'];
  for (const field of required) { if (body[field] === undefined) return new Response(JSON.stringify({ error: `missing field: ${field}` }), { status: 400 }); }
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { error } = await supabase.from('events').insert({ event_type: body.event_type, source: body.source, lat: body.lat, lon: body.lon, occurred_at: body.occurred_at, severity: body.severity ?? null, metadata: body.metadata ?? {} });
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  return new Response(JSON.stringify({ success: true }), { status: 200 });
});