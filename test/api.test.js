/* Runs the real app against a real MySQL/MariaDB and a stand-in for Cashfree.
   Needs a database user that may create the "kcc_test" database: set TEST_DB_PORT, TEST_DB_USER, TEST_DB_PASSWORD. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import mysql from 'mysql2/promise';

const orders = new Map(), digi = new Map(), hits = [];
const cf = http.createServer((req, res) => {
  let raw = ''; req.on('data', (d) => { raw += d; }); req.on('end', () => {
    const u = new URL(req.url, 'http://x'), body = raw && JSON.parse(raw), out = (d, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
    hits.push([req.method, u.pathname, body, req.headers]);
    if (u.pathname === '/pg/orders') { orders.set(body.order_id, { status: 'ACTIVE', amount: body.order_amount, tries: [] }); return out({ payment_session_id: 'sess_' + body.order_id }); }
    let m = /^\/pg\/orders\/([^/]+)(\/payments)?$/.exec(u.pathname);
    if (m) { const o = orders.get(m[1]); if (!o) return out({ code: 'order_not_found' }, 404); return m[2] ? out(o.tries) : out({ order_id: m[1], order_status: o.status, order_amount: o.amount, order_currency: 'INR' }); }
    if (u.pathname === '/verification/digilocker' && req.method === 'POST') { digi.set(body.verification_id, { status: 'PENDING' }); return out({ url: 'https://digilocker.example/x', status: 'PENDING' }); }
    const d = digi.get(u.searchParams.get('verification_id')); if (!d) return out({}, 404);
    return u.pathname.endsWith('/AADHAAR') ? out(d.doc) : out({ status: d.status });
  });
});
await new Promise((r) => cf.listen(0, r));
const DB = { host: '127.0.0.1', port: +(process.env.TEST_DB_PORT || 3306), user: process.env.TEST_DB_USER || 'kcc', password: process.env.TEST_DB_PASSWORD || 'kcc' };
Object.assign(process.env, { NODE_ENV: 'test', DB_HOST: DB.host, DB_PORT: DB.port, DB_USER: DB.user, DB_PASSWORD: DB.password, DB_NAME: 'kcc_test', APP_KEY: 'ab'.repeat(32), SETUP_TOKEN: 'setup-token-for-the-tests-only', PAY_PROVIDER: 'cashfree', KYC_PROVIDER: 'cashfree', CASHFREE_HOST: `http://127.0.0.1:${cf.address().port}`, CASHFREE_PG_ID: 'pgid', CASHFREE_PG_SECRET: 'pgsecret', CASHFREE_KYC_ID: 'kid', CASHFREE_KYC_SECRET: 'ksecret', BASE_URL: 'http://localhost', TRUST_PROXY: '0' });
{ const c = await mysql.createConnection(DB); await c.query('DROP DATABASE IF EXISTS kcc_test'); await c.query('CREATE DATABASE kcc_test CHARACTER SET utf8mb4'); await c.end(); }
const { migrate, pool, q } = await import('../server/db.js'), { createApp } = await import('../server/app.js'), { totpAt } = await import('../server/security.js'), { sameName } = await import('../server/kyc.js');
let server, base;
before(async () => { await Promise.all([migrate(), migrate()]); server = createApp().listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { server.closeAllConnections(); server.close(); cf.closeAllConnections(); cf.close(); await pool.end(); });

const client = () => { const jar = {}; const f = async (method, path, body, headers = {}) => {
  const rawBody = Buffer.isBuffer(body);
  const r = await fetch(base + path, { method, redirect: 'manual', headers: { 'x-app': 'kcc', cookie: Object.entries(jar).map((c) => c.join('=')).join('; '), ...(body && !rawBody && { 'content-type': 'application/json' }), ...headers }, body: rawBody ? body : body && JSON.stringify(body) });
  for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
  const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf); } catch { /* file */ }
  return { s: r.status, j: json, buf, h: r.headers };
}; f.jar = jar; return f; };
let n = 0;
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000)]);
const profile = { name: 'Rohan Patil', dob: '2002-08-21', gender: 'Male' }, address = { contact: '9876500000', emergency: '9876500001', address: '12 Hill Road, Bandra', city: 'Mumbai', state: 'Maharashtra' };
async function signup(name = 'Rohan Patil') { const c = client(), mobile = '98765' + String(10000 + ++n); const r = await c('POST', '/api/signup', { name, mobile, pw: 'password9' }); assert.equal(r.s, 200, JSON.stringify(r.j)); return Object.assign(c, { me: r.j, mobile }); }
async function withProfile(p = profile) { const c = await signup(p.name); assert.equal((await c('PUT', '/api/me/profile', p)).s, 200); assert.equal((await c('PUT', '/api/me/address', address)).s, 200); assert.equal((await c('PUT', '/api/me/photo', jpeg, { 'content-type': 'image/jpeg' })).s, 200); return c; }
async function doKyc(c, doc) { const r = await c('POST', '/api/me/kyc/start', { consent: true }); assert.equal(r.s, 200, JSON.stringify(r.j)); const ref = [...digi.keys()].at(-1); digi.set(ref, { status: 'AUTHENTICATED', doc }); return (await c('POST', '/api/me/kyc/check')).j; }
let last4 = 1000;
async function verified() { const c = await withProfile(); const me = await doKyc(c, { name: 'Rohan Suresh Patil', dob: '21-08-2002', uid: `xxxxxxxx${++last4}` }); assert.equal(me.kyc.status, 'verified'); assert.equal((await c('PUT', '/api/me/category', { category: 'Bowler' })).s, 200); return c; }
const settle = (id, status, pay) => Object.assign(orders.get(id), { status, tries: [{ payment_status: pay, bank_reference: 'BR' + id.slice(-4), cf_payment_id: '77' }] });
async function hook(orderId, { secret = 'pgsecret', tamper = false } = {}) { const raw = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: orderId, order_amount: 350 } } }), ts = String(Date.now()); return client()('POST', '/api/webhooks/cashfree', Buffer.from(tamper ? raw + ' ' : raw), { 'x-app': '', 'content-type': 'application/json', 'x-webhook-timestamp': ts, 'x-webhook-signature': crypto.createHmac('sha256', secret).update(ts + raw).digest('base64') }); }
async function paid() { const c = await verified(); await c('POST', '/api/me/pay/start'); const id = [...orders.keys()].at(-1); settle(id, 'PAID', 'SUCCESS'); assert.equal((await hook(id)).s, 200); return c; }
async function submitted() { const c = await paid(); const r = await c('POST', '/api/me/submit'); assert.equal(r.j.status, 'submitted'); return Object.assign(c, { me: r.j }); }
let adminClient;
async function admin() {
  if (adminClient) return adminClient;
  const a = client(), r = await a('POST', '/api/admin/setup', { token: process.env.SETUP_TOKEN, email: 'Boss@club.in', pw: 'a long password' }); assert.equal(r.s, 200, JSON.stringify(r.j)); a.key = r.j.key;
  const code = totpAt(a.key, Math.floor(Date.now() / 30000)); assert.equal((await a('POST', '/api/admin/code', { code })).s, 200); a.used = code; return (adminClient = a);
}

