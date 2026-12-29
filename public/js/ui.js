/* Shared interface pieces. Everything a person typed goes through esc() before it reaches the page. */
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>', bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', down: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>', image: '<path d="M4 5h16v14H4z"/><path d="M4 16l5-5 4 4 2.5-2.5L20 17"/><circle cx="15.5" cy="9" r="1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>', chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>', share: '<path d="M12 15V4M8 7.5L12 3.5l4 4M6 12v8h12v-8"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const BAT = (t) => `<g transform="${t}"><rect x="22" y="2" width="4" height="15" rx="2" fill="#0A1730"/><path d="M18.5 20c0-3 2.5-4 5.5-4s5.5 1 5.5 4v22c0 3-2.5 4-5.5 4s-5.5-1-5.5-4z" fill="#E8B75C"/><path d="M24 18v26" stroke="#B9832A" stroke-width="1.5"/></g>`;
const SMALLBALL = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#C8141C"/><path d="M${x - r * .35} ${y - r * .85}q${r * .75} ${r * .85} 0 ${r * 1.7}" fill="none" stroke="#FFE3B0" stroke-width="${r * .16}" stroke-dasharray="${r * .22} ${r * .14}"/>`;
const CAT_ART = {
  'Batsman': BAT('rotate(35 24 24)'),
  'Bowler': SMALLBALL(28, 26, 15) + '<path d="M3 14h10M1 24h8M5 34h8" stroke="#1146B4" stroke-width="3" stroke-linecap="round"/>',
  'All-rounder': BAT('translate(-6 0) rotate(20 24 24)') + SMALLBALL(37, 34, 9),
  'Wicketkeeper': '<path d="M11 14v31M24 14v31M37 14v31" stroke="#E8B75C" stroke-width="5" stroke-linecap="round"/><path d="M10 9h13M25 9h13" stroke="#C8141C" stroke-width="4" stroke-linecap="round"/>',
};
const catArt = (c) => `<svg class="cat-art" viewBox="0 0 48 48" aria-hidden="true">${CAT_ART[c]}</svg>`;

/* The six registration steps are drawn as one over: a red ball for each one bowled. */
const STEPS = ['Account', 'Profile', 'Aadhaar', 'Category', 'Payment', 'Submit'];
const seam = '<path d="M13 3.5q8.5 12.5 0 25M18.5 3.2q8.5 12.8 0 25.6" fill="none" stroke="#FFE3B0" stroke-width="1.7" stroke-dasharray="2.6 1.7"/>';
const ball = (state, n) => `<svg class="ball ${state}" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14.5"/>${state === 'done' ? seam : `<text x="16" y="21.5" text-anchor="middle">${n}</text>`}</svg>`;
const over = (done, current) => `<div class="over" role="img" aria-label="${done.filter(Boolean).length} of 6 steps complete">${done.map((d, i) => ball(i === current ? 'now' : d ? 'done' : 'todo', i + 1)).join('')}</div>`;

