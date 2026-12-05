import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from '../spikes/inquiry-worker/src/privacy-entry.ts';

const database = new DatabaseSync(':memory:');
database.exec('PRAGMA foreign_keys=ON');
const migrations = new URL('../spikes/inquiry-worker/migrations/', import.meta.url);
const migrationNames = readdirSync(migrations).sort();
for (const name of migrationNames.slice(0,-1)) database.exec(readFileSync(new URL(name, migrations), 'utf8'));
// An upgrade must retain a previously sent owner receipt without backfilling
// unsolicited customer confirmations for pre-existing inquiries.
database.exec("INSERT INTO inquiries (id,created_at,offer_id,event_date,event_type,location,name,email,privacy_consent,status) VALUES ('old',1,'fotobox','2026-01-01','Hochzeit','Berlin','Synthetic','old@example.invalid',1,'closed')");
database.exec("INSERT INTO inquiry_notifications (id,inquiry_id,kind,status,attempts,created_at,updated_at,message_id) VALUES ('old-notice','old','owner-new-inquiry','sent',1,1,1,'original-receipt')");
database.exec(readFileSync(new URL(migrationNames.at(-1), migrations), 'utf8'));
const legacy = database.prepare("SELECT kind,status,message_id FROM inquiry_notifications WHERE inquiry_id='old'").all();
assert.equal(legacy.length,1);
assert.equal(legacy[0].kind,'owner-new-inquiry');
assert.equal(legacy[0].status,'sent');
assert.equal(legacy[0].message_id,'original-receipt');
database.exec("DELETE FROM inquiry_notifications WHERE inquiry_id='old'; DELETE FROM inquiries WHERE id='old';");
let storageFailure = false;
let transactionCommitted = false;
const db = {
  prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async run() { return { success: true, meta: { changes: database.prepare(sql).run(...values).changes } }; },
      async first() { return database.prepare(sql).get(...values) ?? null; },
      async all() { return { results: database.prepare(sql).all(...values) }; },
    };
  },
  async batch(statements) {
    database.exec('BEGIN');
    try {
      const results = [];
      for (let i=0;i<statements.length;i++) {
        if (storageFailure && i===2) throw new Error('injected batch failure');
        results.push(await statements[i].run());
      }
      database.exec('COMMIT');
      transactionCommitted = true;
      return results;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  },
};
const sends = [];
const rateKeys = [];
let customerError;
const send = kind => async message => {
  assert.equal(transactionCommitted, true, 'send before durable commit');
  sends.push({ kind, ...message });
  if (kind === 'customer' && customerError) throw customerError;
  return { messageId: kind + '-' + sends.length };
};
const env = {
  DB: db, SPIKE_MODE: 'local-only',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
  PUBLIC_ROUTE_LIMITER: { limit: async () => ({ success: true }) },
  PUBLIC_ACTOR_LIMITER: { limit: async ({ key }) => { rateKeys.push(key); return { success: true }; } },
  PUBLIC_SITE_ORIGIN: 'https://memoraevents.de',
  NOTIFY_TO: 'owner@example.invalid', NOTIFY_FROM: 'sender@example.invalid',
  NOTIFY_OWNER: { send: send('owner') }, NOTIFY_CUSTOMER: { send: send('customer') },
};
const draft = { offerId: 'fotobox', date:'2027-01-02', eventType:'Hochzeit', location:'Berlin',
  name:'PRIVATE NAME', email:'visitor@example.invalid', phone:'+49 1234',
  message:'PRIVATE MESSAGE', privacyConsent:true, turnstileToken:'XXXX.DUMMY.TOKEN.XXXX' };
const rows = id => database.prepare('SELECT * FROM inquiry_notifications WHERE inquiry_id=? ORDER BY kind').all(id);
async function submit(input, override = env) {
  transactionCommitted = false;
  const effects = [];
  const response = await worker.fetch(new Request('https://api.example.invalid/api/inquiries', {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(input),
  }), override, { waitUntil: promise => effects.push(promise) });
  await Promise.all(effects);
  return { status:response.status, body:await response.json() };
}

