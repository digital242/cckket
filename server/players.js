import { FEE } from './config.js';
import { q, one } from './db.js';
import { Oops } from './security.js';

export const CATEGORIES = ['Batsman', 'Bowler', 'All-rounder', 'Wicketkeeper'];
export const GENDERS = ['Male', 'Female', 'Other'];
export const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
export const STATUS = { draft: 'Draft / Incomplete', kycPending: 'Verification Pending', kycFailed: 'Verification Failed', payment: 'Payment Pending / Failed', submitted: 'Submitted / Under Review', correction: 'Correction Required', approved: 'Approved', rejected: 'Rejected' };

/* The eight statuses, worked out in SQL so lists can filter on them. */
const PROFILE_OK = `(dob IS NOT NULL AND gender<>'' AND emergency<>'' AND address<>'' AND city<>'' AND state<>'' AND photo_v>0)`;
export const STATUS_SQL = `CASE WHEN app<>'draft' THEN app WHEN NOT ${PROFILE_OK} THEN 'draft' WHEN kyc_status='failed' THEN 'kycFailed' WHEN kyc_status<>'verified' THEN 'kycPending' WHEN category='' THEN 'draft' WHEN pay_status<>'paid' THEN 'payment' ELSE 'draft' END`;
export const OPEN = `app IN ('draft','correction')`;
export const READY = { profile: PROFILE_OK, kyc: `${PROFILE_OK} AND kyc_status='verified'`, category: `${PROFILE_OK} AND kyc_status='verified' AND category<>''`, all: `${PROFILE_OK} AND kyc_status='verified' AND category<>'' AND pay_status='paid'` };

/* ---------- checking what people send ---------- */
const text = (v, max) => (typeof v === 'string' ? v.trim().replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max) : '');
export function clean(body = {}) {
  const b = body && typeof body === 'object' ? body : {};
  return { name: text(b.name, 100).replace(/\s+/g, ' '), mobile: text(b.mobile, 15), email: text(b.email, 190).toLowerCase(), contact: text(b.contact, 15), emergency: text(b.emergency, 15), address: text(b.address, 300), city: text(b.city, 80), state: text(b.state, 60), dob: text(b.dob, 10), gender: text(b.gender, 10), category: text(b.category, 20), note: text(b.note, 500), pw: typeof b.pw === 'string' ? b.pw : '' };
}
const isMobile = (v) => /^[6-9]\d{9}$/.test(v);
export function realDob(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z'), age = (Date.now() - d) / 31557600000;
  return !isNaN(d) && d.toISOString().slice(0, 10) === s && age >= 5 && age <= 91;
}
export const RULES = {
  name: (v) => v.name.length >= 3 && /\p{L}/u.test(v.name) ? '' : 'Enter your full name.',
  mobile: (v) => isMobile(v.mobile) ? '' : 'Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.',
  contact: (v) => isMobile(v.contact) ? '' : 'Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.',
  emergency: (v) => !isMobile(v.emergency) ? 'Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.' : v.emergency === v.contact ? 'Use a different number from your own.' : '',
  email: (v) => !v.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) ? '' : 'Check the email address. It should look like name@example.com.',
  address: (v) => v.address.length >= 8 ? '' : 'Enter your house or flat, street and area.',
  city: (v) => v.city ? '' : 'Enter your city.', state: (v) => STATES.includes(v.state) ? '' : 'Choose your state.',
  d: (v) => realDob(v.dob) ? '' : 'Enter a real date, such as 21 August 2002.', gender: (v) => GENDERS.includes(v.gender) ? '' : 'Choose one.',
  category: (v) => CATEGORIES.includes(v.category) ? '' : 'Choose one category to continue.',
  pw: (v) => v.pw.length < 8 ? 'Use at least 8 characters.' : Buffer.byteLength(v.pw) > 72 ? 'Use a shorter password.' : '',
  note: (v) => v.note.length >= 5 ? '' : 'Write a short message.',
};
export function check(v, names) {
  const errors = Object.fromEntries(names.map((n) => [n, RULES[n](v)]).filter(([, m]) => m));
  if (Object.keys(errors).length) throw new Oops(400, 'Check the highlighted fields.', errors);
}
/* Turns a clash on a unique column into a message under the right field. */
export async function unique(work) {
  try { return await work(); } catch (e) {
    if (e.code !== 'ER_DUP_ENTRY') throw e;
    throw /email/.test(e.sqlMessage.split(' for key ')[1]) ? new Oops(400, 'Check the highlighted fields.', { email: 'Another account already uses this email.' }) : new Oops(400, 'Check the highlighted fields.', { mobile: 'This number already has an account. Log in instead.' });
  }
}

