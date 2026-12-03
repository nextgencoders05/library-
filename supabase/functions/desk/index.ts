import { apply, visible } from '../_shared/domain.mjs';
import { env, snapshot, mutate } from '../_shared/backend.ts';
Deno.serve(async req => {
  const origin = env('FRONTEND_ORIGIN'),
    headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization,apikey,content-type',
      'Access-Control-Allow-Methods': 'POST,OPTIONS',
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    };
  if (req.method === 'OPTIONS') return new Response(null, {
    headers
  });
  const reply = (v: unknown, status = 200) => new Response(JSON.stringify(v), {
    status,
    headers
  });
  try {
    if (req.method !== 'POST') return reply({
      error: 'POST required'
    }, 405);
    const token = req.headers.get('authorization') || '';
    const auth = await fetch(env('SUPABASE_URL') + '/auth/v1/user', {
      headers: {
        Authorization: token,
        apikey: env('SUPABASE_ANON_KEY')
      }
    });
    if (!auth.ok) return reply({
      error: 'Please sign in again'
    }, 401);
    const user = await auth.json(),
      p = await req.json();
    function role(s: any) {
      const staff = s.staff_profiles.find((x: any) => x.id === user.id && x.active);
      if (!staff || staff.role !== p.role) throw Error('Staff access denied');
      return staff.role;
    }
    if (p.mode === 'read') {
      const s = await snapshot();
      return reply({
        state: visible(s, role(s))
      });
    }
    if (p.mode !== 'write') throw Error('Invalid request');
    const result = await mutate(s => apply(s, role(s), p.action, p.payload, new Date().toISOString(), user.id));
    if (['issue', 'return'].includes(p.action)) {
      EdgeRuntime.waitUntil(Promise.resolve().then(() => fetch(env('SUPABASE_URL') + '/functions/v1/mail', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env('MAIL_CRON_SECRET')
        }
      })).catch(() => {}));
    }
    return reply({
      result
    });
  } catch (e) {
    return reply({
      error: e.message
    }, 400);
  }
});
