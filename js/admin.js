/* Admin side. */
let reviewTab = 'submitted', moneyTab = 'pay', moneyFilter = '', filters = {}, tries = 0;
const adminGuard = (view) => (...a) => { if (!session.admin) { go('admin/login', true); return ''; } return view(...a); };
const queue = (s) => db.players.filter((p) => p.app === s).sort((a, b) => a.submittedAt - b.submittedAt);
const adminPage = (now, title, body, back) => `${topBar(title, back)}<main class="pad tabbed">${body}</main>${tabs([['admin', 'chart', 'Overview'], ['admin/review', 'list', 'Review', queue('submitted').length], ['admin/players', 'user', 'Players'], ['admin/payments', 'shield', 'Checks'], ['admin/export', 'down', 'Export']], now)}`;

pages['admin/login'] = () => `${topBar('Admin login', '')}<main class="pad"><form data-form="adminLogin" novalidate>
  ${field('email', 'Email', { type: 'email', value: TEST.admin[0], attrs: 'autocomplete="username"' })}
  ${field('pw', 'Password', { type: 'password', attrs: 'autocomplete="current-password"' })}
  <button class="btn">Continue</button></form>${testNote(`The sample password is ${TEST.admin[1]}.`)}</main>`;
forms.adminLogin = (f) => {
  const v = formData(f), ok = v.email.toLowerCase() === TEST.admin[0] && v.pw === TEST.admin[1];
  if (!showErrors(f, { pw: ok ? '' : 'That email and password don’t match. Check both and try again.' })) return;
  session.half = Date.now(); saveSession(); tries = 0; go('admin/code');
};
pages['admin/code'] = () => {
  if (!session.half || Date.now() - session.half > 3e5) { go('admin/login', true); return ''; }
  return `${topBar('Enter your code', 'admin/login')}<main class="pad"><form data-form="adminCode" novalidate>
  ${field('code', '6-digit code', { hint: 'From your authenticator app', attrs: 'inputmode="numeric" maxlength="6" autocomplete="one-time-code" data-digits class="code"' })}
  <button class="btn">Log in</button></form>${testNote(`The sample code is ${TEST.code}.`)}</main>`;
};
forms.adminCode = (f) => {
  if (!showErrors(f, { code: formData(f).code === TEST.code ? '' : 'That code isn’t right. Check your app for the latest one.' })) { if (++tries >= 5) { session.half = 0; saveSession(); toast('Too many wrong codes. Log in again.'); go('admin/login', true); } return; }
  session.half = 0; session.admin = true; saveSession(); audit('Admin', 'Logged in with 2FA'); save(); go('admin', true);
};
act.adminLogout = () => { session.admin = false; saveSession(); audit('Admin', 'Logged out'); save(); go('', true); };

const logList = (list) => `<ul class="log">${list.map((a) => `<li><p>${esc(a.text)}</p><span>${esc(a.who)}, ${fmtTime(a.t)}</span></li>`).join('')}</ul>`;
pages.admin = adminGuard(() => {
  const P = db.players, n = (fn) => P.filter(fn).length, waiting = queue('submitted').length, paid = n((p) => p.pay.status === 'paid');
  const cats = Object.keys(CATEGORIES).map((c) => [c, n((p) => p.category === c)]), max = Math.max(1, ...cats.map((c) => c[1]));
  return adminPage('admin', 'Overview', `
    <section class="lead-stat"><h2>${waiting ? `${waiting} ${waiting === 1 ? 'player is' : 'players are'} waiting for review` : 'No one is waiting for review'}</h2>${waiting ? link('Start reviewing', '#/admin/review') : '<p>New applications will show up here.</p>'}</section>
    <dl class="kpi"><div><dt>Registered</dt><dd>${P.length}</dd></div><div><dt>e-KYC verified</dt><dd>${n((p) => p.kyc.status === 'verified')}</dd></div><div><dt>Approved</dt><dd>${n((p) => p.app === 'approved')}</dd></div><div><dt>UPI fees collected</dt><dd>₹${(paid * FEE).toLocaleString('en-IN')}</dd></div></dl>
    <h2>Players by category</h2><ul class="bars">${cats.map(([c, k]) => `<li><a href="#/admin/players" data-act="byCategory" data-v="${c}"><span>${c}</span><b>${k}</b><i style="width:${k / max * 100}%"></i></a></li>`).join('')}</ul>
    <h2>Recent activity</h2>${logList(db.audit.slice(0, 5))}${link('See the full audit log', '#/admin/log', 'line')}${btn('Log out', 'data-act="adminLogout"', 'plain')}`);
});
act.byCategory = (el) => { filters = { category: el.dataset.v }; };
pages['admin/log'] = adminGuard(() => adminPage('', 'Audit log', logList(db.audit), 'admin'));

