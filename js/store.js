/* Data layer. This prototype keeps everything in the browser. For launch, replace
   load/save and the two functions marked INTEGRATION with calls to a real backend. */
const FEE = 350;
const UPI = { pa: '8369155391@upi', pn: 'PRASHANT SITARAM LAD', shown: 'Prashant Sitaram Lad' }; // decoded from the club's QR
const TEST = { player: ['9820112233', 'password123'], admin: ['admin@kalaniketanclub.in', 'admin123'], code: '654321' };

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
const KYC = { none: ['Not started', 'grey'], failed: ['Failed', 'red'], verified: ['Verified', 'green'] };

const profileDone = (p) => !!(p.name && p.dob && p.gender);
const addressDone = (p) => !!(p.contact && p.emergency && p.city && p.state && p.address);

function statusOf(p) {
  if (p.app !== 'draft') return p.app;
  if (!profileDone(p) || !addressDone(p) || !p.photo) return 'draft';
  if (p.kyc.status === 'failed') return 'kycFailed';
  if (p.kyc.status !== 'verified') return 'kycPending';
  if (!p.category) return 'draft';
  if (p.pay.status !== 'paid') return 'payment';
  return 'draft';
}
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

/* ---------- storage ---------- */
const KEY = 'kcc.db.v1', SESSION = 'kcc.session.v1';
const memory = {};
const box = {
  get(k) { try { return localStorage.getItem(k) ?? memory[k] ?? null; } catch { return memory[k] ?? null; } },
  set(k, v) { memory[k] = v; try { localStorage.setItem(k, v); return true; } catch { return false; } },
};
let db, session;
function load() {
  try { db = JSON.parse(box.get(KEY)); } catch { db = null; }
  try { session = JSON.parse(box.get(SESSION)); } catch { session = null; }
  session = session || {};
  if (!db) { db = seed(); save(); }
}
const save = () => box.set(KEY, JSON.stringify(db));
const saveSession = () => box.set(SESSION, JSON.stringify(session));
const me = () => db.players.find((p) => p.id === session.player);
const byId = (id) => db.players.find((p) => p.id === id);
function audit(who, text) { db.audit.unshift({ t: Date.now(), who, text }); db.audit.length = Math.min(db.audit.length, 300); }
function notify(p, title, body, tone = 'blue') { p.notifs.unshift({ t: Date.now(), title, body, tone, read: false }); }

function newPlayer({ name, mobile, email, pw }) {
  const p = {
    id: `CRK-${new Date().getFullYear()}-${++db.seq}`, name, mobile, email, pw, created: Date.now(),
    dob: '', gender: '', contact: mobile, emergency: '', city: '', state: '', address: '', photo: '',
    kyc: { status: 'none' }, category: '', pay: { status: 'none' }, txns: [], app: 'draft', note: '', notifs: [],
  };
  db.players.push(p);
  audit(p.id, 'Created an account');
  notify(p, 'Account created', `Your Player ID is ${p.id}.`);
  save();
  return p;
}

/* INTEGRATION: replace with the authorised e-KYC provider, called from the server.
   The full Aadhaar number is never stored here, only the last four digits. */