export async function nextCode(c) {
  const yr = +new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 4);
  const r = await q('INSERT INTO counters VALUES (?, LAST_INSERT_ID(1001)) ON DUPLICATE KEY UPDATE n=LAST_INSERT_ID(n+1)', [yr], c);
  return `CRK-${yr}-${r.insertId}`;
}
export const notify = async (playerId, title, body, tone = 'blue', c) => (await q('INSERT INTO notifications (player_id,t,title,body,tone) VALUES (?,?,?,?,?)', [playerId, Date.now(), title, body.slice(0, 600), tone], c)).insertId;

/* ---------- what the app receives ---------- */
export const COLS = `p.*, ${STATUS_SQL} AS status, (SELECT ref FROM payments x WHERE x.player_id=p.id AND x.status=p.pay_status ORDER BY x.updated DESC LIMIT 1) AS pay_ref, (SELECT updated FROM payments x WHERE x.player_id=p.id AND x.status=p.pay_status ORDER BY x.updated DESC LIMIT 1) AS pay_at`;
export const present = (r, photoUrl) => ({
  id: r.code, name: r.name, mobile: r.mobile, email: r.email || '', created: r.created, dob: r.dob || '', gender: r.gender, contact: r.contact, emergency: r.emergency, address: r.address, city: r.city, state: r.state,
  photo: r.photo_v ? `${photoUrl}?v=${r.photo_v}` : '', category: r.category, app: r.app, status: r.status, note: r.note, submittedAt: r.submitted, decidedAt: r.decided,
  kyc: { status: r.kyc_status, masked: r.kyc_last4 ? `XXXX-XXXX-${r.kyc_last4}` : '', name: r.kyc_name || '', at: r.kyc_at, reason: r.kyc_reason || '' },
  pay: { status: r.pay_status, ref: r.pay_ref || '', at: r.pay_at, amount: FEE },
});
export async function self(id) {
  const r = await one(`SELECT ${COLS} FROM players p WHERE p.id=?`, [id]);
  const p = present(r, '/api/me/photo');
  p.txns = await q(`SELECT ref, status, updated AS at, amount FROM payments WHERE player_id=? AND status<>'created' ORDER BY updated DESC LIMIT 20`, [id]);
  p.notifs = (await q('SELECT id, t, title, body, tone, seen FROM notifications WHERE player_id=? ORDER BY id DESC LIMIT 100', [id])).map((n) => ({ ...n, read: !!n.seen }));
  return p;
}

const ist = (day, end) => Date.parse(`${day}T${end ? '23:59:59.999' : '00:00:00'}+05:30`);
export function where(f = {}) {
  const w = ['1=1'], a = [], day = /^\d{4}-\d{2}-\d{2}$/, s = (v) => (typeof v === 'string' ? v : '');
  if (s(f.q).trim()) { const like = `%${s(f.q).trim().slice(0, 60).replace(/[\\%_]/g, '\\$&')}%`; w.push('(p.code LIKE ? OR p.name LIKE ? OR p.mobile LIKE ? OR p.contact LIKE ?)'); a.push(like, like, like, like); }
  if (STATUS[f.status]) { w.push(`${STATUS_SQL}=?`); a.push(f.status); }
  if (CATEGORIES.includes(f.category)) { w.push('p.category=?'); a.push(f.category); }
  if (f.pay === 'pending') w.push(`p.pay_status IN ('none','pending')`); else if (['paid', 'failed'].includes(f.pay)) { w.push('p.pay_status=?'); a.push(f.pay); }
  if (day.test(f.from) && ist(f.from)) { w.push('p.created>=?'); a.push(ist(f.from)); }
  if (day.test(f.to) && ist(f.to, 1)) { w.push('p.created<=?'); a.push(ist(f.to, 1)); }
  return [w.join(' AND '), a];
}