const missing = await submit(draft, { ...env, NOTIFY_CUSTOMER:undefined });
assert.equal(missing.status,503);
assert.equal(sends.length,0);
assert.equal(database.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n,0);
storageFailure = true;
const rolledBack = await submit(draft);
assert.equal(rolledBack.status,500);
assert.equal(database.prepare('SELECT COUNT(*) AS n FROM inquiries').get().n,0);
assert.equal(database.prepare('SELECT COUNT(*) AS n FROM inquiry_notifications').get().n,0);
assert.equal(sends.length,0);
storageFailure = false;

const accepted = await submit(draft);
assert.equal(accepted.status,201);
assert.equal(accepted.body.bookingCreated,false);
assert.deepEqual(rows(accepted.body.inquiryId).map(row=>[row.kind,row.status,row.attempts]), [
  ['customer-received','sent',1], ['owner-new-inquiry','sent',1],
]);
const owner = sends.find(message=>message.kind==='owner');
const customer = sends.find(message=>message.kind==='customer');
assert.equal(owner.to,env.NOTIFY_TO);
assert.equal(customer.to,draft.email);
assert.equal(customer.from,env.NOTIFY_FROM);
assert.equal(customer.replyTo,env.NOTIFY_TO);
for(const message of [owner,customer]) {
  assert.doesNotMatch(message.text,/PRIVATE NAME|PRIVATE MESSAGE|visitor@example.invalid|\+49 1234/);
}
assert.match(customer.text,/keine Buchungs- oder Verfügbarkeitsbestätigung/);
const replay = await submit({...draft,submissionId:accepted.body.inquiryId,turnstileToken:'expired'});
assert.equal(replay.body.replayed,true);
assert.equal(sends.length,2);

customerError = Object.assign(new Error('private recipient visitor@example.invalid'), {code:'E_RECIPIENT_NOT_ALLOWED'});
const rejected = await submit({...draft,offerId:'fotospiegel'});
assert.equal(rejected.status,201);
assert.equal(rateKeys.at(-1),rateKeys.at(-2),'switching products must not evade recipient limit');
const rejectedRows = rows(rejected.body.inquiryId);
assert.equal(rejectedRows[0].status,'failed');
assert.equal(rejectedRows[0].last_error,'E_RECIPIENT_NOT_ALLOWED');
assert.equal(rejectedRows[1].status,'sent');

customerError = new Error('timeout with private recipient visitor@example.invalid');
const unknown = await submit(draft);
assert.equal(unknown.status,201);
assert.equal(rows(unknown.body.inquiryId)[0].status,'sending');
assert.equal(rows(unknown.body.inquiryId)[0].last_error,'email-outcome-unknown');
// Recreate an interrupted initial dispatch as pending, while both other cases
// stay excluded from cron retry. The already accepted owner mail stays sent.
database.prepare("UPDATE inquiry_notifications SET status='pending',attempts=0,message_id=NULL WHERE inquiry_id=? AND kind='customer-received'").run(accepted.body.inquiryId);
customerError = undefined;
const before = sends.length;
await worker.scheduled({}, { ...env, NOTIFY_CUSTOMER:undefined });
assert.equal(sends.length,before);
assert.equal(rows(accepted.body.inquiryId)[0].status,'pending','missing bindings must not poison pending work');
await worker.scheduled({},env);
assert.equal(sends.length,before+1);
assert.equal(rows(accepted.body.inquiryId)[0].status,'sent');
assert.equal(rows(rejected.body.inquiryId)[0].attempts,1);
assert.equal(rows(unknown.body.inquiryId)[0].attempts,1);
await worker.scheduled({},env);
assert.equal(sends.length,before+1);
assert.doesNotMatch(JSON.stringify(database.prepare('SELECT last_error FROM inquiry_notifications').all()),/visitor@example.invalid|PRIVATE/);
database.close();
console.log('notification-outbox-ok atomic=true two_kinds=true replay_safe=true recipient_scope=true fixed_text=true rejection_isolated=true ambiguous_no_retry=true pending_recovery=true');