function verifyAadhaar(p, { number, name, dob }) {
  const same = (a, b) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');
  let reason = '';
  if (!same(name, p.name)) reason = `The name on your Aadhaar does not match your profile name, ${p.name}.`;
  else if (dob !== p.dob) reason = 'The date of birth on your Aadhaar does not match your profile.';
  else if (number.endsWith('0000')) reason = 'This Aadhaar number was not recognised. Check all 12 digits.';
  p.kyc = { status: reason ? 'failed' : 'verified', masked: `XXXX-XXXX-${number.slice(-4)}`, at: Date.now(), reason };
  audit(p.id, reason ? 'e-KYC failed' : 'e-KYC verified');
  notify(p, reason ? 'Aadhaar check failed' : 'Aadhaar verified', reason || 'Your identity check is complete.', reason ? 'red' : 'green');
  save();
  return !reason;
}
/* INTEGRATION: only the gateway's signed server-to-server webhook may set "paid". */
function gatewayResult(p, status) {
  if (p.pay.status === 'paid') return;
  const ref = 'T' + Date.now().toString().slice(-11) + Math.floor(Math.random() * 10);
  const open = p.txns.find((t) => t.status === 'pending');
  const txn = open || { ref };
  Object.assign(txn, { status, at: Date.now(), amount: FEE });
  if (!open) p.txns.unshift(txn);
  p.pay = { ...txn };
  audit('Payment gateway', `₹${FEE} ${status} for ${p.id}, ref ${txn.ref}`);
  if (status === 'paid') notify(p, 'Payment received', `₹${FEE} confirmed. Reference ${txn.ref}.`, 'green');
  if (status === 'failed') notify(p, 'Payment failed', 'No fee was recorded. You can try again.', 'red');
  save();
}
function submitApp(p) {
  const again = p.app === 'correction';
  p.app = 'submitted'; p.note = ''; p.submittedAt = Date.now();
  audit(p.id, again ? 'Resubmitted the application' : 'Submitted the application');
  notify(p, again ? 'Application resubmitted' : 'Application submitted', 'The club will review it and update you here.');
  save();
}
function decide(p, app, note = '') {
  const before = JSON.stringify(p);
  p.app = app; p.note = note; p.decidedAt = Date.now();
  const text = { approved: ['Registration approved', 'Welcome to Kalaniketan Cricket Club.', 'green'], correction: ['Correction needed', note, 'amber'], rejected: ['Application rejected', note, 'red'] }[app];
  notify(p, ...text);
  audit('Admin', { approved: `Approved ${p.id}`, correction: `Asked ${p.id} for a correction: ${note}`, rejected: `Rejected ${p.id}: ${note}` }[app]);
  save();
  return () => { Object.assign(p, JSON.parse(before)); audit('Admin', `Undid the last decision on ${p.id}`); save(); };
}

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

function filterPlayers(f = {}) {
  const q = (f.q || '').trim().toLowerCase();
  return db.players.filter((p) =>
    (!q || [p.id, p.name, p.mobile, p.contact].some((v) => v.toLowerCase().includes(q)))
    && (!f.status || statusOf(p) === f.status)
    && (!f.category || p.category === f.category)
    && (!f.pay || (f.pay === 'pending' ? ['none', 'pending'].includes(p.pay.status) : p.pay.status === f.pay))
    && (!f.from || localDay(p.created) >= f.from)
    && (!f.to || localDay(p.created) <= f.to)
  ).sort((a, b) => b.created - a.created);
}

