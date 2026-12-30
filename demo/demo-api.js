/* Demo only: stands in for the server. Everything stays in this browser, and nothing here is secure. */
(() => {
  const KEY = 'kcc.demo.v1', memory = {};
  const box = { get(k) { try { return localStorage.getItem(k) ?? memory[k] ?? null; } catch { return memory[k] ?? null; } }, set(k, v) { memory[k] = v; try { localStorage.setItem(k, v); } catch { throw oops(507, 'This phone’s storage is full, so that couldn’t be saved.'); } } };
  const oops = (status, message, fields) => Object.assign(new Error(message), { status, fields });
  const bad = (fields) => oops(400, 'Check the highlighted fields.', fields);
  const hash = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kcc-demo ' + s))), (b) => pad(b.toString(16))).join('');
  const ADMIN = ['admin@kalaniketanclub.in', 'admin123', '654321'], day = 864e5;
  let db;
  const save = () => box.set(KEY, JSON.stringify(db));
  const audit = (who, text) => { db.audit.unshift({ t: Date.now(), who, text }); db.audit.length = Math.min(db.audit.length, 300); };
  const notify = (p, title, body, tone = 'blue') => { p.notifs.unshift({ id: ++db.n, t: Date.now(), title, body, tone, read: false }); return db.n; };

  function status(p) {
    if (p.app !== 'draft') return p.app;
    if (!profileDone(p) || !addressDone(p) || !p.photo) return 'draft';
    if (p.kyc.status === 'failed') return 'kycFailed';
    if (p.kyc.status !== 'verified') return 'kycPending';
    return p.category && p.pay.status !== 'paid' ? 'payment' : 'draft';
  }
  const show = (p) => { const { pw, undo, ...out } = p; return structuredClone({ ...out, status: status(p) }); };
  const blank = (name, mobile, email, pw, created) => ({ id: `CRK-${new Date(created).getFullYear()}-${++db.seq}`, name, mobile, email, pw, created, dob: '', gender: '', contact: mobile, emergency: '', address: '', city: '', state: '', photo: '', category: '', app: 'draft', note: '', submittedAt: null, decidedAt: null, kyc: { status: 'none', masked: '', name: '', at: null, reason: '' }, pay: { status: 'none', ref: '', at: null, amount: FEE }, txns: [], notifs: [] });

  async function seed() {
    db = { players: [], audit: [], seq: 1000, n: 0 };
    const pw = await hash('password123'), shirts = ['#1146B4', '#C8141C', '#1B7F4B', '#8A5A00', '#4B3A9B'];
    const face = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 100"><rect width="80" height="100" fill="#D5E1F5"/><path d="M6 100c0-24 14-34 34-34s34 10 34 34z" fill="${shirts[i % 5]}"/><rect x="33" y="52" width="14" height="20" rx="6" fill="#A66A45"/><ellipse cx="40" cy="42" rx="15" ry="18" fill="#B97A52"/><path d="M23 38c0-15 8-21 17-21s17 6 17 21c-10-5-24-5-34 0z" fill="${shirts[(i + 1) % 5]}"/><path d="M21 38c10-6 28-6 40 1l-2 3c-12-5-26-5-37-1z" fill="#0A1730"/></svg>`);
    const rows = [['Aarav Deshmukh', '9820011201', 'Batsman', 'approved', 24, '2003-04-12', 'Thane', 'Male'], ['Sneha Kulkarni', '9820011202', 'Bowler', 'approved', 22, '2001-09-03', 'Mumbai', 'Female'], ['Imran Shaikh', '9820011203', 'All-rounder', 'approved', 20, '1998-01-27', 'Mumbai', 'Male'], ['Karan Mehta', '9820011205', 'Batsman', 'rejected', 16, '2004-06-30', 'Navi Mumbai', 'Male'], ['Priya Nair', '9820011206', 'All-rounder', 'submitted', 9, '2002-02-18', 'Thane', 'Female'], ['Rohan Patil', '9820112233', 'Batsman', 'submitted', 6, '2002-08-21', 'Mumbai', 'Male'], ['Vikram Yadav', '9820011208', 'Bowler', 'correction', 6, '1999-12-05', 'Kalyan', 'Male'], ['Farhan Khan', '9820011210', 'Wicketkeeper', 'payment', 4, '2003-07-14', 'Mumbai', 'Male'], ['Tejas More', '9820011214', '', 'draft', 1, '', '', '']];
    rows.forEach(([name, mobile, category, stage, ago, dob, city, gender], i) => {
      const t = Date.now() - ago * day, p = blank(name, mobile, '', pw, t), full = stage !== 'draft', paid = full && stage !== 'payment';
      if (full) Object.assign(p, { dob, city, gender, category, emergency: '98200221' + (10 + i), address: `Flat ${i + 3}, Shivaji Nagar`, state: 'Maharashtra', photo: face(i), kyc: { status: 'verified', masked: `XXXX-XXXX-${4310 + i * 7}`, name, at: t, reason: '' } });
      if (paid) { p.pay = { status: 'paid', ref: 'TEST' + (1000 + i), at: t, amount: FEE }; p.txns = [{ ...p.pay }]; p.app = stage; p.submittedAt = t; }
      p.note = { correction: 'Your photo is too dark. Please upload a clear, front-facing one.', rejected: 'This player is already registered under another ID.' }[stage] || '';
      notify(p, 'Account created', `Your Player ID is ${p.id}.`); db.players.push(p);
    });
    audit('Demo', `Added ${rows.length} sample players`); save();
  }
  const boxed = (list, skip = 0) => list.slice(skip, skip + 50);
  const filter = (f) => { const s = (f.q || '').trim().toLowerCase(); return db.players.filter((p) => (!s || [p.id, p.name, p.mobile, p.contact].some((v) => v.toLowerCase().includes(s))) && (!f.status || status(p) === f.status) && (!f.category || p.category === f.category) && (!f.pay || (f.pay === 'pending' ? ['none', 'pending'].includes(p.pay.status) : p.pay.status === f.pay)) && (!f.from || localDay(p.created) >= f.from) && (!f.to || localDay(p.created) <= f.to)).reverse(); };
  const file = (bytes, name, type) => new Response(new Blob([bytes], { type }), { headers: { 'content-disposition': `attachment; filename="${name}"` } });
  const readBlob = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

  api = async (method, path, body = {}) => {
    db = JSON.parse(box.get(KEY)); if (!db) await seed(); // read every time, so another tab's changes show up
    const url = new URL(path, 'https://demo'), args = Object.fromEntries(url.searchParams), at = `${method} ${url.pathname}`, skip = +args.skip || 0;
    const session = JSON.parse(box.get(KEY + '.session') || '{}'), sign = (s) => box.set(KEY + '.session', JSON.stringify({ ...session, ...s }));
    if (at === 'GET /config') return { payTest: true, kycTest: true, sandbox: true, setup: false };
    if (at === 'POST /signup') {
      if (db.players.some((p) => p.mobile === body.mobile)) throw bad({ mobile: 'This number already has an account. Log in instead.' });
      const email = body.email.toLowerCase(); if (email && db.players.some((p) => p.email === email)) throw bad({ email: 'Another account already uses this email.' });
      const p = blank(body.name, body.mobile, email, await hash(body.pw), Date.now()); db.players.push(p); audit(p.id, 'Created an account'); notify(p, 'Account created', `Your Player ID is ${p.id}.`); save(); sign({ player: p.id }); return show(p);
    }
    if (at === 'POST /login') { const who = body.who.toLowerCase(), m = who.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''), h = await hash(body.pw), p = db.players.find((x) => (x.mobile === m || (x.email && x.email === who)) && x.pw === h); if (!p) throw bad({ pw: 'That login and password don’t match. Check both and try again.' }); sign({ player: p.id }); return show(p); }
    if (at === 'POST /logout') { sign({ player: null }); return {}; }
    if (at === 'POST /admin/login') { if (body.email.trim().toLowerCase() !== ADMIN[0] || body.pw !== ADMIN[1]) throw bad({ pw: 'That email and password don’t match. Check both and try again.' }); sign({ half: Date.now() }); return {}; }
    if (at === 'POST /admin/code') { if (!(Date.now() - session.half < 3e5)) throw oops(401, 'That took too long. Log in again.'); if (body.code !== ADMIN[2]) throw bad({ code: 'That code isn’t right.' }); sign({ half: 0, admin: true }); audit(ADMIN[0], 'Logged in with 2FA'); save(); return {}; }
    if (at === 'POST /admin/logout') { sign({ admin: false }); return {}; }

    if (url.pathname.startsWith('/me')) {
      const p = db.players.find((x) => x.id === session.player); if (!p) throw oops(401, 'Log in to continue.');
      const done = () => { save(); return show(p); }, step = at.slice(at.indexOf('/me') + 3);
      if (at === 'GET /me') return show(p);
      if (step === '/seen') { p.notifs.forEach((n) => { n.read = true; }); save(); return {}; }
      if (step === '/password') { if (p.pw !== await hash(body.old)) throw bad({ old: 'That isn’t your current password.' }); p.pw = await hash(body.pw); save(); return {}; }
      if (!isOpen(p)) throw oops(409, 'Your details are locked while the club reviews them.');
      if (step === '/profile') { if (p.name !== body.name || p.dob !== body.dob) p.kyc = { status: 'none', masked: '', name: '', at: null, reason: '' }; Object.assign(p, { name: body.name, dob: body.dob, gender: body.gender }); return done(); }
      if (step === '/address') { Object.assign(p, body, { email: body.email.toLowerCase() }); return done(); }
      if (step === '/photo') { p.photo = await readBlob(body); return done(); }
      const need = { '/kyc/test': 'kyc', '/category': 'category', '/pay/test': 'pay', '/pay/check': 'pay', '/submit': 'review' }[step]; if (!need || !canOpen(p, need)) throw oops(409, 'Finish the earlier steps first.');
      if (step === '/kyc/test') { const ok = body.result === 'match', reason = ok ? '' : `The name on your Aadhaar doesn’t match your profile name, ${p.name}.`; p.kyc = { status: ok ? 'verified' : 'failed', masked: `XXXX-XXXX-${1000 + (+p.id.slice(-4) * 37) % 9000}`, name: ok ? p.name : '', at: Date.now(), reason }; audit(p.id, ok ? 'Aadhaar verified' : 'Aadhaar check failed'); notify(p, ok ? 'Aadhaar verified' : 'Aadhaar check failed', reason || 'Your identity check is complete.', ok ? 'green' : 'red'); return done(); }
      if (step === '/category') { p.category = body.category; return done(); }
      if (step === '/pay/check') return show(p);
      if (step === '/pay/test') {
        const open = p.txns.find((t) => t.status === 'pending'), t = open || { ref: 'TEST' + String(Date.now()).slice(-8), amount: FEE }; if (!open) p.txns.unshift(t);
        Object.assign(t, { status: body.result, at: Date.now() }); p.pay = { ...t }; audit('Payment gateway', `₹${FEE} ${t.status} for ${p.id}, ref ${t.ref}`);
        if (t.status === 'paid') notify(p, 'Payment received', `₹${FEE} confirmed. Reference ${t.ref}.`, 'green'); if (t.status === 'failed') notify(p, 'Payment failed', 'No fee was recorded. You can try again.', 'red'); return done();
      }
      const again = p.app === 'correction'; Object.assign(p, { app: 'submitted', note: '', submittedAt: Date.now(), undo: null }); audit(p.id, again ? 'Resubmitted the application' : 'Submitted the application'); notify(p, again ? 'Application resubmitted' : 'Application submitted', 'The club will review it and update you here.'); return done();
    }

    if (!session.admin) throw oops(401, 'Log in to continue.');
    const count = (fn) => db.players.filter(fn).length, me = ADMIN[0];
    adminCounts = { submitted: count((p) => p.app === 'submitted'), correction: count((p) => p.app === 'correction') }; const counts = adminCounts;
    if (at === 'GET /admin/overview') return { email: me, counts, total: db.players.length, verified: count((p) => p.kyc.status === 'verified'), approved: count((p) => p.app === 'approved'), collected: count((p) => p.pay.status === 'paid') * FEE, categories: Object.keys(CATEGORIES).map((c) => [c, count((p) => p.category === c)]), audit: db.audit.slice(0, 5) };
    if (at === 'GET /admin/audit') return { counts, list: boxed(db.audit, skip) };
    if (at === 'GET /admin/queue') return { counts, list: db.players.filter((p) => p.app === args.s).sort((a, b) => a.submittedAt - b.submittedAt).map(show) };
    if (at === 'GET /admin/players') { const l = filter(args); return { counts, total: l.length, list: boxed(l, skip).map(show) }; }
    if (at === 'GET /admin/payments') return { counts, list: boxed(db.players.flatMap((p) => p.txns.map((t) => ({ id: p.id, name: p.name, ...t }))).filter((t) => !args.s || t.status === args.s).sort((a, b) => b.at - a.at), skip) };
    if (at === 'GET /admin/kyc') return { counts, list: boxed(db.players.filter((p) => !args.s || p.kyc.status === args.s).sort((a, b) => (b.kyc.at || b.created) - (a.kyc.at || a.created)), skip).map(show) };
    if (at === 'POST /admin/export') {
      const X = window.DEMO_EXPORTS, list = filter({ ...body.filters, q: '' }), today = localDay(Date.now());
      if (body.type === 'photos') { const l = list.filter((p) => p.photo); audit(me, `Restricted export: ${l.length} photos. Reason: ${body.note}`); save(); return file(X.zip(l.map((p) => { const i = p.photo.indexOf(','), raw = p.photo.slice(i + 1); return p.photo.slice(0, i).includes('base64') ? [p.id + '.jpg', Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))] : [p.id + '.svg', decodeURIComponent(raw)]; })), `kalaniketan-photos-${today}.zip`, 'application/zip'); }
      const rows = X.exportRows(list.map((p) => ({ code: p.id, name: p.name, dob: p.dob, contact: p.contact, email: p.email, category: p.category, created: p.created, pay_status: p.pay.status, pay_ref: p.pay.ref, kyc_status: p.kyc.status, status: status(p) })));
      const [fn, mime] = { csv: [X.toCsv, 'text/csv'], xlsx: [X.toXlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], pdf: [X.toPdf, 'application/pdf'] }[body.type]; audit(me, `Exported ${list.length} players as ${body.type.toUpperCase()}`); save(); return file(fn(rows, `${list.length} players, exported ${today}`), `kalaniketan-players-${today}.${body.type}`, mime);
    }
    const [, id, what] = /^\/admin\/players\/([^/]+)\/?(\w*)$/.exec(url.pathname) || [], p = db.players.find((x) => x.id === decodeURIComponent(id || '')); if (!p) throw oops(404, 'Player not found.');
    if (!what) return { counts, player: show(p) };
    if (what === 'decision') {
      if (!(body.app === 'approved' ? p.app === 'submitted' : ['submitted', 'correction'].includes(p.app))) throw oops(409, 'This application has changed since you opened it. Check it again.');
      const old = { app: p.app, note: p.note, decidedAt: p.decidedAt }, [title, word, tone] = { approved: ['Registration approved', 'Approved', 'green'], correction: ['Correction needed', 'Asked for a correction from', 'amber'], rejected: ['Application rejected', 'Rejected', 'red'] }[body.app];
      const n = notify(p, title, body.note || 'Welcome to Kalaniketan Cricket Club.', tone); Object.assign(p, { app: body.app, note: body.note, decidedAt: Date.now(), undo: { ...old, n } }); audit(me, `${word} ${p.id}${body.note ? ': ' + body.note : ''}`); save(); return {};
    }
    if (what === 'undo') { if (!p.undo) throw oops(409, 'It’s too late to undo that.'); const { n, ...old } = p.undo; Object.assign(p, old, { undo: null }); p.notifs = p.notifs.filter((x) => x.id !== n); audit(me, `Undid the last decision on ${p.id}`); save(); return {}; }
    if (what === 'contact') { Object.assign(p, body); audit(me, `Updated contact details for ${p.id}`); notify(p, 'Contact details updated', 'The club changed your contact details. Check them in your profile.'); save(); return {}; }
    if (what === 'password') { const pw = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''); p.pw = await hash(pw); audit(me, `Reset the password for ${p.id}`); save(); return { pw }; }
    throw oops(404, 'Not found.');
  };

  /* Inside the Android app, the phone asks where to save each file. */
  if (window.KccApp) download = async (blob, name) => { const url = await readBlob(blob); window.KccApp.save(name, blob.type || 'application/octet-stream', url.slice(url.indexOf(',') + 1)); };

  /* Say plainly that this is a demo, and give the sample logins where they are needed. */
  const note = (page, text) => { const old = pages[page]; pages[page] = Object.assign((...a) => old(...a).replace(/<\/main>(?![\s\S]*<\/main>)/, `<p class="test"><b>Demo.</b> ${text}</p></main>`), old); };
  note('', 'Nothing you enter leaves this phone, and the club won’t receive it.');
  note('signup', 'This account exists only on this phone. It doesn’t register you with the club.');
  note('login', 'Sample player: 9820112233, password password123.');
  note('admin/login', `Sample admin: ${ADMIN[0]}, password ${ADMIN[1]}.`);
  note('admin/code', `The sample code is ${ADMIN[2]}.`);
})();