const seg = (action, options, now) => `<div class="seg" role="group">${options.map(([v, l]) => `<button type="button" data-act="${action}" data-v="${v}" aria-pressed="${v === now}">${l}</button>`).join('')}</div>`;
pages['admin/review'] = adminGuard(() => {
  const list = queue(reviewTab);
  return adminPage('admin/review', 'Review', `${seg('reviewTab', [['submitted', `Under review (${queue('submitted').length})`], ['correction', `Correction (${queue('correction').length})`]], reviewTab)}
    ${list.map((p) => `<article class="case"><a href="#/admin/player/${p.id}">${photoOf(p, 'face')}<div><h2>${esc(p.name)}</h2><p>${p.category}, age ${ageOf(p.dob)}, ${esc(p.city)}</p><p>${p.id}</p></div>${icon('next')}</a>
      <p class="checks"><span>${icon('check')}Aadhaar verified</span><span>${icon('check')}₹${FEE} paid</span></p>
      ${p.app === 'correction' ? `<p class="asked">You asked: ${esc(p.note)}</p>` : ''}${decideButtons(p)}</article>`).join('') || empty(reviewTab === 'submitted' ? 'All caught up' : 'No open corrections', reviewTab === 'submitted' ? 'New applications will appear here as players submit them.' : 'Players you ask for a correction are listed here until they resubmit.')}`);
});
act.reviewTab = (el) => { reviewTab = el.dataset.v; render(true); };
const decideButtons = (p) => `<div class="decide">${p.app === 'submitted' ? btn('Approve', `data-act="approve" data-id="${p.id}"`, 'green') + btn('Correction', `data-act="ask" data-id="${p.id}"`, 'line') : btn('Edit request', `data-act="ask" data-id="${p.id}"`, 'line')}${btn('Reject', `data-act="reject" data-id="${p.id}"`, 'line danger')}</div>`;
act.approve = (el) => { const p = byId(el.dataset.id); if (p.app !== 'submitted') return render(); const undo = decide(p, 'approved'); toast(`Approved ${p.name}`, undo); render(true); };
const reasonSheet = (p, kind, title, hint, quick, label) => openSheet(title, `<form data-form="${kind}" data-id="${p.id}" novalidate>${field('note', kind === 'ask' ? 'What should they fix?' : 'Reason', { area: true, hint, value: kind === 'ask' && p.app === 'correction' ? p.note : '' })}
  <div class="quick">${quick.map((q) => `<button type="button" data-act="quick">${q}</button>`).join('')}</div><button class="btn ${kind === 'reject' ? 'red' : ''}">${label}</button></form>`);
act.ask = (el) => reasonSheet(byId(el.dataset.id), 'ask', 'Ask for a correction', 'The player sees this message exactly as you write it.', ['Please upload a clearer, front-facing photo.', 'Please add your full address with area and landmark.', 'Please check your emergency contact number.'], 'Send request');
act.reject = (el) => reasonSheet(byId(el.dataset.id), 'reject', 'Reject application', 'The player sees this reason exactly as you write it.', ['This player is already registered under another ID.', 'The photo does not match the applicant.'], 'Reject application');
act.quick = (el) => { const t = $('#sheet textarea'); t.value = el.textContent; t.dispatchEvent(new Event('input', { bubbles: true })); };
const decideForm = (app, done) => (f) => {
  const p = byId(f.dataset.id), { note } = formData(f);
  if (!showErrors(f, { note: note.length >= 5 ? '' : 'Write a short message for the player.' })) return;
  closeSheet(); if (!['submitted', 'correction'].includes(p.app)) return render();
  toast(`${done} ${p.name}`, decide(p, app, note)); render(true);
};
forms.ask = decideForm('correction', 'Request sent to'); forms.reject = decideForm('rejected', 'Rejected');

