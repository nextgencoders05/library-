import { attachment } from '../_shared/slip.mjs';
import { apply } from '../_shared/domain.mjs';
import { env, mutate } from '../_shared/backend.ts';
const escapeText = (t: string) => String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
Deno.serve(async req => {
  if (req.method !== 'POST' || req.headers.get('authorization') !== 'Bearer ' + env('MAIL_CRON_SECRET')) return new Response('Forbidden', {
    status: 403
  });
  const key = env('RESEND_API_KEY'),
    from = env('MAIL_FROM');
  await mutate(s => apply(s, 'admin', 'reminders', {}));
  let sent = 0,
    failed = 0;
  for (let i = 0; i < 20; i++) {
    const lease = crypto.randomUUID();
    const n = await mutate(s => {
      const now = Date.now();
      const n = s.notifications.find((x: any) => ['queued', 'failed', 'sending'].includes(x.status) && (!x.next || Date.parse(x.next) <= now));
      if (!n) return null;
      if (n.loan && !s.borrowing_items.some((x: any) => x.id === n.loan && !x.returned)) {
        n.status = 'cancelled';
        return {
          skip: true
        };
      }
      n.status = 'sending';
      n.lease = lease;
      n.attempts++;
      n.next = new Date(now + 300000).toISOString();
      return {...structuredClone(n),receipt:s.receipts.find((r:any)=>r.id===n.id)};
    });
    if (!n) break;
    if (n.skip) continue;
    let success = false,
      detail = '';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'library-' + n.id
        },
        body: JSON.stringify({
          from,
          to: [n.email],
          subject: n.subject,
          ...(n.receipt ? {attachments:[await attachment(n.receipt)]} : {}),
          text: n.body,
          html: '<div style="max-width:640px;margin:auto;font:16px/1.6 Arial;color:#142b39"><h1 style="background:#142b39;color:white;padding:24px">' + escapeText(n.subject) + '</h1><div style="padding:16px;border-left:4px solid #16785f">' + escapeText(n.body).replaceAll('\n', '<br>') + '</div></div>'
        }),
        signal: AbortSignal.timeout(20000)
      });
      success = res.ok;
      detail = success ? (await res.json()).id : 'HTTP ' + res.status;
    } catch {
      detail = 'Provider connection failed';
    }
    await mutate(s => {
      const x = s.notifications.find((x: any) => x.id === n.id);
      if (x.lease !== lease) return;
      x.status = success ? 'sent' : 'failed';
      x.detail = detail;
      x.updated = new Date().toISOString();
      x.history = [...(x.history || []), {
        attempt: x.attempts,
        status: x.status,
        detail,
        time: x.updated
      }];
      x.next = new Date(Date.now() + 60000 * Math.min(360, 2 ** Math.min(9, x.attempts))).toISOString();
    });
    success ? sent++ : failed++;
  }
  return Response.json({
    sent,
    failed
  });
});
