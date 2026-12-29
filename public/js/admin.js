/* Admin side. */
let reviewTab = 'submitted', moneyTab = 'pay', moneyFilter = '', filters = {}, seen = {}; // seen: players on screen, by ID
const byId = (id) => seen[id];
const keep = (list) => { list.forEach((p) => { seen[p.id] = p; }); return list; };
const LIST = 50;
const moreBtn = (n, total) => (total > n ? btn('Show more', `data-act="more" data-n="${n}"`, 'line') : '');
const adminPage = (now, title, body, back) => `${topBar(title, back)}<main class="pad tabbed">${body}</main>${tabs([['admin', 'chart', 'Overview'], ['admin/review', 'list', 'Review', adminCounts.submitted], ['admin/players', 'user', 'Players'], ['admin/payments', 'shield', 'Checks'], ['admin/export', 'down', 'Export']], now)}`;

pages['admin/login'] = () => `${topBar('Admin login', '')}<main class="pad"><form data-form="adminLogin" novalidate>
  ${field('email', 'Email', { type: 'email', attrs: 'autocomplete="username"' })}
  ${field('pw', 'Password', { type: 'password', attrs: 'autocomplete="current-password"' })}
  <button class="btn">Continue</button></form>${CONFIG.setup ? '<a class="quiet" href="#/admin/setup">Set up an admin account</a>' : ''}</main>`;
forms.adminLogin = async (f) => { const v = formData(f); if (!showErrors(f, { email: v.email ? '' : 'Enter your email.', pw: v.pw ? '' : 'Enter your password.' })) return; await api('POST', '/admin/login', { email: v.email, pw: f.pw.value }); go('admin/code'); };
const codeForm = (label) => `<form data-form="adminCode" novalidate>${field('code', '6-digit code', { hint: 'From your authenticator app', attrs: 'inputmode="numeric" maxlength="6" autocomplete="one-time-code" data-digits class="code"' })}<button class="btn">${label}</button></form>`;
pages['admin/code'] = () => `${topBar('Enter your code', 'admin/login')}<main class="pad">${codeForm('Log in')}</main>`;
forms.adminCode = async (f) => {
  if (!showErrors(f, { code: f.code.value.length === 6 ? '' : 'Enter all 6 digits.' })) return;
  try { await api('POST', '/admin/code', { code: f.code.value }); } catch (e) { if (e.status === 401) go('admin/login', true); throw e; }
  go('admin', true);
};
pages['admin/setup'] = () => `${topBar('Set up an admin', 'admin/login')}<main class="pad"><form data-form="adminSetup" novalidate>
  ${field('token', 'Setup key', { type: 'password', hint: 'The SETUP_TOKEN value from your hosting settings', attrs: 'autocomplete="off"' })}
  ${field('email', 'Admin email', { type: 'email', attrs: 'autocomplete="username"' })}
  ${field('pw', 'Password', { type: 'password', hint: 'At least 12 characters', attrs: 'autocomplete="new-password"' })}
  <button class="btn">Continue</button></form></main>`;
forms.adminSetup = async (f) => {
  const r = await api('POST', '/admin/setup', { token: f.token.value.trim(), email: f.email.value, pw: f.pw.value });
  app.innerHTML = `${topBar('Turn on 2FA', 'admin/login')}<main class="pad"><p>Add this account to an authenticator app such as Google Authenticator. You’ll need a code from it every time you log in.</p>
    ${link('Open authenticator app', esc(r.link))}<div><p class="muted">Or type this key into the app:</p><p class="key">${r.key.match(/.{4}/g).join(' ')}</p></div><h2>Then confirm the code</h2>${codeForm('Turn on and log in')}</main>`;
  scrollTo(0, 0);
};
act.adminLogout = async () => { await api('POST', '/admin/logout'); seen = {}; go('', true); };