/* ---------- players ---------- */
const FILTERS = { status: Object.entries(STATUS).map(([k, v]) => [k, v[0]]), category: Object.keys(CATEGORIES).map((c) => [c, c]), pay: [['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']] };
const activeFilters = () => ['status', 'category', 'pay', 'from', 'to'].filter((k) => filters[k]);
const filterLabel = (k) => k === 'from' ? 'From ' + fmtYmd(filters.from) : k === 'to' ? 'To ' + fmtYmd(filters.to) : (k === 'pay' ? 'Payment: ' : '') + FILTERS[k].find(([v]) => v === filters[k])[1];
const filterBar = () => `<div class="filterbar">${btn(icon('filter') + 'Filter', 'data-act="filterSheet"', 'line small')}${activeFilters().map((k) => `<button type="button" class="on" data-act="unfilter" data-v="${k}" aria-label="Remove filter ${filterLabel(k)}">${filterLabel(k)}${icon('close')}</button>`).join('')}</div>`;
const personRow = (p) => `<li><a href="#/admin/player/${p.id}">${photoOf(p, 'face')}<div><b>${esc(p.name)}</b><p>${p.id}${p.category ? ', ' + p.category : ''}</p>${chip(STATUS[statusOf(p)])}</div>${icon('next')}</a></li>`;
const playerList = () => { const l = filterPlayers(filters); return `<p class="count">${l.length} ${l.length === 1 ? 'player' : 'players'}</p>${l.length ? `<ul class="people">${l.map(personRow).join('')}</ul>` : empty('No players match', 'Try another name or number, or remove a filter.')}`; };
pages['admin/players'] = adminGuard(() => adminPage('admin/players', 'Players', `<div class="search">${icon('search')}<input type="search" data-search aria-label="Search players" placeholder="Name, mobile or Player ID" value="${esc(filters.q)}" enterkeyhint="search"></div>${filterBar()}<div id="list">${playerList()}</div>`));
act.filterSheet = () => openSheet('Filter players', `<form data-form="filter">${[['status', 'Application status'], ['category', 'Category'], ['pay', 'Payment']].map(([k, l]) => `<div class="field"><label for="x-${k}">${l}</label><div class="wrap"><select id="x-${k}" name="${k}"><option value="">Any</option>${FILTERS[k].map(([v, t]) => `<option value="${v}" ${filters[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>`).join('')}
  <div class="two">${[['from', 'Registered from'], ['to', 'Registered to']].map(([k, l]) => `<div class="field"><label for="x-${k}">${l}</label><div class="wrap"><input type="date" id="x-${k}" name="${k}" value="${filters[k] || ''}"></div></div>`).join('')}</div>
  <button class="btn">Apply filters</button>${btn('Clear filters', 'data-act="clearFilters"', 'plain')}</form>`);
forms.filter = (f) => { const v = formData(f); if (v.from && v.to && v.from > v.to) [v.from, v.to] = [v.to, v.from]; filters = { ...v, q: filters.q }; closeSheet(); render(true); };
act.clearFilters = () => { filters = { q: filters.q }; closeSheet(); render(true); };
act.unfilter = (el) => { delete filters[el.dataset.v]; render(true); };

pages['admin/player'] = adminGuard((id) => {
  const p = byId(id); if (!p) return adminPage('', 'Player', empty('Player not found', 'Go back to the list and try again.'), 'admin/players');
  const can = ['submitted', 'correction'].includes(p.app);
  return adminPage('', esc(p.name), `<div class="who big">${photoOf(p, 'face')}<div><p>${p.id}</p>${chip(STATUS[statusOf(p)])}<p>${p.category || 'No category yet'}</p><a class="call" href="tel:+91${p.contact}">Call ${p.contact}</a></div></div>
    ${p.note ? `<div class="note ${p.app === 'rejected' ? 'red' : 'amber'}"><b>${p.app === 'rejected' ? 'Reason for rejection' : 'Correction asked for'}</b><p>${esc(p.note)}</p></div>` : ''}
    <h2>Details</h2>${profileRows(p)}${btn('Edit contact details', `data-act="editContact" data-id="${p.id}"`, 'line')}
    <h2>Aadhaar check</h2>${rows([['Status', chip(KYC[p.kyc.status])], p.kyc.masked && ['Aadhaar', p.kyc.masked], p.kyc.at && ['Checked on', fmtTime(p.kyc.at)], p.kyc.reason && ['Reason', esc(p.kyc.reason)]])}
    <h2>Payment</h2>${rows([['Status', chip(PAY[p.pay.status])], ...(p.pay.ref ? [['Amount', `₹${FEE}`], ['Reference', p.pay.ref], ['Time', fmtTime(p.pay.at)]] : [])])}
    ${can ? `<div class="dock lift">${decideButtons(p)}</div>` : ''}`, 'admin/players');
});
act.editContact = (el) => { const p = byId(el.dataset.id); openSheet('Edit contact details', `<form data-form="contact" data-id="${p.id}" novalidate>${mobileField('contact', 'Contact number', p.contact)}${field('email', 'Email', { type: 'email', optional: true, value: p.email })}${mobileField('emergency', 'Emergency contact number', p.emergency)}${field('address', 'Home address', { area: true, value: p.address })}${field('city', 'City', { value: p.city })}${field('state', 'State', { options: STATES, value: p.state })}<button class="btn">Save changes</button></form>`); };
forms.contact = (f) => { const p = byId(f.dataset.id), v = formData(f); if (!showErrors(f, addressErrors(p, v))) return; Object.assign(p, v, { email: v.email.toLowerCase() }); audit('Admin', `Updated contact details for ${p.id}`); notify(p, 'Contact details updated', 'The club changed your contact details. Check them in your profile.'); save(); closeSheet(); toast('Changes saved'); render(true); };

/* ---------- e-KYC and payments ---------- */
pages['admin/payments'] = adminGuard(() => {
  const pay = moneyTab === 'pay';
  const opts = pay ? [['', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']] : [['', 'All'], ['verified', 'Verified'], ['none', 'Not started'], ['failed', 'Failed']];
  const items = pay ? db.players.flatMap((p) => p.txns.map((t) => ({ p, at: t.at, s: t.status, chip: PAY[t.status], a: `₹${FEE}, ref ${t.ref}` }))) : db.players.map((p) => ({ p, at: p.kyc.at || p.created, s: p.kyc.status, chip: KYC[p.kyc.status], a: p.kyc.masked || 'No Aadhaar entered' }));
  const list = items.filter((x) => !moneyFilter || x.s === moneyFilter).sort((a, b) => b.at - a.at);
  return adminPage('admin/payments', 'Checks', `${seg('moneyTab', [['pay', 'Payments'], ['kyc', 'Aadhaar']], moneyTab)}<div class="filterbar">${opts.map(([v, l]) => `<button type="button" class="${v === moneyFilter ? 'on' : ''}" aria-pressed="${v === moneyFilter}" data-act="moneyFilter" data-v="${v}">${l}</button>`).join('')}</div>
    ${list.length ? `<ul class="people plainlist">${list.map((x) => `<li><a href="#/admin/player/${x.p.id}"><div><b>${esc(x.p.name)}</b><p>${x.a}</p><p>${pay || x.p.kyc.at ? fmtTime(x.at) : 'Registered ' + fmtDate(x.at)}</p></div>${chip(x.chip)}</a></li>`).join('')}</ul>` : empty('Nothing here', 'Try another filter.')}`);
});
act.moneyTab = (el) => { moneyTab = el.dataset.v; moneyFilter = ''; render(true); };
act.moneyFilter = (el) => { moneyFilter = el.dataset.v; render(true); };

/* ---------- export ---------- */
const exportSet = () => filterPlayers({ ...filters, q: '' });
pages['admin/export'] = adminGuard(() => {
  const n = exportSet().length, off = n ? '' : 'disabled';
  return adminPage('admin/export', 'Export', `<h2 class="tight">${n} ${n === 1 ? 'player' : 'players'} to download</h2>${filterBar()}
    <div class="formats">${[['xlsx', 'Excel', 'Best for sorting'], ['csv', 'CSV', 'For other software'], ['pdf', 'PDF', 'For printing']].map(([v, l, d]) => `<button type="button" data-act="exportFile" data-v="${v}" ${off}>${icon('down')}<b>${l}</b><small>${d}</small></button>`).join('')}</div>
    <p class="muted">Includes Player ID, name, date of birth, contact, category, registration date, payment, verification and status. Aadhaar numbers are never included.</p>
    <h2>Player photos</h2><p class="muted">Photos download separately. You’ll be asked for a reason, which goes in the audit log.</p>${btn('Download photos', `data-act="photoSheet" ${off}`, 'line')}`);
});
act.exportFile = (el) => {
  const players = exportSet(), type = el.dataset.v, data = exportRows(players), applied = activeFilters().map(filterLabel).join(', ');
  const blob = { csv: () => toCsv(data), xlsx: () => toXlsx(data), pdf: () => toPdf(data, `${players.length} players, exported ${fmtDate(Date.now())}${applied ? '. ' + applied : ''}`) }[type]();
  download(blob, `kalaniketan-players-${localDay(Date.now())}.${type}`);
  audit('Admin', `Exported ${players.length} players as ${type.toUpperCase()}${applied ? ` (${applied})` : ''}`); save(); toast(`${players.length} players downloaded`);
};
act.photoSheet = () => openSheet('Download player photos', `<form data-form="photos" novalidate>${field('note', 'Why do you need them?', { area: true })}<button class="btn">Download photos</button></form>`);
forms.photos = (f) => { const { note } = formData(f); if (!showErrors(f, { note: note.length >= 5 ? '' : 'Write a short reason for the audit log.' })) return; const list = exportSet().filter((p) => p.photo); download(photoZip(list), `kalaniketan-photos-${localDay(Date.now())}.zip`); audit('Admin', `Restricted export: ${list.length} photos. Reason: ${note}`); save(); closeSheet(); toast(`${list.length} photos downloaded`); };
