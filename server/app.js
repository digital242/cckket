import express from 'express';
import { config, FEE } from './config.js';
import { q, one, tx } from './db.js';
import { Oops, audit, checkPassword, clearLimit, endAllSessions, endSession, hashPassword, limit, newTotpKey, same, seal, session, startSession, useTotp } from './security.js';
import { CATEGORIES, COLS, OPEN, READY, STATUS, check, clean, nextCode, notify, present, self, unique, where } from './players.js';
import { checkPlayer, reconcile, startPayment } from './payments.js';
import { finishKyc, startKyc } from './kyc.js';
import { fake, pay } from './providers.js';
import { exportRows, istDay, toCsv, toPdf, toXlsx, zip } from './exports.js';

const pub = new URL('../public/', import.meta.url).pathname;
const LOCKED = 'Your details are locked while the club reviews them.';

export function createApp() {
  const app = express(), api = express.Router();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': `default-src 'self'; script-src 'self' https://sdk.cashfree.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.cashfree.com; frame-src https://*.cashfree.com; form-action 'self' https://*.cashfree.com; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`,
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...((config.payProvider === 'test' || config.kycProvider === 'test') && { 'X-Robots-Tag': 'noindex' }), ...(config.prod && { 'Strict-Transport-Security': 'max-age=31536000' }),
    });
    next();
  });

  /* Must come before the JSON parser: the signature covers the exact bytes. */
  app.post('/api/webhooks/cashfree', express.raw({ type: () => true, limit: '200kb' }), async (req, res) => {
    const event = Buffer.isBuffer(req.body) ? pay.readWebhook(req.headers, req.body) : null;
    if (!event) return res.status(401).json({ error: 'Bad signature' });
    if (typeof event.orderId === 'string' && event.orderId) await reconcile(event.orderId); // if this throws, the gateway sends it again
    res.json({ ok: true });
  });
  for (const m of ['get', 'post']) { app[m]('/return/pay', (req, res) => res.redirect(303, '/#/back/pay')); app[m]('/return/kyc', (req, res) => res.redirect(303, '/#/back/kyc')); }

  api.use((req, res, next) => { // other sites can't add this header, so they can't act as a logged-in person
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('x-app') !== 'kcc') throw new Oops(403, 'Reload the page and try again.');
    next();
  });
  api.use(express.json({ limit: '20kb' }));
  const player = async (req, res, next) => {
    const s = await session(req, 'player'); if (!s) throw new Oops(401, 'Log in to continue.');
    req.token = s.token; req.p = await one('SELECT * FROM players WHERE id=?', [s.owner]); if (!req.p) throw new Oops(401, 'Log in to continue.'); next();
  };
  const admin = async (req, res, next) => {
    const s = await session(req, 'admin'); if (!s) throw new Oops(401, 'Log in to continue.');
    req.admin = await one('SELECT id, email FROM admins WHERE id=? AND active=1', [s.owner]); if (!req.admin) throw new Oops(401, 'Log in to continue.'); next();
  };
  const sendSelf = async (req, res) => res.json(await self(req.p.id));

  api.get('/health', async (req, res) => { await one('SELECT 1'); res.json({ ok: true }); });
  api.get('/config', (req, res) => res.json({ payTest: config.payProvider === 'test', kycTest: config.kycProvider === 'test', sandbox: !config.cashfree.live, setup: !!config.setupToken }));

  /* ---------- player account ---------- */
  api.post('/signup', async (req, res) => {
    const v = clean(req.body); check(v, ['name', 'mobile', 'email', 'pw']);
    await limit(`signup ${req.ip}`, 100, 60);
    const hash = await hashPassword(v.pw);
    const id = await unique(() => tx(async (c) => {
      const code = await nextCode(c);
      const r = await q('INSERT INTO players (code,name,mobile,contact,email,pw_hash,created) VALUES (?,?,?,?,?,?,?)', [code, v.name, v.mobile, v.mobile, v.email || null, hash, Date.now()], c);
      await audit(code, 'Created an account', c); await notify(r.insertId, 'Account created', `Your Player ID is ${code}.`, 'blue', c);
      return r.insertId;
    }));
    await startSession(res, 'player', id); res.json(await self(id));
  });
  api.post('/login', async (req, res) => {
    const who = String(req.body?.who || '').trim().toLowerCase().slice(0, 190), mobile = who.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''), pw = String(req.body?.pw || '').slice(0, 200);
    await limit(`login ip ${req.ip}`, 200, 15); await limit(`login ${mobile}`, 10, 15);
    const p = await one('SELECT id, pw_hash FROM players WHERE mobile=? OR email=? LIMIT 1', [mobile, who]);
    if (!(await checkPassword(pw, p?.pw_hash))) throw new Oops(400, 'Check the highlighted fields.', { pw: 'That login and password don’t match. Check both and try again.' });
    await clearLimit(`login ${mobile}`); await startSession(res, 'player', p.id); res.json(await self(p.id));
  });
  api.post('/logout', async (req, res) => { await endSession(req, res, 'player'); res.json({}); });
  api.get('/me', player, sendSelf);
  api.post('/me/password', player, async (req, res) => {
    await limit(`pw ${req.p.id}`, 10, 15);
    if (!(await checkPassword(String(req.body?.old || ''), req.p.pw_hash))) throw new Oops(400, 'Check the highlighted fields.', { old: 'That isn’t your current password.' });
    const v = clean(req.body); check(v, ['pw']);
    await q('UPDATE players SET pw_hash=? WHERE id=?', [await hashPassword(v.pw), req.p.id]); await endAllSessions('player', req.p.id, req.token); res.json({});
  });

  /* ---------- registration steps, each allowed only when the ones before it are done ---------- */
  const change = async (req, set, args, ready = '1=1') => { const r = await unique(() => q(`UPDATE players SET ${set} WHERE id=? AND ${OPEN} AND ${ready}`, [...args, req.p.id])); if (!r.affectedRows) throw new Oops(409, ['draft', 'correction'].includes(req.p.app) ? 'Finish the earlier steps first.' : LOCKED); };
  api.put('/me/profile', player, async (req, res) => {
    const v = clean(req.body); check(v, ['name', 'd', 'gender']);
    const again = req.p.kyc_status !== 'none' && (req.p.name !== v.name || req.p.dob !== v.dob);
    await change(req, `name=?, dob=?, gender=?${again ? `, kyc_status='none', kyc_ref=NULL, kyc_last4=NULL, kyc_name=NULL, kyc_at=NULL, kyc_reason=NULL` : ''}`, [v.name, v.dob, v.gender]);
    await sendSelf(req, res);
  });
  const ADDRESS = ['contact', 'email', 'emergency', 'address', 'city', 'state'];
  api.put('/me/address', player, async (req, res) => { const v = clean(req.body); check(v, ADDRESS); await change(req, 'contact=?, email=?, emergency=?, address=?, city=?, state=?', [v.contact, v.email || null, v.emergency, v.address, v.city, v.state]); await sendSelf(req, res); });
  api.put('/me/photo', player, express.raw({ type: 'image/jpeg', limit: '600kb' }), async (req, res) => {
    const b = req.body; if (!Buffer.isBuffer(b) || b.length < 1000 || b.readUIntBE(0, 3) !== 0xffd8ff) throw new Oops(400, 'That file couldn’t be opened. Choose a JPG or PNG photo.');
    await tx(async (c) => { const r = await q(`UPDATE players SET photo_v=photo_v+1 WHERE id=? AND ${OPEN}`, [req.p.id], c); if (!r.affectedRows) throw new Oops(409, LOCKED); await q('REPLACE INTO photos VALUES (?,?)', [req.p.id, b], c); });
    await sendSelf(req, res);
  });
  const sendPhoto = async (res, id) => { const r = await one('SELECT data FROM photos WHERE player_id=?', [id]); if (!r) throw new Oops(404, 'No photo yet.'); res.set('Cache-Control', 'private, max-age=86400').type('jpeg').send(r.data); };
  api.get('/me/photo', player, (req, res) => sendPhoto(res, req.p.id));
  api.post('/me/kyc/start', player, async (req, res) => {
    if (req.body?.consent !== true) throw new Oops(400, 'Check the highlighted fields.', { consent: 'Tick the box so we can run the check.' });
    if (config.kycProvider !== 'test') await limit(`kyc ${req.p.id}`, 6, 1440, 'You’ve tried 6 times today. Try again tomorrow, or ask the club for help.');
    res.json({ url: (await startKyc(req.p)).url });
  });
  api.post('/me/kyc/check', player, async (req, res) => { await limit(`kyc check ${req.p.id}`, 60, 10); await finishKyc(req.p); await sendSelf(req, res); });
  api.put('/me/category', player, async (req, res) => { const v = clean(req.body); check(v, ['category']); await change(req, 'category=?', [v.category], READY.kyc); await sendSelf(req, res); });
  const gateway = async (work) => { try { return await work(); } catch (e) { if (e instanceof Oops) throw e; console.error('gateway', e.message); throw new Oops(502, 'We couldn’t reach the payment service. If you’ve paid, your money is safe. Check again in a minute.'); } };
  api.post('/me/pay/start', player, async (req, res) => { await limit(`pay ${req.p.id}`, 20, 60); const r = await gateway(() => startPayment(req.p)); res.json({ paid: !!r.paid, session: r.session }); });
  api.post('/me/pay/check', player, async (req, res) => { await limit(`pay check ${req.p.id}`, 90, 10); await gateway(() => checkPlayer(req.p.id)); await sendSelf(req, res); });
  api.post('/me/submit', player, async (req, res) => {
    const again = req.p.app === 'correction';
    const r = await q(`UPDATE players SET app='submitted', note='', submitted=?, last_decision=NULL WHERE id=? AND ${OPEN} AND ${READY.all}`, [Date.now(), req.p.id]);
    if (!r.affectedRows) throw new Oops(409, 'Finish every step before you submit.');
    await audit(req.p.code, again ? 'Resubmitted the application' : 'Submitted the application');
    await notify(req.p.id, again ? 'Application resubmitted' : 'Application submitted', 'The club will review it and update you here.');
    await sendSelf(req, res);
  });
  api.post('/me/seen', player, async (req, res) => { await q('UPDATE notifications SET seen=1 WHERE player_id=? AND id<=?', [req.p.id, +req.body?.upTo || 0]); res.json({}); });

  /* Fake results, only while the matching provider is "test". */
  if (config.payProvider === 'test') api.post('/me/pay/test', player, async (req, res) => {
    const r = ['paid', 'pending', 'failed'].includes(req.body?.result) ? req.body.result : 'failed', o = await startPayment(req.p);
    if (o.orderId) { fake(o.orderId, r); await reconcile(o.orderId); } await sendSelf(req, res);
  });
  if (config.kycProvider === 'test') api.post('/me/kyc/test', player, async (req, res) => {
    const ok = req.body?.result === 'match', { ref } = await startKyc(req.p);
    fake(ref, { state: 'done', name: ok ? req.p.name : 'Someone Else', dob: req.p.dob, last4: String(1000 + (req.p.id * 37) % 9000) });
    await finishKyc(await one('SELECT * FROM players WHERE id=?', [req.p.id])); await sendSelf(req, res);
  });

  /* ---------- admin login ---------- */
  api.post('/admin/setup', async (req, res) => {
    await limit(`setup ${req.ip}`, 10, 60);
    if (!config.setupToken || !same(req.body?.token, config.setupToken)) throw new Oops(400, 'Check the highlighted fields.', { token: 'That setup key isn’t right, or setup is switched off.' });
    const v = clean(req.body), errors = {}; if (!v.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errors.email = 'Enter an email address.'; if (v.pw.length < 12 || Buffer.byteLength(v.pw) > 72) errors.pw = 'Use 12 to 72 characters.';
    if (Object.keys(errors).length) throw new Oops(400, 'Check the highlighted fields.', errors);
    const key = newTotpKey(), hash = await hashPassword(v.pw);
    // Not active until the first code is confirmed. For an existing admin this replaces the password and key.
    await q('INSERT INTO admins (email,pw_hash,totp,created) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE pw_hash=VALUES(pw_hash), totp=VALUES(totp), totp_step=0, active=0', [v.email, hash, seal(key), Date.now()]);
    const a = await one('SELECT id FROM admins WHERE email=?', [v.email]); await endAllSessions('admin', a.id); await endAllSessions('code', a.id);
    await audit(v.email, 'Admin account set up with the setup key'); await startSession(res, 'code', a.id);
    res.json({ key, link: `otpauth://totp/${encodeURIComponent('Kalaniketan CC:' + v.email)}?secret=${key}&issuer=${encodeURIComponent('Kalaniketan CC')}` });
  });
  api.post('/admin/login', async (req, res) => {
    const v = clean(req.body); await limit(`admin ip ${req.ip}`, 20, 15); await limit(`admin ${v.email}`, 10, 15);
    const a = await one('SELECT id, pw_hash FROM admins WHERE email=? AND active=1', [v.email]);
    if (!(await checkPassword(v.pw, a?.pw_hash))) { await audit('Admin login', `Wrong email or password for ${v.email || 'no email'}`); throw new Oops(400, 'Check the highlighted fields.', { pw: 'That email and password don’t match. Check both and try again.' }); }
    await startSession(res, 'code', a.id); res.json({});
  });
  api.post('/admin/code', async (req, res) => {
    const s = await session(req, 'code'); if (!s) throw new Oops(401, 'That took too long. Log in again.');
    await limit(`code ${s.owner}`, 6, 15); const a = await one('SELECT * FROM admins WHERE id=?', [s.owner]);
    if (!(await useTotp(a, String(req.body?.code || '')))) throw new Oops(400, 'Check the highlighted fields.', { code: 'That code isn’t right, or was already used. Wait for the next one in your app.' });
    await q('UPDATE admins SET active=1 WHERE id=?', [a.id]); await endSession(req, res, 'code'); await clearLimit(`code ${a.id}`); await clearLimit(`admin ${a.email}`);
    await startSession(res, 'admin', a.id); await audit(a.email, 'Logged in with 2FA'); res.json({ email: a.email });
  });
  api.post('/admin/logout', async (req, res) => { await endSession(req, res, 'admin'); res.json({}); });

  /* ---------- admin ---------- */
  const adm = express.Router(); adm.use(admin);
  const PHOTO = (r) => `/api/admin/players/${r.code}/photo`, show = (r) => present(r, PHOTO(r));
  const find = async (code) => { const r = await one(`SELECT ${COLS} FROM players p WHERE p.code=?`, [String(code)]); if (!r) throw new Oops(404, 'Player not found.'); return r; };
  const counts = () => one(`SELECT COALESCE(SUM(app='submitted'),0)+0 AS submitted, COALESCE(SUM(app='correction'),0)+0 AS correction FROM players`).then((c) => ({ submitted: +c.submitted, correction: +c.correction }));
  adm.get('/overview', async (req, res) => {
    const k = await one(`SELECT COUNT(*) AS total, COALESCE(SUM(kyc_status='verified'),0) AS verified, COALESCE(SUM(app='approved'),0) AS approved FROM players`);
    const money = await one(`SELECT COALESCE(SUM(amount),0) AS sum FROM payments WHERE status='paid'`), cats = await q(`SELECT category, COUNT(*) AS n FROM players WHERE category<>'' GROUP BY category`);
    res.json({ email: req.admin.email, counts: await counts(), total: k.total, verified: +k.verified, approved: +k.approved, collected: +money.sum, categories: CATEGORIES.map((c) => [c, cats.find((x) => x.category === c)?.n || 0]), audit: await q('SELECT t, who, text FROM audit ORDER BY id DESC LIMIT 5') });
  });
  const page = (req) => Math.max(0, Math.min(1e5, parseInt(req.query.skip, 10) || 0));
  adm.get('/audit', async (req, res) => res.json({ counts: await counts(), list: await q('SELECT t, who, text FROM audit ORDER BY id DESC LIMIT 50 OFFSET ?', [page(req)]) }));
  adm.get('/queue', async (req, res) => { const s = req.query.s === 'correction' ? 'correction' : 'submitted'; res.json({ counts: await counts(), list: (await q(`SELECT ${COLS} FROM players p WHERE app=? ORDER BY submitted LIMIT 50`, [s])).map(show) }); });
  adm.get('/players', async (req, res) => { const [w, a] = where(req.query); res.json({ counts: await counts(), total: (await one(`SELECT COUNT(*) AS n FROM players p WHERE ${w}`, a)).n, list: (await q(`SELECT ${COLS} FROM players p WHERE ${w} ORDER BY p.id DESC LIMIT 50 OFFSET ?`, [...a, page(req)])).map(show) }); });
  adm.get('/players/:code', async (req, res) => res.json({ counts: await counts(), player: show(await find(req.params.code)) }));
  adm.get('/players/:code/photo', async (req, res) => sendPhoto(res, (await find(req.params.code)).id));

  const DECISION = { approved: ['Registration approved', 'Approved', 'green'], correction: ['Correction needed', 'Asked for a correction from', 'amber'], rejected: ['Application rejected', 'Rejected', 'red'] };
  adm.post('/players/:code/decision', async (req, res) => {
    const to = req.body?.app, v = clean(req.body); if (!Object.hasOwn(DECISION, to)) throw new Oops(400, 'Unknown decision.'); if (to !== 'approved') check(v, ['note']);
    const note = to === 'approved' ? '' : v.note, [title, word, tone] = DECISION[to];
    await tx(async (c) => {
      const p = await one(`SELECT * FROM players WHERE code=? FOR UPDATE`, [req.params.code], c);
      // Approving needs a fully verified, paid, submitted application, whatever the screen showed.
      const ok = p && (to === 'approved' ? p.app === 'submitted' && p.kyc_status === 'verified' && p.pay_status === 'paid' : ['submitted', 'correction'].includes(p.app));
      if (!ok) throw new Oops(409, 'This application has changed since you opened it. Check it again.');
      const n = await notify(p.id, title, note || 'Welcome to Kalaniketan Cricket Club.', tone, c);
      await q('UPDATE players SET app=?, note=?, decided=?, last_decision=? WHERE id=?', [to, note, Date.now(), JSON.stringify({ app: p.app, note: p.note, decided: p.decided, n, by: req.admin.id, t: Date.now() }), p.id], c);
      await audit(req.admin.email, `${word} ${p.code}${note ? ': ' + note : ''}`, c);
    });
    res.json({});
  });
  adm.post('/players/:code/undo', async (req, res) => {
    await tx(async (c) => {
      const p = await one('SELECT * FROM players WHERE code=? FOR UPDATE', [req.params.code], c), u = p?.last_decision && JSON.parse(p.last_decision);
      if (!u || u.by !== req.admin.id || Date.now() - u.t > 60e3) throw new Oops(409, 'It’s too late to undo that.');
      await q('UPDATE players SET app=?, note=?, decided=?, last_decision=NULL WHERE id=?', [u.app, u.note, u.decided, p.id], c); await q('DELETE FROM notifications WHERE id=?', [u.n], c); await audit(req.admin.email, `Undid the last decision on ${p.code}`, c);
    });
    res.json({});
  });
  adm.put('/players/:code/contact', async (req, res) => {
    const p = await find(req.params.code), v = clean(req.body); check(v, ADDRESS);
    await unique(() => q('UPDATE players SET contact=?, email=?, emergency=?, address=?, city=?, state=? WHERE id=?', [v.contact, v.email || null, v.emergency, v.address, v.city, v.state, p.id]));
    await audit(req.admin.email, `Updated contact details for ${p.code}`); await notify(p.id, 'Contact details updated', 'The club changed your contact details. Check them in your profile.'); res.json({});
  });
  adm.post('/players/:code/password', async (req, res) => {
    const p = await find(req.params.code), pw = newTotpKey().slice(0, 10).toLowerCase();
    await q('UPDATE players SET pw_hash=? WHERE id=?', [await hashPassword(pw), p.id]); await endAllSessions('player', p.id); await clearLimit(`login ${p.mobile}`);
    await audit(req.admin.email, `Reset the password for ${p.code}`); await notify(p.id, 'Password reset', 'The club reset your password. Change it in your profile.', 'amber'); res.json({ pw });
  });
  adm.get('/payments', async (req, res) => { const s = ['paid', 'pending', 'failed'].includes(req.query.s) ? req.query.s : ''; res.json({ counts: await counts(), list: await q(`SELECT p.code AS id, p.name, x.status, x.ref, x.updated AS at FROM payments x JOIN players p ON p.id=x.player_id WHERE ${s ? 'x.status=?' : `x.status<>'created'`} ORDER BY x.updated DESC LIMIT 50 OFFSET ?`, [...(s ? [s] : []), page(req)]) }); });
  adm.get('/kyc', async (req, res) => { const s = ['none', 'pending', 'failed', 'verified'].includes(req.query.s) ? req.query.s : ''; res.json({ counts: await counts(), list: (await q(`SELECT ${COLS} FROM players p ${s ? 'WHERE p.kyc_status=?' : ''} ORDER BY COALESCE(p.kyc_at, p.created) DESC LIMIT 50 OFFSET ?`, [...(s ? [s] : []), page(req)])).map(show) }); });

  const filterText = (f) => [STATUS[f.status], f.category, f.pay && `payment ${f.pay}`, f.from && `from ${f.from}`, f.to && `to ${f.to}`].filter(Boolean).join(', ').slice(0, 200);
  adm.post('/export', async (req, res) => {
    const f = req.body?.filters || {}, type = req.body?.type, [w, a] = where({ ...f, q: '' }), by = filterText(f), today = istDay(Date.now());
    if (type === 'photos') {
      const v = clean(req.body); check(v, ['note']);
      const list = await q(`SELECT p.code, x.data FROM players p JOIN photos x ON x.player_id=p.id WHERE ${w} ORDER BY p.id LIMIT 1000`, a);
      await audit(req.admin.email, `Restricted export: ${list.length} photos${by ? ` (${by})` : ''}. Reason: ${v.note}`);
      return res.attachment(`kalaniketan-photos-${today}.zip`).send(zip(list.map((x) => [x.code + '.jpg', x.data])));
    }
    const make = { csv: toCsv, xlsx: toXlsx, pdf: toPdf }; if (!Object.hasOwn(make, type)) throw new Oops(400, 'Unknown file type.');
    const list = await q(`SELECT ${COLS} FROM players p WHERE ${w} ORDER BY p.id DESC`, a);
    const file = make[type](exportRows(list), `${list.length} players, exported ${today}${by ? '. ' + by : ''}`);
    await audit(req.admin.email, `Exported ${list.length} players as ${type.toUpperCase()}${by ? ` (${by})` : ''}`);
    res.attachment(`kalaniketan-players-${today}.${type}`).send(file);
  });
  api.use('/admin', adm);

  api.use(() => { throw new Oops(404, 'Not found.'); });
  app.use('/api', api);
  app.use(express.static(pub, { setHeaders: (res, path) => res.set('Cache-Control', /\.(woff2|png)$/.test(path) ? 'public, max-age=604800' : 'no-cache') }));
  app.use((req, res) => res.status(404).type('text').send('Not found'));
  app.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    if (e instanceof Oops) return res.status(e.status).json({ error: e.message, fields: e.fields });
    if (e.status >= 400 && e.status < 500) return res.status(e.status).json({ error: e.status === 413 ? 'That file is too large.' : 'That request couldn’t be read.' });
    console.error(req.method, req.path, e.stack || e.message);
    res.status(500).json({ error: 'Something went wrong on our side. Try again in a minute.' });
  });
  return app;
}