const logRows = (list) => list.map((a) => `<li><p>${esc(a.text)}</p><span>${esc(a.who)}, ${fmtTime(a.t)}</span></li>`).join('');
const logList = (list) => `<ul class="log">${logRows(list)}</ul>`;
pages.admin = async () => {
  const o = await api('GET', '/admin/overview'), waiting = o.counts.submitted, max = Math.max(1, ...o.categories.map((c) => c[1]));
  return adminPage('admin', 'Overview', `
    <section class="lead-stat"><h2>${waiting ? `${waiting} ${waiting === 1 ? 'player is' : 'players are'} waiting for review` : 'No one is waiting for review'}</h2>${waiting ? link('Start reviewing', '#/admin/review') : '<p>New applications will show up here.</p>'}</section>
    <dl class="kpi"><div><dt>Registered</dt><dd>${o.total}</dd></div><div><dt>e-KYC verified</dt><dd>${o.verified}</dd></div><div><dt>Approved</dt><dd>${o.approved}</dd></div><div><dt>UPI fees collected</dt><dd>₹${o.collected.toLocaleString('en-IN')}</dd></div></dl>
    <h2>Players by category</h2><ul class="bars">${o.categories.map(([c, k]) => `<li><a href="#/admin/players" data-act="byCategory" data-v="${c}"><span>${c}</span><b>${k}</b><i style="width:${k / max * 100}%"></i></a></li>`).join('')}</ul>
    <h2>Recent activity</h2>${logList(o.audit)}${link('See the full audit log', '#/admin/log', 'line')}<p class="muted center">Logged in as ${esc(o.email)}</p>${btn('Log out', 'data-act="adminLogout"', 'plain')}`);
};
act.byCategory = (el) => { filters = { category: el.dataset.v }; };
pages['admin/log'] = async () => { const { list } = await api('GET', '/admin/audit'); return adminPage('', 'Audit log', `<div id="list">${logList(list)}</div>${moreBtn(list.length, list.length === LIST ? Infinity : 0)}`, 'admin'); };

const seg = (action, options, now) => `<div class="seg" role="group">${options.map(([v, l]) => `<button type="button" data-act="${action}" data-v="${v}" aria-pressed="${v === now}">${l}</button>`).join('')}</div>`;
pages['admin/review'] = async () => {
  const { counts, list } = await api('GET', '/admin/queue?s=' + reviewTab); keep(list);
  return adminPage('admin/review', 'Review', `${seg('reviewTab', [['submitted', `Under review (${counts.submitted})`], ['correction', `Correction (${counts.correction})`]], reviewTab)}
    ${list.map((p) => `<article class="case"><a href="#/admin/player/${p.id}">${photoOf(p, 'face')}<div><h2>${esc(p.name)}</h2><p>${p.category}, age ${ageOf(p.dob)}, ${esc(p.city)}</p><p>${p.id}</p></div>${icon('next')}</a>
      <p class="checks"><span>${icon('check')}Aadhaar verified</span><span>${icon('check')}₹${FEE} paid</span></p>
      ${p.app === 'correction' ? `<p class="asked">You asked: ${esc(p.note)}</p>` : ''}${decideButtons(p)}</article>`).join('') || empty(reviewTab === 'submitted' ? 'All caught up' : 'No open corrections', reviewTab === 'submitted' ? 'New applications will appear here as players submit them.' : 'Players you ask for a correction are listed here until they resubmit.')}`);
};
act.reviewTab = (el) => { reviewTab = el.dataset.v; return render(true); };
const decideButtons = (p) => `<div class="decide">${p.app === 'submitted' ? btn('Approve', `data-act="approve" data-id="${p.id}"`, 'green') + btn('Correction', `data-act="ask" data-id="${p.id}"`, 'line') : btn('Edit request', `data-act="ask" data-id="${p.id}"`, 'line')}${btn('Reject', `data-act="reject" data-id="${p.id}"`, 'line danger')}</div>`;
async function decide(p, app, note, said) {
  const url = '/admin/players/' + p.id;
  try { await api('POST', url + '/decision', { app, note }); } catch (e) { if (e.status === 409) { closeSheet(); await render(true); } throw e; }
  closeSheet(); toast(said + ' ' + p.name, () => api('POST', url + '/undo')); await render(true);
}
act.approve = (el) => decide(byId(el.dataset.id), 'approved', '', 'Approved');
const reasonSheet = (p, kind, title, hint, quick, label) => openSheet(title, `<form data-form="${kind}" data-id="${p.id}" novalidate>${field('note', kind === 'ask' ? 'What should they fix?' : 'Reason', { area: true, hint, value: kind === 'ask' && p.app === 'correction' ? p.note : '' })}
  <div class="quick">${quick.map((q) => `<button type="button" data-act="quick">${q}</button>`).join('')}</div><button class="btn ${kind === 'reject' ? 'red' : ''}">${label}</button></form>`);
