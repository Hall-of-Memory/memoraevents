import {
  isKnownProductionOffer,
  isKnownProductionPackage,
  inquiryStatusUpdateSchema,
  parseInquirySubmission,
  type ValidatedInquirySubmission,
} from '../../../shared/inquiry-contract.ts';
import { verifyAccessRequest, type AccessEnv, type AdminIdentity } from './access.ts';
import { actorRateLimitKey, ownerNotificationText, customerConfirmationText } from './privacy.ts';

interface D1Result { success: boolean; meta?: { changes?: number }; }
interface PreparedStatement {
  bind(...values: unknown[]): PreparedStatement;
  run(): Promise<D1Result>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}
interface D1Like {
  prepare(sql: string): PreparedStatement;
  batch(statements: PreparedStatement[]): Promise<D1Result[]>;
}
interface RateLimiterLike { limit(options: { key: string }): Promise<{ success: boolean }>; }
interface SendEmailLike {
  send(message: { to: string; from: string; subject: string; text: string; replyTo?: string }): Promise<{ messageId: string }>;
}
interface ExecutionContextLike { waitUntil(promise: Promise<unknown>): void; }
interface Env extends AccessEnv {
  DB: D1Like;
  SPIKE_MODE: string;
  TURNSTILE_SECRET_KEY: string;
  PUBLIC_ROUTE_LIMITER: RateLimiterLike;
  PUBLIC_ACTOR_LIMITER: RateLimiterLike;
  SMOKE_LIMITER?: RateLimiterLike;
  NOTIFY_OWNER: SendEmailLike;
  NOTIFY_CUSTOMER: SendEmailLike;
  NOTIFY_TO: string;
  NOTIFY_FROM: string;
  PUBLIC_SITE_ORIGIN: string;
}
interface InquiryRow {
  id: string; created_at: number; offer_id: string; package_id: string | null;
  event_date: string; event_type: string; location: string; name: string; email: string;
  phone: string | null; message: string | null; status: string; notification_status?: string | null;
}
interface NotificationRow {
  id: string; inquiry_id: string; kind: NotificationKind; status: string; attempts: number;
  message_id: string | null; last_error: string | null; updated_at: number;
}