test('sign up, unique IDs, duplicates, login', async () => {
  const many = await Promise.all(Array.from({ length: 6 }, () => signup()));
  assert.equal(new Set(many.map((c) => c.me.id)).size, 6); assert.match(many[0].me.id, /^CRK-20\d\d-1\d{3}$/); assert.equal(many[0].me.status, 'draft');
  const dup = await client()('POST', '/api/signup', { name: 'Again', mobile: many[0].mobile, pw: 'password9' }); assert.equal(dup.s, 400); assert.ok(dup.j.fields.mobile);
  const c = client(); assert.ok((await c('POST', '/api/login', { who: many[0].mobile, pw: 'wrong' })).j.fields.pw);
  assert.equal((await c('POST', '/api/login', { who: '+91 ' + many[0].mobile, pw: 'password9' })).j.id, many[0].me.id);
  assert.equal((await client()('GET', '/api/me')).s, 401);
  const [row] = await q('SELECT pw_hash FROM players LIMIT 1'); assert.match(row.pw_hash, /^\$2/);
});
test('login locks after repeated failures; requests from other sites are refused', async () => {
  const c = await signup(), x = client(); let last;
  for (let i = 0; i < 11; i++) last = await x('POST', '/api/login', { who: c.mobile, pw: 'nope' }); assert.equal(last.s, 429);
  assert.equal((await c('POST', '/api/logout', undefined, { 'x-app': '' })).s, 403); assert.equal((await c('GET', '/api/me')).s, 200);
});
test('steps cannot be skipped by calling the API directly', async () => {
  const c = await signup();
  assert.equal((await c('POST', '/api/me/kyc/start', { consent: true })).s, 409); assert.equal((await c('PUT', '/api/me/category', { category: 'Bowler' })).s, 409);
  assert.equal((await c('POST', '/api/me/pay/start')).s, 409); assert.equal((await c('POST', '/api/me/submit')).s, 409);
  assert.equal((await c('POST', '/api/me/pay/test', { result: 'paid' })).s, 404); assert.equal((await c('POST', '/api/me/kyc/test', { result: 'match' })).s, 404);
  assert.ok((await c('PUT', '/api/me/profile', { ...profile, dob: '2002-02-31' })).j.fields.d);
  assert.equal((await c('PUT', '/api/me/photo', Buffer.alloc(3000, 65), { 'content-type': 'image/jpeg' })).s, 400);
});
test('Aadhaar check: mismatch, retry, match, reset on name change, no reuse', async () => {
  const c = await withProfile(); assert.equal((await c('GET', '/api/me')).j.status, 'kycPending'); assert.equal((await c('GET', '/api/me/photo')).h.get('content-type'), 'image/jpeg');
  assert.ok((await c('POST', '/api/me/kyc/start', {})).j.fields.consent);
  let me = await doKyc(c, { name: 'Someone Else', dob: '21-08-2002', uid: 'xxxxxxxx9999' }); assert.equal(me.status, 'kycFailed'); assert.match(me.kyc.reason, /name/);
  me = await doKyc(c, { name: 'Rohan Patil', dob: '22-08-2002', uid: 'xxxxxxxx9999' }); assert.match(me.kyc.reason, /date of birth/);
  me = await doKyc(c, { name: 'Rohan Patil', dob: '21-08-2002', uid: '234567899999' }); assert.equal(me.kyc.masked, 'XXXX-XXXX-9999');
  const dump = JSON.stringify(await q('SELECT * FROM players')) + JSON.stringify(await q('SELECT * FROM audit')); assert.ok(!dump.includes('23456789'), 'full Aadhaar number must never be stored');
  const twin = await withProfile(); assert.match((await doKyc(twin, { name: 'Rohan Patil', dob: '21-08-2002', uid: 'xxxxxxxx9999' })).kyc.reason, /already used/);
  me = (await c('PUT', '/api/me/profile', { ...profile, name: 'New Name' })).j; assert.equal(me.kyc.status, 'none'); assert.equal(me.kyc.masked, '');
  assert.ok(sameName('Patil Rohan', 'ROHAN SURESH PATIL')); assert.ok(!sameName('Rohan', 'Rohan Patil')); assert.ok(!sameName('Rohan Joshi', 'Rohan Patil'));
});
test('payment: fixed amount, forged webhooks, pending, failure, confirmation', async () => {
  const c = await verified(); const s = await c('POST', '/api/me/pay/start', { amount: 1 }); const id = [...orders.keys()].at(-1); assert.equal(s.j.session, 'sess_' + id);
  const sent = hits.findLast((h) => h[1] === '/pg/orders'); assert.equal(sent[2].order_amount, 350); assert.equal(sent[2].order_meta.payment_methods, 'upi'); assert.equal(sent[3]['x-client-id'], 'pgid');
  assert.equal((await c('POST', '/api/me/pay/start')).j.session, 'sess_' + id, 'a second tap reuses the open order');
  assert.equal((await hook(id, { secret: 'guess' })).s, 401); assert.equal((await hook(id, { tamper: true })).s, 401);
  assert.equal((await hook(id)).s, 200); assert.equal((await c('GET', '/api/me')).j.pay.status, 'none', 'a signed webhook alone is not enough: the gateway must agree');
  settle(id, 'ACTIVE', 'PENDING'); assert.equal((await c('POST', '/api/me/pay/check')).j.pay.status, 'pending');
  settle(id, 'ACTIVE', 'FAILED'); assert.equal((await c('POST', '/api/me/pay/check')).j.pay.status, 'failed');
  settle(id, 'PAID', 'SUCCESS'); await Promise.all([hook(id), hook(id), c('POST', '/api/me/pay/check')]);
  const me = (await c('GET', '/api/me')).j; assert.equal(me.pay.status, 'paid'); assert.equal(me.pay.ref, 'BR' + id.slice(-4)); assert.equal(me.notifs.filter((x) => x.title === 'Payment received').length, 1);
  assert.equal((await c('POST', '/api/me/pay/start')).s, 409);
  const w = await verified(); await w('POST', '/api/me/pay/start'); const wid = [...orders.keys()].at(-1); settle(wid, 'PAID', 'SUCCESS'); orders.get(wid).amount = 1; assert.equal((await hook(wid)).s, 500); assert.equal((await w('GET', '/api/me')).j.pay.status, 'none', 'wrong amount is not accepted');
});
test('a late second payment is flagged for refund', async () => {
  const c = await verified(); await c('POST', '/api/me/pay/start'); const a = [...orders.keys()].at(-1); await q('UPDATE payments SET created=created-3600000 WHERE order_id=?', [a]);
  await c('POST', '/api/me/pay/start'); const b = [...orders.keys()].at(-1); assert.notEqual(a, b);
  settle(b, 'PAID', 'SUCCESS'); await hook(b); settle(a, 'PAID', 'SUCCESS'); await hook(a);
  assert.ok((await q(`SELECT text FROM audit WHERE text LIKE 'REFUND NEEDED%'`)).length === 1);
});
test('admin login needs password and a fresh 2FA code', async () => {
  assert.ok((await client()('POST', '/api/admin/setup', { token: 'wrong', email: 'x@y.in', pw: 'a long password' })).j.fields.token);
  const a = await admin(), b = client();
  assert.equal((await b('GET', '/api/admin/players')).s, 401); assert.ok((await b('POST', '/api/admin/login', { email: 'boss@club.in', pw: 'nope' })).j.fields.pw);
  assert.equal((await b('POST', '/api/admin/login', { email: 'boss@club.in', pw: 'a long password' })).s, 200); assert.equal((await b('GET', '/api/admin/players')).s, 401, 'password alone is not enough');
  assert.equal((await b('POST', '/api/admin/code', { code: a.used })).s, 400, 'a code works once');
  assert.equal(totpAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', Math.floor(59 / 30)), '287082', 'RFC 6238 vector');
  const p = await signup(); assert.equal((await p('GET', '/api/admin/overview')).s, 401);
  const [row] = await q('SELECT totp FROM admins'); assert.ok(!row.totp.includes(a.key));
});
test('review: correct, resubmit, approve, undo; players are locked meanwhile', async () => {
  const a = await admin(), c = await submitted(), url = `/api/admin/players/${c.me.id}`;
  assert.equal((await c('PUT', '/api/me/profile', profile)).s, 409); assert.equal((await c('PUT', '/api/me/photo', jpeg, { 'content-type': 'image/jpeg' })).s, 409);
  assert.ok((await a('POST', url + '/decision', { app: 'rejected', note: '' })).j.fields.note);
  assert.equal((await a('POST', url + '/decision', { app: 'correction', note: 'Clearer photo please' })).s, 200);
  let me = (await c('GET', '/api/me')).j; assert.equal(me.status, 'correction'); assert.equal(me.note, 'Clearer photo please'); assert.equal((await a('POST', url + '/decision', { app: 'approved' })).s, 409, 'cannot approve before resubmission');
  assert.equal((await c('PUT', '/api/me/photo', jpeg, { 'content-type': 'image/jpeg' })).s, 200); assert.equal((await c('POST', '/api/me/submit')).j.status, 'submitted'); assert.equal((await a('POST', url + '/undo')).s, 409);
  assert.equal((await a('POST', url + '/decision', { app: 'approved' })).s, 200); assert.equal((await c('GET', '/api/me')).j.status, 'approved');
  assert.equal((await a('POST', url + '/undo')).s, 200); me = (await c('GET', '/api/me')).j; assert.equal(me.status, 'submitted'); assert.ok(!me.notifs.some((x) => x.title === 'Registration approved'));
  assert.equal((await a('POST', url + '/decision', { app: '__proto__' })).s, 400);
});
test('admin lists, filters, contact edit, password reset, exports', async () => {
  const a = await admin(), c = await submitted(), id = c.me.id;
  const by = async (qs) => (await a('GET', '/api/admin/players?' + qs)).j.list.map((p) => p.id);
  assert.deepEqual(await by('q=' + c.mobile), [id]); assert.deepEqual(await by('q=%25'), []); assert.ok((await by('status=submitted&category=Bowler&pay=paid')).includes(id)); assert.ok(!(await by('status=approved')).includes(id)); assert.deepEqual(await by('to=2020-01-01'), []);
  assert.equal((await a('PUT', `/api/admin/players/${id}/contact`, { ...address, city: 'Thane' })).s, 200);
  const { pw } = (await a('POST', `/api/admin/players/${id}/password`)).j; assert.equal((await c('GET', '/api/me')).s, 401, 'old sessions end'); assert.equal((await client()('POST', '/api/login', { who: c.mobile, pw })).j.city, 'Thane');
  await q(`UPDATE players SET name='=HYPERLINK("x")' WHERE code=?`, [id]);
  const csv = (await a('POST', '/api/admin/export', { type: 'csv', filters: {} })).buf.toString(); assert.match(csv, /'=HYPERLINK/); assert.ok(!/XXXX|xxxx/.test(csv));
  assert.equal((await a('POST', '/api/admin/export', { type: 'xlsx', filters: {} })).buf.subarray(0, 2).toString(), 'PK'); assert.equal((await a('POST', '/api/admin/export', { type: 'pdf', filters: {} })).buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok((await a('POST', '/api/admin/export', { type: 'photos', filters: {} })).j.fields.note); assert.equal((await a('POST', '/api/admin/export', { type: 'photos', note: 'ID cards', filters: {} })).s, 200);
  assert.ok((await a('GET', '/api/admin/audit')).j.list.some((x) => x.text.startsWith('Restricted export')));
  const o = (await a('GET', '/api/admin/overview')).j; assert.equal(o.collected % 350, 0); assert.ok(o.collected > 0);
  assert.equal((await a('GET', `/api/admin/players/${id}/photo`)).s, 200); assert.equal((await client()('GET', `/api/admin/players/${id}/photo`)).s, 401); assert.equal((await a('GET', '/api/admin/kyc?s=verified')).s, 200); assert.equal((await a('GET', '/api/admin/payments')).s, 200);
});
