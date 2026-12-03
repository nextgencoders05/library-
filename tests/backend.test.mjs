import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../js/seed.mjs';
import { tables } from '../js/domain.mjs';
let handler,
  state,
  providerCalls = 0,
  providerError = false,
  activeUser = 'staff',
  version = 0,
  conflicts = 0;
globalThis.Deno = {
  env: {
    get: key => ({
      SUPABASE_URL: 'https://db.invalid',
      SUPABASE_ANON_KEY: 'anonymous-test',
      SUPABASE_SERVICE_ROLE_KEY: 'server-test',
      FRONTEND_ORIGIN: 'https://campus.invalid',
      RESEND_API_KEY: 'mail-test',
      MAIL_FROM: 'test@example.invalid',
      MAIL_CRON_SECRET: 'job-test'
    })[key]
  },
  serve: fn => handler = fn
};
globalThis.EdgeRuntime = {
  waitUntil: () => {}
};
globalThis.fetch = async (url, opt) => {
  if (url.endsWith('/auth/v1/user')) return Response.json({
    id: activeUser
  }, {
    status: opt.headers.Authorization === 'Bearer valid' ? 200 : 401
  });
  if (url.includes('api.resend.com')) {
    providerCalls++;
    return Response.json({
      id: 'provider-test'
    }, {
      status: providerError ? 503 : 200
    });
  }
  if (url.endsWith('/functions/v1/mail')) return Response.json({});
  if (url.endsWith('desk_snapshot')) return Response.json({
    ...state,
    version
  });
  if (url.endsWith('desk_commit')) {
    const {
      expected,
      changes,
      settings_patch
    } = JSON.parse(opt.body);
    if (expected !== version || conflicts-- > 0) return Response.json(false);
    for (const t of tables) for (const x of changes[t]) {
      const idx = state[t].findIndex(r => r.id === x.id);
      if (idx < 0) state[t].push(x);else state[t][idx] = x;
    }
    if (settings_patch) state.settings = settings_patch;
    version++;
    return Response.json(true);
  }
  throw Error('Unexpected endpoint');
};
await import('../supabase/functions/desk/index.ts');
const desk = handler;
await import('../supabase/functions/mail/index.ts');
const mail = handler;
const req = (token, body = {}) => new Request('https://edge.invalid', {
  method: 'POST',
  headers: {
    authorization: 'Bearer ' + token
  },
  body: JSON.stringify(body)
});
test('Edge validates Auth user, denies escalation, rechecks CAS conflicts and retries queued receipt', async () => {
  state = seed();
  state.staff_profiles = [{
    id: 'staff',
    role: 'librarian',
    active: true
  }];
  assert.equal((await desk(req('invalid', {
    mode: 'read',
    role: 'librarian'
  }))).status, 401);
  assert.equal((await desk(req('valid', {
    mode: 'read',
    role: 'admin'
  }))).status, 400);
  conflicts = 1;
  const response = await desk(req('valid', {
    mode: 'write',
    role: 'librarian',
    action: 'issue',
    payload: {
      student: '001001',
      copies: ['LIB-TML-00150']
    }
  }));
  assert.equal(response.status, 200);
  const {
    result
  } = await response.json();
  assert.ok(result);
  assert.equal(state.receipts.at(-1).id, result);
  assert.equal((await mail(req('wrong'))).status, 403);
  providerError = true;
  await mail(req('job-test'));
  const note = () => state.notifications.find(n => n.id === result);
  assert.equal(note().status, 'failed');
  assert.ok(state.borrowing_items.find(x => x.transaction === result));
  providerError = false;
  note().next = '2000-01-01';
  await mail(req('job-test'));
  assert.equal(note().status, 'sent');
  const count = providerCalls;
  await mail(req('job-test'));
  assert.equal(providerCalls, count);
  state.staff_profiles[0].active = false;
  assert.equal((await desk(req('valid', {
    mode: 'read',
    role: 'librarian'
  }))).status, 400);
});