const chip = ([label, tone]) => `<span class="chip ${tone}">${label}</span>`;
const btn = (label, attrs = '', kind = '') => `<button type="button" class="btn ${kind}" ${attrs}>${label}</button>`;
const link = (label, href, kind = '') => `<a class="btn ${kind}" href="${href}">${label}</a>`;
const testNote = (text) => !(CONFIG.payTest || CONFIG.kycTest || CONFIG.sandbox) ? '' : `<p class="test"><b>Test version.</b> ${text}</p>`;
const rows = (list) => `<dl class="rows">${list.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v || '<span class="muted">Not added</span>'}</dd></div>`).join('')}</dl>`;
const empty = (title, text) => `<div class="empty"><h2>${title}</h2><p>${text}</p></div>`;

/* ---------- forms ---------- */
function field(name, label, o = {}) {
  const id = 'f-' + name, a = `id="${id}" name="${name}" aria-describedby="${id}-e" ${o.attrs || ''} ${o.optional ? '' : 'required'}`;
  const input = o.options
    ? `<select ${a}><option value="">Choose</option>${o.options.map((s) => `<option ${s === o.value ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`
    : o.area ? `<textarea ${a} rows="3">${esc(o.value)}</textarea>`
    : `<input ${a} type="${o.type || 'text'}" value="${esc(o.value)}">`;
  const extra = o.type === 'password' ? `<button type="button" class="peek" data-act="peek" aria-pressed="false">Show</button>` : '';
  return `<div class="field"><label for="${id}">${label}${o.optional ? ' <span class="muted">(optional)</span>' : ''}</label>${o.hint ? `<p class="hint">${o.hint}</p>` : ''}<div class="wrap ${o.prefix ? 'pre' : ''}">${o.prefix ? `<span>${o.prefix}</span>` : ''}${input}${extra}</div><p class="err" id="${id}-e"></p></div>`;
}
const mobileField = (name, label, value, o = {}) => field(name, label, { value, prefix: '+91', attrs: 'inputmode="numeric" autocomplete="tel-national" maxlength="10" data-digits', ...o });
function dobField(value = '', hint = '') {
  const [y, m, d] = value ? value.split('-') : ['', '', ''];
  return `<fieldset class="field" data-dob><legend>Date of birth</legend>${hint ? `<p class="hint">${hint}</p>` : ''}<div class="dob">
    <input name="d" aria-label="Day" placeholder="Day" inputmode="numeric" maxlength="2" data-digits value="${d && +d}">
    <select name="m" aria-label="Month"><option value="">Month</option>${MONTHS.map((n, i) => `<option value="${pad(i + 1)}" ${pad(i + 1) === m ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <input name="y" aria-label="Year" placeholder="Year" inputmode="numeric" maxlength="4" data-digits value="${y}"></div>
    <p class="age" aria-live="polite">${value ? `Age ${ageOf(value)}` : ''}</p><p class="err" id="f-d-e"></p></fieldset>`;
}
const segmented = (name, legend, options, value) => `<fieldset class="field"><legend>${legend}</legend><div class="seg">${options.map((o) => `<label><input type="radio" name="${name}" value="${o}" ${o === value ? 'checked' : ''}><span>${o}</span></label>`).join('')}</div><p class="err" id="f-${name}-e"></p></fieldset>`;

const formData = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
function readDob({ d, m, y }) {
  if (!d || !m || !/^\d{4}$/.test(y)) return '';
  const s = `${y}-${m}-${pad(+d)}`, t = new Date(+y, +m - 1, +d);
  return t.getMonth() === +m - 1 && t.getDate() === +d && t <= new Date() && ageOf(s) >= 5 && ageOf(s) <= 90 ? s : '';
}
const CHECK = {
  name: (v) => v.length >= 3 && /\p{L}/u.test(v) ? '' : 'Enter your full name.',
  mobile: (v) => /^[6-9]\d{9}$/.test(v) ? '' : 'Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.',
  email: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Check the email address. It should look like name@example.com.',
  need: (msg) => (v) => v ? '' : msg,
};
/* Shows each message under its field and moves to the first one. Returns true when all is well. */
function showErrors(form, errors) {
  form.querySelectorAll('.err').forEach((e) => { e.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  let first;
  for (const [name, msg] of Object.entries(errors)) {
    if (!msg) continue;
    const slot = $(`#f-${name}-e`, form), input = form.elements[name];
    if (slot) slot.textContent = msg;
    const el = input instanceof RadioNodeList ? input[0] : input;
    el?.setAttribute('aria-invalid', 'true');
    first = first || el;
  }
  first?.focus({ preventScroll: true });
  (first?.closest('.field') || first)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  return !first;
}

/* ---------- sheet and toast ---------- */
function openSheet(title, body) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-in"><header><h2 id="sheet-title">${title}</h2><button type="button" class="round" data-act="closeSheet" aria-label="Close">${icon('close')}</button></header>${body}</div>`;
  if (!s.open) s.showModal();
}
const closeSheet = () => { if ($('#sheet').open) $('#sheet').close(); };
let toastTimer, undoFn;
function toast(text, undo) {
  undoFn = undo;
  $('#toast').innerHTML = `<div>${esc(text)}${undo ? '<button type="button" data-act="undo">Undo</button>' : ''}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; undoFn = null; }, undo ? 8000 : 3500);
}
const go = (route, replace) => { const h = '#/' + route; if (location.hash === h) render(); else if (replace) location.replace(h); else location.hash = h; };

const pages = {}, act = {}, forms = {}; // screens, tap handlers and form handlers, filled in by player.js and admin.js
act.closeSheet = closeSheet;
act.undo = async () => { const f = undoFn; undoFn = null; if (f) { await f(); toast('Undone'); await render(true); } };
act.peek = (el) => { const i = el.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.textContent = show ? 'Hide' : 'Show'; el.setAttribute('aria-pressed', show); };
