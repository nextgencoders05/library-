import { defaults, tables } from './domain.mjs';
export const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw Error('Missing backend configuration: ' + name);
  return v;
};
export async function rpc(name: string, body: unknown = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const r = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw Error('Database operation failed (' + r.status + ')');
  return r.json();
}
export async function snapshot() {
  const s = await rpc('desk_snapshot');
  s.settings = {
    ...defaults,
    ...s.settings
  };
  return s;
}
export async function mutate(fn: (state: any) => any) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const s = await snapshot(),
      old = structuredClone(s),
      result = fn(s),
      changes: any = {};
    for (const t of tables) {
      const byId = new Map(old[t].map((x: any) => [x.id, JSON.stringify(x)]));
      changes[t] = s[t].filter((x: any) => byId.get(x.id) !== JSON.stringify(x));
    }
    const settings = JSON.stringify(old.settings) === JSON.stringify(s.settings) ? null : s.settings;
    if (!settings && !Object.values(changes).some((x: any) => x.length)) return result;
    if (await rpc('desk_commit', {
      expected: old.version,
      changes,
      settings_patch: settings
    })) return result;
  }
  throw Error('Database busy. Reload and retry.');
}