/* ---------- sample data ---------- */
function seed() {
  const day = 864e5, now = Date.now(), yr = new Date().getFullYear();
  const shirts = ['#1146B4', '#C8141C', '#1B7F4B', '#8A5A00', '#4B3A9B'];
  const face = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 100"><rect width="80" height="100" fill="#D5E1F5"/><path d="M6 100c0-24 14-34 34-34s34 10 34 34z" fill="${shirts[i % 5]}"/><rect x="33" y="52" width="14" height="20" rx="6" fill="#A66A45"/><ellipse cx="40" cy="42" rx="15" ry="18" fill="#B97A52"/><path d="M23 38c0-15 8-21 17-21s17 6 17 21c-10-5-24-5-34 0z" fill="${shirts[(i + 1) % 5]}"/><path d="M21 38c10-6 28-6 40 1l-2 3c-12-5-26-5-37-1z" fill="#0A1730"/></svg>`);
  // name, mobile, category, stage, days ago, dob, city, gender
  const rows = [
    ['Aarav Deshmukh', '9820011201', 'Batsman', 'approved', 24, '2003-04-12', 'Thane', 'Male'],
    ['Sneha Kulkarni', '9820011202', 'Bowler', 'approved', 22, '2001-09-03', 'Mumbai', 'Female'],
    ['Imran Shaikh', '9820011203', 'All-rounder', 'approved', 20, '1998-01-27', 'Mumbai', 'Male'],
    ['Joseph D’Souza', '9820011204', 'Wicketkeeper', 'approved', 17, '2000-11-15', 'Vasai', 'Male'],
    ['Karan Mehta', '9820011205', 'Batsman', 'rejected', 16, '2004-06-30', 'Navi Mumbai', 'Male'],
    ['Priya Nair', '9820011206', 'All-rounder', 'submitted', 9, '2002-02-18', 'Thane', 'Female'],
    ['Rohan Patil', TEST.player[0], 'Batsman', 'submitted', 6, '2002-08-21', 'Mumbai', 'Male'],
    ['Vikram Yadav', '9820011208', 'Bowler', 'correction', 6, '1999-12-05', 'Kalyan', 'Male'],
    ['Aditya Joshi', '9820011209', 'Bowler', 'submitted', 4, '2005-03-09', 'Pune', 'Male'],
    ['Farhan Khan', '9820011210', 'Wicketkeeper', 'payFailed', 4, '2003-07-14', 'Mumbai', 'Male'],
    ['Neha Sawant', '9820011211', 'Batsman', 'payPending', 3, '2004-10-01', 'Panvel', 'Female'],
    ['Suresh Pawar', '9820011212', '', 'kycFailed', 2, '1997-05-23', 'Nashik', 'Male'],
    ['Manav Shetty', '9820011213', '', 'kycPending', 1, '2006-01-11', 'Mumbai', 'Male'],
    ['Tejas More', '9820011214', '', 'draft', 0.2, '', '', ''],
  ];
  const players = rows.map(([name, mobile, category, stage, ago, dob, city, gender], i) => {
    const created = now - ago * day, at = created + 36e5, ref = `T${68214300 + i * 137}${4021 + i}`;
    const paid = ['approved', 'rejected', 'submitted', 'correction'].includes(stage);
    const kycOk = paid || stage.startsWith('pay');
    const payStatus = paid ? 'paid' : { payFailed: 'failed', payPending: 'pending' }[stage] || 'none';
    const pay = payStatus === 'none' ? { status: 'none' } : { status: payStatus, ref, at, amount: FEE };
    const started = stage !== 'draft';
    const p = {
      id: `CRK-${yr}-${1001 + i}`, name, mobile, email: i % 3 ? '' : name.split(' ')[0].toLowerCase() + '@example.com',
      pw: mobile === TEST.player[0] ? TEST.player[1] : 'sample-only', created, dob, gender, contact: mobile,
      emergency: started ? '98200221' + pad(i) : '', city, state: started ? 'Maharashtra' : '', address: started ? `Flat ${i + 3}, Shivaji Nagar, ${city}` : '',
      photo: started ? face(i) : '', kyc: kycOk ? { status: 'verified', masked: `XXXX-XXXX-${4310 + i * 7}`, at } : stage === 'kycFailed' ? { status: 'failed', masked: 'XXXX-XXXX-0000', at, reason: 'This Aadhaar number was not recognised. Check all 12 digits.' } : { status: 'none' },
      category, pay, txns: pay.ref ? [{ ...pay }] : [], app: paid ? stage : 'draft', note: '', notifs: [],
    };
    if (paid) { p.submittedAt = at + 6e5; p.notifs.push({ t: p.submittedAt, title: 'Application submitted', body: 'The club will review it and update you here.', tone: 'blue', read: false }); }
    if (pay.status === 'paid') p.notifs.push({ t: at, title: 'Payment received', body: `₹${FEE} confirmed. Reference ${ref}.`, tone: 'green', read: false });
    if (stage === 'correction') p.note = 'Your photo is too dark. Please upload a clear, front-facing one.';
    if (stage === 'rejected') p.note = 'This player is already registered under another ID.';
    if (['approved', 'rejected', 'correction'].includes(stage)) p.decidedAt = at + day;
    return p;
  });
  const audit = players.filter((p) => p.decidedAt).map((p) => ({ t: p.decidedAt, who: 'Admin', text: { approved: 'Approved ', rejected: 'Rejected ', correction: 'Asked for a correction from ' }[p.app] + p.id })).sort((a, b) => b.t - a.t);
  return { players, audit, seq: 1000 + rows.length };
}
