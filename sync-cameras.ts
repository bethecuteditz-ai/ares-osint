import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method not allowed' }), { status: 405 });
  let body; try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'invalid JSON' }), { status: 400 }); }
  if (!Array.isArray(body.cameras) || body.cameras.length === 0) return new Response(JSON.stringify({ error: 'cameras array required' }), { status: 400 });
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const CHUNK_SIZE = 500; let totalUpserted = 0;
  for (let i = 0; i < body.cameras.length; i += CHUNK_SIZE) {
    const chunk = body.cameras.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from('cameras').upsert(chunk, { onConflict: 'id' });
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    totalUpserted += chunk.length;
  }
  return new Response(JSON.stringify({ success: true, upserted: totalUpserted }), { status: 200 });
});