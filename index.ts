import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const DAYS_TO_KEEP = 30;
Deno.serve(async (req: Request) => {
  const authHeader = req.headers.get('Authorization');
  const expectedSecret = Deno.env.get('ARCHIVE_TRIGGER_SECRET');
  if (authHeader !== `Bearer ${expectedSecret}`) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  try {
    const { error: rpcError } = await supabase.rpc('archive_old_events', { days_to_keep: DAYS_TO_KEEP });
    if (rpcError) return new Response(JSON.stringify({ error: rpcError.message }), { status: 500 });
    return new Response(JSON.stringify({ success: true, ran_at: new Date().toISOString() }), { status: 200 });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});