const OWNER_NOTIFICATION_KIND = 'owner-new-inquiry';
const CUSTOMER_NOTIFICATION_KIND = 'customer-received';
type NotificationKind = typeof OWNER_NOTIFICATION_KIND | typeof CUSTOMER_NOTIFICATION_KIND;
const DEFINITE_EMAIL_REJECTIONS = new Set([
  'E_VALIDATION_ERROR', 'E_FIELD_MISSING', 'E_SENDER_NOT_VERIFIED',
  'E_RECIPIENT_NOT_ALLOWED', 'E_RECIPIENT_SUPPRESSED', 'E_SENDER_DOMAIN_NOT_AVAILABLE',
  'E_RATE_LIMIT_EXCEEDED', 'E_DAILY_LIMIT_EXCEEDED', 'E_DELIVERY_FAILED',
]);

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders } });
}
function rateLimited(scope: string): Response { return json({ error: 'rate-limited', scope }, 429, { 'retry-after': '60' }); }
function normalizedOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try { return new URL(value).origin; } catch { return null; }
}
function publicCorsHeaders(request: Request, env: Env): Record<string, string> | null {
  const origin = request.headers.get('origin');
  if (!origin) return { vary: 'Origin' };
  const requestOrigin = new URL(request.url).origin;
  const configuredOrigin = normalizedOrigin(env.PUBLIC_SITE_ORIGIN);
  if (origin !== requestOrigin && origin !== configuredOrigin) return null;
  return { 'access-control-allow-origin': origin, vary: 'Origin' };
}
function withHeaders(response: Response, headers: Record<string, string>): Response {
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}
function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'referrer-policy': 'no-referrer',
  } });
}
async function verifyTurnstile(token: string, secret: string, mode: string): Promise<boolean | null> {
  // The existing local-only smoke uses Cloudflare's PUBLIC test secrets.
  // Never contact an external CAPTCHA service from a deterministic local test;
  // production mode still requires the real Siteverify response.
  if (mode === 'local-only') {
    if (secret === '1x0000000000000000000000000000000AA') {
      return token === 'XXXX.DUMMY.TOKEN.XXXX';
    }
    if (secret === '2x0000000000000000000000000000000AA') return false;
    return null;
  }
  const body = new FormData(); body.set('secret', secret); body.set('response', token);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    if (!response.ok) return null;
    const result = await response.json() as { success?: boolean }; return result.success === true;
  } catch { return null; }
}
async function deliverNotification(inquiryId: string, kind: NotificationKind, env: Env, retryFailed = false): Promise<'sent' | 'skipped' | 'failed'> {
  if (!notificationBindingsAvailable(env)) return 'skipped';
  const now = Date.now();
  // Pending rows may be claimed by the initial dispatch or the cron. Only an
  // authenticated manual retry may claim a definite failure. Never reclaim
  // sending rows: a provider may already have accepted the email.
  const owner = kind === OWNER_NOTIFICATION_KIND;
  const claim = await env.DB.prepare(`
    UPDATE inquiry_notifications SET status = 'sending', attempts = attempts + 1, updated_at = ?, last_error = NULL
     WHERE inquiry_id = ? AND kind = ?
       AND (status = 'pending' OR (? = 1 AND status = 'failed'))
  `).bind(now, inquiryId, kind, retryFailed ? 1 : 0).run();
  if (!claim.success || (claim.meta?.changes ?? 0) === 0) return 'skipped';
  const row = await env.DB.prepare(`
    SELECT id, created_at, offer_id, package_id, event_date, event_type, location, name, email, phone, message, status
      FROM inquiries WHERE id = ?
  `).bind(inquiryId).first<InquiryRow>();
  const fail = async (code: string) => {
    await env.DB.prepare(`UPDATE inquiry_notifications SET status='failed', updated_at=?, last_error=? WHERE inquiry_id=? AND kind=? AND status='sending' AND updated_at=?`)
      .bind(Date.now(), code, inquiryId, kind, now).run();
    return 'failed' as const;
  };
  if (!row) return fail('inquiry-row-missing');
  let result: { messageId: string };
  try {
    result = owner
      ? await env.NOTIFY_OWNER.send({
          to: env.NOTIFY_TO, from: env.NOTIFY_FROM,
          subject: `Neue Anfrage: ${row.offer_id} am ${row.event_date}`, text: ownerNotificationText(row),
        })
      : await env.NOTIFY_CUSTOMER.send({
          to: row.email, from: env.NOTIFY_FROM,
          subject: 'Deine Anfrage bei MEMORA EVENT', text: customerConfirmationText(), replyTo: env.NOTIFY_TO,
        });
  } catch (error) {
    // Do not store provider messages (they may contain recipient addresses).
    const code = error instanceof Error ? (error as Error & { code?: string }).code : undefined;
    if (code && DEFINITE_EMAIL_REJECTIONS.has(code)) return fail(code);
    // A timeout or unknown provider result may already have caused a send.
    // Keep the claim non-retryable until the operator reconciles provider logs.
    await env.DB.prepare(`UPDATE inquiry_notifications SET last_error=? WHERE inquiry_id=? AND kind=? AND status='sending' AND updated_at=?`)
      .bind('email-outcome-unknown', inquiryId, kind, now).run();
    return 'failed';
  }
  if (!result?.messageId) return 'failed';
  // A provider-accepted send is not inbox delivery evidence. It must never become
  // retryable just because the D1 update fails.
  // Its row remains sending for manual provider reconciliation.
  const saved = await env.DB.prepare(`UPDATE inquiry_notifications SET status='sent', updated_at=?, message_id=?, last_error=NULL WHERE inquiry_id=? AND kind=? AND status='sending' AND updated_at=?`)
    .bind(Date.now(), result.messageId, inquiryId, kind, now).run();
  return saved.success && (saved.meta?.changes ?? 0) === 1 ? 'sent' : 'failed';
}
async function deliverInquiryNotifications(inquiryId: string, env: Env, retryFailed = false): Promise<void> {
  await Promise.allSettled([
    deliverNotification(inquiryId, OWNER_NOTIFICATION_KIND, env, retryFailed),
    deliverNotification(inquiryId, CUSTOMER_NOTIFICATION_KIND, env, retryFailed),
  ]);
}
// Reuse the existing inquiry primary key for optional client UUIDv4 retries.
// Match the complete stored draft before returning the original receipt;
// a changed draft with the same key must never silently accept different data.
async function replayInquiry(id: string, input: ValidatedInquirySubmission, env: Env): Promise<Response | null> {
  const row = await env.DB.prepare(`
    SELECT id,offer_id,package_id,event_date,event_type,location,name,email,phone,message
    FROM inquiries WHERE id=?
  `).bind(id).first<InquiryRow>();
  if (!row) return null;
  const matches = row.offer_id === input.offerId && row.package_id === (input.packageId ?? null)
    && row.event_date === input.date && row.event_type === input.eventType
    && row.location === input.location && row.name === input.name
    && row.email === input.email && row.phone === (input.phone ?? null)
    && row.message === (input.message ?? null);
  if (!matches) return json({ error: 'submission-id-conflict' }, 409);
  // This is a storage acknowledgment, not proof of a delivered owner email.
  return json({ inquiryId: id, status: 'received', bookingCreated: false, ownerNotification: 'unchanged', replayed: true }, 201);
}