act.ask = (el) => reasonSheet(byId(el.dataset.id), 'ask', 'Ask for a correction', 'The player sees this message exactly as you write it.', ['Please upload a clearer, front-facing photo.', 'Please add your full address with area and landmark.', 'Please check your emergency contact number.'], 'Send request');
act.reject = (el) => reasonSheet(byId(el.dataset.id), 'reject', 'Reject application', 'The player sees this reason exactly as you write it.', ['This player is already registered under another ID.', 'The photo does not match the applicant.'], 'Reject application');
act.quick = (el) => { const t = $('#sheet textarea'); t.value = el.textContent; t.dispatchEvent(new Event('input', { bubbles: true })); };
const decideForm = (app, said) => async (f) => { const { note } = formData(f); if (showErrors(f, { note: note.length >= 5 ? '' : 'Write a short message for the player.' })) await decide(byId(f.dataset.id), app, note, said); };
forms.ask = decideForm('correction', 'Request sent to'); forms.reject = decideForm('rejected', 'Rejected');

/* ---------- players ---------- */
const FILTERS = { status: Object.entries(STATUS).map(([k, v]) => [k, v[0]]), category: Object.keys(CATEGORIES).map((c) => [c, c]), pay: [['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']] };
const activeFilters = () => ['status', 'category', 'pay', 'from', 'to'].filter((k) => filters[k]);
const filterLabel = (k) => k === 'from' ? 'From ' + fmtYmd(filters.from) : k === 'to' ? 'To ' + fmtYmd(filters.to) : (k === 'pay' ? 'Payment: ' : '') + FILTERS[k].find(([v]) => v === filters[k])[1];
const filterBar = () => `<div class="filterbar">${btn(icon('filter') + 'Filter', 'data-act="filterSheet"', 'line small')}${activeFilters().map((k) => `<button type="button" class="on" data-act="unfilter" data-v="${k}" aria-label="Remove filter ${filterLabel(k)}">${filterLabel(k)}${icon('close')}</button>`).join('')}</div>`;
const personRow = (p) => `<li><a href="#/admin/player/${p.id}">${photoOf(p, 'face')}<div><b>${esc(p.name)}</b><p>${p.id}${p.category ? ', ' + p.category : ''}</p>${chip(STATUS[statusOf(p)])}</div>${icon('next')}</a></li>`;
const query = (extra = {}) => new URLSearchParams(Object.entries({ ...filters, ...extra }).filter(([, v]) => v));
async function playerList() {
  const { list, total } = await api('GET', '/admin/players?' + query()); keep(list);
  return `<p class="count">${total} ${total === 1 ? 'player' : 'players'}</p>${total ? `<ul class="people">${list.map(personRow).join('')}</ul>${moreBtn(list.length, total)}` : empty('No players match', 'Try another name or number, or remove a filter.')}`;
}
pages['admin/players'] = async () => { const list = await playerList(); return adminPage('admin/players', 'Players', `<div class="search">${icon('search')}<input type="search" data-search aria-label="Search players" placeholder="Name, mobile or Player ID" value="${esc(filters.q)}" enterkeyhint="search"></div>${filterBar()}<div id="list">${list}</div>`); };
let searchTimer, searchRun = 0;
function searchSoon(text) { filters.q = text; clearTimeout(searchTimer); searchTimer = setTimeout(async () => { const run = ++searchRun; try { const html = await playerList(); if (run === searchRun && $('[data-search]')) $('#list').innerHTML = html; } catch (e) { failed(e); } }, 250); }
/* Adds the next page to whichever list is showing. */
act.more = async (el) => {
  const n = +el.dataset.n, path = location.hash.slice(2), box = $('.people, .log');
  let list, html, total;
  if (path === 'admin/players') { ({ list, total } = await api('GET', '/admin/players?' + query({ skip: n }))); html = keep(list).map(personRow).join(''); }
  else if (path === 'admin/log') { ({ list } = await api('GET', '/admin/audit?skip=' + n)); html = logRows(list); }
  else { ({ list } = await api('GET', checksUrl(n))); html = list.map(checkRow).join(''); }
  box.insertAdjacentHTML('beforeend', html); const next = moreBtn(n + list.length, total ?? (list.length === LIST ? Infinity : 0)); if (next) el.outerHTML = next; else el.remove();
};
act.filterSheet = () => openSheet('Filter players', `<form data-form="filter">${[['status', 'Application status'], ['category', 'Category'], ['pay', 'Payment']].map(([k, l]) => `<div class="field"><label for="x-${k}">${l}</label><div class="wrap"><select id="x-${k}" name="${k}"><option value="">Any</option>${FILTERS[k].map(([v, t]) => `<option value="${v}" ${filters[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>`).join('')}
  <div class="two">${[['from', 'Registered from'], ['to', 'Registered to']].map(([k, l]) => `<div class="field"><label for="x-${k}">${l}</label><div class="wrap"><input type="date" id="x-${k}" name="${k}" value="${filters[k] || ''}"></div></div>`).join('')}</div>
  <button class="btn">Apply filters</button>${btn('Clear filters', 'data-act="clearFilters"', 'plain')}</form>`);
forms.filter = (f) => { const v = formData(f); if (v.from && v.to && v.from > v.to) [v.from, v.to] = [v.to, v.from]; filters = { ...v, q: filters.q }; closeSheet(); return render(true); };
act.clearFilters = () => { filters = { q: filters.q }; closeSheet(); return render(true); };
act.unfilter = (el) => { delete filters[el.dataset.v]; return render(true); };

pages['admin/player'] = async (id) => {
  const { player: p } = await api('GET', '/admin/players/' + encodeURIComponent(id)); keep([p]);
  const can = ['submitted', 'correction'].includes(p.app);
  return adminPage('', esc(p.name), `<div class="who big">${photoOf(p, 'face')}<div><p>${p.id}</p>${chip(STATUS[statusOf(p)])}<p>${p.category || 'No category yet'}</p><a class="call" href="tel:+91${p.contact}">Call ${p.contact}</a></div></div>
    ${p.note ? `<div class="note ${p.app === 'rejected' ? 'red' : 'amber'}"><b>${p.app === 'rejected' ? 'Reason for rejection' : 'Correction asked for'}</b><p>${esc(p.note)}</p></div>` : ''}
    <h2>Details</h2>${profileRows(p)}${btn('Edit contact details', `data-act="editContact" data-id="${p.id}"`, 'line')}${btn('Reset password', `data-act="resetPw" data-id="${p.id}"`, 'plain')}
    <h2>Aadhaar check</h2>${rows([['Status', chip(KYC[p.kyc.status])], p.kyc.masked && ['Aadhaar', p.kyc.masked], p.kyc.name && ['Name on Aadhaar', esc(p.kyc.name)], p.kyc.at && ['Checked on', fmtTime(p.kyc.at)], p.kyc.reason && ['Reason', esc(p.kyc.reason)]])}
    <h2>Payment</h2>${rows([['Status', chip(PAY[p.pay.status])], ...(p.pay.ref ? [['Amount', `₹${FEE}`], ['Reference', p.pay.ref], ['Time', fmtTime(p.pay.at)]] : [])])}
    ${can ? `<div class="dock lift">${decideButtons(p)}</div>` : ''}`, 'admin/players');
};
act.resetPw = (el) => { const p = byId(el.dataset.id); openSheet('Reset password', `<p>${esc(p.name)} will be logged out everywhere. Make sure you’re really talking to them, then read out the new password.</p>${btn('Reset password', `data-act="resetPwNow" data-id="${p.id}"`, 'red')}`); };
act.resetPwNow = async (el) => { const { pw } = await api('POST', `/admin/players/${el.dataset.id}/password`); openSheet('New password', `<p class="key">${pw}</p><p>This is shown once. Ask the player to change it in their profile.</p>${btn('Done', 'data-act="closeSheet"')}`); };
act.editContact = (el) => { const p = byId(el.dataset.id); openSheet('Edit contact details', `<form data-form="contact" data-id="${p.id}" novalidate>${mobileField('contact', 'Contact number', p.contact)}${field('email', 'Email', { type: 'email', optional: true, value: p.email })}${mobileField('emergency', 'Emergency contact number', p.emergency)}${field('address', 'Home address', { area: true, value: p.address })}${field('city', 'City', { value: p.city })}${field('state', 'State', { options: STATES, value: p.state })}<button class="btn">Save changes</button></form>`); };
forms.contact = async (f) => { const v = formData(f); if (!showErrors(f, addressErrors(v))) return; await api('PUT', `/admin/players/${f.dataset.id}/contact`, v); closeSheet(); toast('Changes saved'); await render(true); };

/* ---------- e-KYC and payments ---------- */
const checksUrl = (skip = 0) => `/admin/${moneyTab === 'pay' ? 'payments' : 'kyc'}?s=${moneyFilter}&skip=${skip}`;
const checkRow = (x) => { const pay = moneyTab === 'pay'; return `<li><a href="#/admin/player/${x.id}"><div><b>${esc(x.name)}</b><p>${pay ? `₹${FEE}${x.ref ? ', ref ' + esc(x.ref) : ''}` : x.kyc.masked || 'No Aadhaar yet'}</p><p>${pay ? fmtTime(x.at) : x.kyc.at ? fmtTime(x.kyc.at) : 'Registered ' + fmtDate(x.created)}</p></div>${chip(pay ? PAY[x.status] : KYC[x.kyc.status])}</a></li>`; };
pages['admin/payments'] = async () => {
  const pay = moneyTab === 'pay', { list } = await api('GET', checksUrl());
  const opts = pay ? [['', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']] : [['', 'All'], ['verified', 'Verified'], ['none', 'Not started'], ['pending', 'Not finished'], ['failed', 'Failed']];
  return adminPage('admin/payments', 'Checks', `${seg('moneyTab', [['pay', 'Payments'], ['kyc', 'Aadhaar']], moneyTab)}<div class="filterbar">${opts.map(([v, l]) => `<button type="button" class="${v === moneyFilter ? 'on' : ''}" aria-pressed="${v === moneyFilter}" data-act="moneyFilter" data-v="${v}">${l}</button>`).join('')}</div>
    ${list.length ? `<ul class="people plainlist">${list.map(checkRow).join('')}</ul>${moreBtn(list.length, list.length === LIST ? Infinity : 0)}` : empty('Nothing here', 'Try another filter.')}`);
};
act.moneyTab = (el) => { moneyTab = el.dataset.v; moneyFilter = ''; return render(true); };
act.moneyFilter = (el) => { moneyFilter = el.dataset.v; return render(true); };

/* ---------- export ---------- */
pages['admin/export'] = async () => {
  const n = (await api('GET', '/admin/players?' + query({ q: '' }))).total, off = n ? '' : 'disabled';
  return adminPage('admin/export', 'Export', `<h2 class="tight">${n} ${n === 1 ? 'player' : 'players'} to download</h2>${filterBar()}
    <div class="formats">${[['xlsx', 'Excel', 'Best for sorting'], ['csv', 'CSV', 'For other software'], ['pdf', 'PDF', 'For printing']].map(([v, l, d]) => `<button type="button" data-act="exportFile" data-v="${v}" ${off}>${icon('down')}<b>${l}</b><small>${d}</small></button>`).join('')}</div>
    <p class="muted">Includes Player ID, name, date of birth, contact, category, registration date, payment, verification and status. Aadhaar numbers are never included.</p>
    <h2>Player photos</h2><p class="muted">Photos download separately. You’ll be asked for a reason, which goes in the audit log.</p>${btn('Download photos', `data-act="photoSheet" ${off}`, 'line')}`);
};
async function fetchFile(body) { const r = await api('POST', '/admin/export', { ...body, filters }); download(await r.blob(), /filename="?([^";]+)/.exec(r.headers.get('content-disposition'))?.[1] || 'kalaniketan'); }
act.exportFile = async (el) => { await fetchFile({ type: el.dataset.v }); toast('Players downloaded'); };
act.photoSheet = () => openSheet('Download player photos', `<form data-form="photos" novalidate>${field('note', 'Why do you need them?', { area: true })}<button class="btn">Download photos</button></form>`);
forms.photos = async (f) => { const { note } = formData(f); if (!showErrors(f, { note: note.length >= 5 ? '' : 'Write a short reason for the audit log.' })) return; await fetchFile({ type: 'photos', note }); closeSheet(); toast('Photos downloaded'); };
