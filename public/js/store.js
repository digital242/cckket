/* Talks to the server, and holds the small amount of state the screens need. The server checks every rule again. */
const FEE = 350;
const CATEGORIES = {
  'Batsman': 'You score the runs',
  'Bowler': 'You take the wickets',
  'All-rounder': 'You bat and bowl',
  'Wicketkeeper': 'You keep behind the stumps',
};
const GENDERS = ['Male', 'Female', 'Other'];
const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

/* The eight application statuses from the specification. */
const STATUS = {
  draft: ['Draft / Incomplete', 'grey'],
  kycPending: ['Verification Pending', 'amber'],
  kycFailed: ['Verification Failed', 'red'],
  payment: ['Payment Pending / Failed', 'amber'],
  submitted: ['Submitted / Under Review', 'blue'],
  correction: ['Correction Required', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Rejected', 'red'],
};
const PAY = { none: ['Not paid', 'grey'], pending: ['Pending', 'amber'], failed: ['Failed', 'red'], paid: ['Paid', 'green'] };
const KYC = { none: ['Not started', 'grey'], pending: ['Not finished', 'amber'], failed: ['Failed', 'red'], verified: ['Verified', 'green'] };

const profileDone = (p) => !!(p.name && p.dob && p.gender);
const addressDone = (p) => !!(p.contact && p.emergency && p.city && p.state && p.address);
const statusOf = (p) => p.status;
/* First screen the player still has to finish. Later screens stay closed until it is done. */
const FLOW = [
  ['profile', profileDone], ['address', addressDone], ['photo', (p) => !!p.photo],
  ['kyc', (p) => p.kyc.status === 'verified'], ['category', (p) => !!p.category],
  ['pay', (p) => p.pay.status === 'paid'], ['review', () => false],
];
const nextStep = (p) => FLOW.find(([, done]) => !done(p))[0];
const canOpen = (p, step) => FLOW.findIndex(([s]) => s === step) <= FLOW.findIndex(([s]) => s === nextStep(p));
const isOpen = (p) => p.app === 'draft' || p.app === 'correction';
/* The six numbered steps, true when complete. */
const stepsDone = (p) => [true, profileDone(p) && addressDone(p) && !!p.photo, p.kyc.status === 'verified', !!p.category, p.pay.status === 'paid', !isOpen(p)];

/* ---------- server ---------- */
let ME = null, CONFIG = {}, adminCounts = {};
const me = () => ME;
async function api(method, path, body) {
  const blob = body instanceof Blob;
  let r;
  try { r = await fetch('/api' + path, { method, credentials: 'same-origin', headers: { 'x-app': 'kcc', ...(body && { 'content-type': blob ? body.type : 'application/json' }) }, body: blob ? body : body && JSON.stringify(body) }); }
  catch { throw new Error('You seem to be offline. Check your connection and try again.'); }
  if (r.ok && !(r.headers.get('content-type') || '').includes('json')) return r;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again in a minute.'), { status: r.status, fields: data.fields });
  if (data.counts) adminCounts = data.counts;
  return data;
}
/* For calls that answer with the player's own record. */
const mine = async (method, path, body) => (ME = await api(method, path, body));

/* Half-typed answers survive a reload. They stay in this tab only, and go when it closes. */
const typed = {
  all() { try { return JSON.parse(sessionStorage.getItem('kcc.typed')) || {}; } catch { return {}; } },
  put(form, name, value) { const t = this.all(); (t[form] ||= {})[name] = value; try { sessionStorage.setItem('kcc.typed', JSON.stringify(t)); } catch { /* private mode */ } },
  clear() { try { sessionStorage.removeItem('kcc.typed'); } catch { /* private mode */ } },
};

/* ---------- helpers ---------- */
const pad = (n) => String(n).padStart(2, '0');
const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmtYmd = (s) => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${+d} ${MONTHS[m - 1].slice(0, 3)} ${y}`; };
const fmtDate = (t) => fmtYmd(localDay(t));
const fmtTime = (t) => `${fmtDate(t)}, ${new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
function ageOf(ymd, now = new Date()) {
  const [y, m, d] = ymd.split('-').map(Number);
  return now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
}