function notificationBindingsAvailable(env: Env): boolean {
  return typeof env.NOTIFY_OWNER?.send === 'function' && typeof env.NOTIFY_CUSTOMER?.send === 'function'
    && Boolean(env.NOTIFY_TO?.trim() && env.NOTIFY_FROM?.trim());
}
async function handleInquiry(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
  if (!notificationBindingsAvailable(env)) return json({ error: 'notification-unavailable' }, 503);
  const routeGate = await env.PUBLIC_ROUTE_LIMITER.limit({ key: 'public:inquiries' });
  if (!routeGate.success) return rateLimited('route');
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) return json({ error: 'content-type-must-be-json' }, 415);
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > 32768) return json({ error: 'request-too-large' }, 413);
  let rawText = '';
  try { rawText = await request.text(); if (rawText.length > 32768) return json({ error: 'request-too-large' }, 413); }
  catch { return json({ error: 'invalid-body' }, 400); }
  let raw: unknown; try { raw = JSON.parse(rawText); } catch { return json({ error: 'invalid-json' }, 400); }
  const parsed = parseInquirySubmission(raw); if (!parsed.success) return json({ error: 'validation-failed' }, 422);
  const input = parsed.data;
  if (!isKnownProductionOffer(input.offerId)) return json({ error: 'unknown-offer' }, 422);
  if (input.packageId) {
    if (!isKnownProductionPackage(input.offerId, input.packageId)) return json({ error: 'invalid-package-for-offer' }, 422);
  }
  const actorGate = await env.PUBLIC_ACTOR_LIMITER.limit({ key: await actorRateLimitKey(input.email) });
  if (!actorGate.success) return rateLimited('actor');
  // Only a complete matching prior inquiry can bypass a fresh Turnstile token;
  // this read is rate-limited and has no mail/outbox side effects.
  if (input.submissionId) {
    try { const replay = await replayInquiry(input.submissionId, input, env); if (replay) return replay; }
    catch { return json({ error: 'storage-failed' }, 500); }
  }
  const human = await verifyTurnstile(input.turnstileToken, env.TURNSTILE_SECRET_KEY, env.SPIKE_MODE);
  if (human === false) return json({ error: 'human-verification-failed' }, 403);
  if (human === null) return json({ error: 'human-verification-unavailable' }, 503);

  const id = input.submissionId ?? crypto.randomUUID(); const now = Date.now();
  let results: D1Result[];
  try {
    results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO inquiries (id,created_at,offer_id,package_id,event_date,event_type,location,name,email,phone,message,privacy_consent,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,'new')`)
        .bind(id, now, input.offerId, input.packageId ?? null, input.date, input.eventType, input.location, input.name, input.email, input.phone ?? null, input.message ?? null),
      env.DB.prepare(`INSERT INTO inquiry_notifications (id,inquiry_id,kind,status,attempts,created_at,updated_at) VALUES (?,?,?,'pending',0,?,?)`)
        .bind(crypto.randomUUID(), id, OWNER_NOTIFICATION_KIND, now, now),
      env.DB.prepare(`INSERT INTO inquiry_notifications (id,inquiry_id,kind,status,attempts,created_at,updated_at) VALUES (?,?,?,'pending',0,?,?)`)
        .bind(crypto.randomUUID(), id, CUSTOMER_NOTIFICATION_KIND, now, now),
    ]);
  } catch {
    // A simultaneous identical request can win the D1 primary-key race.
    // Reconcile its already persisted receipt instead of creating another inquiry.
    if (input.submissionId) {
      try { const replay = await replayInquiry(input.submissionId, input, env); if (replay) return replay; }
      catch { /* Genuine storage failures retain their explicit error. */ }
    }
    return json({ error: 'storage-failed' }, 500);
  }
  if (results.some((result) => !result.success)) {
    if (input.submissionId) {
      try { const replay = await replayInquiry(input.submissionId, input, env); if (replay) return replay; }
      catch { /* No false receipt if storage is unavailable. */ }
    }
    return json({ error: 'storage-failed' }, 500);
  }
  ctx.waitUntil(deliverInquiryNotifications(id, env));
  return json({ inquiryId: id, status: 'received', bookingCreated: false, ownerNotification: 'queued' }, 201);
}
async function authorize(request: Request, env: Env): Promise<AdminIdentity | Response> {
  const identity = await verifyAccessRequest(request, env); return identity ?? json({ error: 'admin-access-required' }, 403);
}
function adminPage(identity: AdminIdentity): string {
  const encodedEmail = identity.email.replace(/[&<>"']/g, (character) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[character] ?? character));
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Anfragen verwalten</title><style>body{font-family:system-ui,sans-serif;max-width:1180px;margin:3rem auto;padding:0 1rem;background:#0d0d0d;color:#eee}h1{color:#d6b35a}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;background:#171717}th,td{padding:.7rem;border-bottom:1px solid #333;text-align:left;white-space:nowrap}select{background:#222;color:#eee;border:1px solid #555;padding:.35rem}.muted{color:#aaa}.pill{padding:.2rem .45rem;border:1px solid #555;border-radius:999px}</style></head><body><h1>Anfragen verwalten</h1><p class="muted">Angemeldet als ${encodedEmail}. Inhalte bleiben bis zur CMS-Entscheidung in T011 schreibgeschützt.</p><p id="state">Lade Anfragen…</p><div id="table" class="table-wrap"></div><script>const statuses=['new','contacted','quoted','closed','rejected'];const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));async function load(){const r=await fetch('/api/admin/inquiries',{cache:'no-store'});if(!r.ok){document.getElementById('state').textContent='Fehler beim Laden';return;}const data=await r.json();document.getElementById('state').textContent=data.inquiries.length+' Anfrage(n)';document.getElementById('table').innerHTML='<table><thead><tr><th>Datum</th><th>Name</th><th>Angebot</th><th>Ort</th><th>Status</th><th>Hinweis</th></tr></thead><tbody>'+data.inquiries.map(i=>'<tr><td>'+esc(i.event_date)+'</td><td>'+esc(i.name)+'</td><td>'+esc(i.offer_id)+'</td><td>'+esc(i.location)+'</td><td><select data-id="'+esc(i.id)+'">'+statuses.map(s=>'<option '+(s===i.status?'selected':'')+'>'+s+'</option>').join('')+'</select></td><td><span class="pill">'+esc(i.notification_status||'none')+'</span></td></tr>').join('')+'</tbody></table>';document.querySelectorAll('select[data-id]').forEach(el=>el.addEventListener('change',async()=>{const response=await fetch('/api/admin/inquiries/'+encodeURIComponent(el.dataset.id),{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:el.value})});if(!response.ok)await load();}));}load();</script></body></html>`;
}
async function listInquiries(env: Env): Promise<Response> {
  const rows = await env.DB.prepare(`SELECT i.id,i.created_at,i.offer_id,i.package_id,i.event_date,i.event_type,i.location,i.name,i.email,i.phone,i.message,i.status,n.status AS notification_status FROM inquiries i LEFT JOIN inquiry_notifications n ON n.inquiry_id=i.id AND n.kind='owner-new-inquiry' ORDER BY i.created_at DESC LIMIT 50`).all<InquiryRow>();
  return json({ inquiries: rows.results });
}
async function listNotifications(env: Env): Promise<Response> {
  const rows = await env.DB.prepare(`SELECT id,inquiry_id,kind,status,attempts,message_id,last_error,updated_at FROM inquiry_notifications ORDER BY updated_at DESC LIMIT 100`).all<NotificationRow>();
  return json({ notifications: rows.results });
}
async function updateInquiryStatus(request: Request, env: Env, id: string): Promise<Response> {
  let raw: unknown; try { raw = await request.json(); } catch { return json({ error: 'invalid-json' }, 400); }
  const parsed = inquiryStatusUpdateSchema.safeParse(raw);
  if (!parsed.success) return json({ error: 'invalid-status' }, 422);
  const { status } = parsed.data;
  const result = await env.DB.prepare('UPDATE inquiries SET status=? WHERE id=?').bind(status, id).run();
  if (!result.success) return json({ error: 'storage-failed' }, 500);
  if ((result.meta?.changes ?? 0) === 0) return json({ error: 'inquiry-not-found' }, 404);
  return json({ inquiryId: id, status });
}
// Malformed path escapes must never escape an authenticated write handler.
function decodeAdminInquiryId(encoded: string): string | null {
  try { return decodeURIComponent(encoded); }
  catch { return null; }
}
export default {
  // Recover durable pending work if the initial waitUntil was interrupted.
  // Failed and uncertain sends are deliberately excluded; no automatic resend.
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const rows = await env.DB.prepare(`SELECT inquiry_id,kind FROM inquiry_notifications WHERE status='pending' ORDER BY updated_at LIMIT 20`).all<Pick<NotificationRow, 'inquiry_id' | 'kind'>>();
    await Promise.allSettled(rows.results.map(row => deliverNotification(row.inquiry_id, row.kind, env)));
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (request.method==='GET' && url.pathname==='/health') return json({ ok:true, mode:env.SPIKE_MODE });
    if (request.method==='GET' && url.pathname==='/__spike/count' && env.SPIKE_MODE==='local-only') { const row=await env.DB.prepare('SELECT COUNT(*) AS count FROM inquiries').first<{count:number}>(); return json({count:Number(row?.count??0)}); }
    if (request.method==='GET' && url.pathname==='/__spike/notifications' && env.SPIKE_MODE==='local-only') return listNotifications(env);
    if (request.method==='GET' && url.pathname==='/__spike/rate' && env.SPIKE_MODE==='local-only' && env.SMOKE_LIMITER) { const limited=await env.SMOKE_LIMITER.limit({key:'smoke'}); return limited.success?json({limited:false}):rateLimited('smoke'); }
    if (url.pathname==='/api/inquiries' && request.method==='OPTIONS') {
      const cors=publicCorsHeaders(request,env);
      if(!cors)return json({error:'origin-not-allowed'},403);
      return new Response(null,{status:204,headers:{...cors,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type','access-control-max-age':'600'}});
    }
    if (request.method==='POST' && url.pathname==='/api/inquiries') {
      const cors=publicCorsHeaders(request,env);
      if(!cors)return json({error:'origin-not-allowed'},403);
      return withHeaders(await handleInquiry(request,env,ctx),cors);
    }
    if (url.pathname==='/admin' || url.pathname.startsWith('/api/admin/')) {
      const identity=await authorize(request,env); if(identity instanceof Response)return identity;
      if(request.method==='GET'&&url.pathname==='/admin')return html(adminPage(identity));
      if(request.method==='GET'&&url.pathname==='/api/admin/inquiries')return listInquiries(env);
      if(request.method==='GET'&&url.pathname==='/api/admin/notifications')return listNotifications(env);
      const match=url.pathname.match(/^\/api\/admin\/inquiries\/([^/]+)$/);
      if(request.method==='PATCH'&&match){
        const id=decodeAdminInquiryId(match[1]);
        if(id===null)return json({error:'invalid-inquiry-id'},400);
        return updateInquiryStatus(request,env,id);
      }
      const retryMatch=url.pathname.match(/^\/api\/admin\/inquiries\/([^/]+)\/notify$/);
      if(request.method==='POST'&&retryMatch){
        const inquiryId=decodeAdminInquiryId(retryMatch[1]);
        if(inquiryId===null)return json({error:'invalid-inquiry-id'},400);
        const exists=await env.DB.prepare('SELECT id FROM inquiries WHERE id=?').bind(inquiryId).first<{id:string}>();
        if(!exists)return json({error:'inquiry-not-found'},404);
        ctx.waitUntil(deliverInquiryNotifications(inquiryId,env,true));
        return json({inquiryId,notification:'retry-queued'},202);
      }
      if(request.method==='GET'&&url.pathname==='/api/admin/capabilities')return json({authenticatedAs:identity.email,inquiries:{readable:true,statusWritable:true},notifications:{readable:true,retryable:true},content:{readable:true,writable:false,reason:'cms-path-pending-t011'}});
    }
    return json({error:'not-found'},404);
  }
};
