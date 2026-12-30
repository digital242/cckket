/* Sample players for a preview or local work. Refuses to run beside real services or real players.
   Run with `npm run seed`, or set SEED_SAMPLES=yes to fill an empty database when the app starts. */
import { config, FEE } from './config.js';
import { pathToFileURL } from 'node:url';
import { migrate, pool, q, one } from './db.js';
import { hashPassword, audit } from './security.js';
import { nextCode, notify } from './players.js';

export async function seed() {
  if (config.payProvider !== 'test' || config.kycProvider !== 'test') return 'Seeding is only for test providers.';
  if ((await one('SELECT COUNT(*) AS n FROM players')).n) return 'There are already players, so no samples were added.';
  const pw = await hashPassword('password123'), day = 864e5;
  const rows = [
    ['Aarav Deshmukh', '9820011201', 'Batsman', 'approved', 24, '2003-04-12', 'Thane', 'Male'], ['Sneha Kulkarni', '9820011202', 'Bowler', 'approved', 22, '2001-09-03', 'Mumbai', 'Female'],
    ['Imran Shaikh', '9820011203', 'All-rounder', 'approved', 20, '1998-01-27', 'Mumbai', 'Male'], ['Karan Mehta', '9820011205', 'Batsman', 'rejected', 16, '2004-06-30', 'Navi Mumbai', 'Male'],
    ['Priya Nair', '9820011206', 'All-rounder', 'submitted', 9, '2002-02-18', 'Thane', 'Female'], ['Rohan Patil', '9820112233', 'Batsman', 'submitted', 6, '2002-08-21', 'Mumbai', 'Male'],
    ['Vikram Yadav', '9820011208', 'Bowler', 'correction', 6, '1999-12-05', 'Kalyan', 'Male'], ['Farhan Khan', '9820011210', 'Wicketkeeper', 'payment', 4, '2003-07-14', 'Mumbai', 'Male'], ['Tejas More', '9820011214', '', 'draft', 1, null, '', ''],
  ];
  for (const [i, [name, mobile, category, stage, ago, dob, city, gender]] of rows.entries()) {
    const t = Date.now() - ago * day, code = await nextCode(), full = stage !== 'draft', paid = full && stage !== 'payment';
    const note = { correction: 'Your photo is too dark. Please upload a clear, front-facing one.', rejected: 'This player is already registered under another ID.' }[stage] || '';
    const { insertId: id } = await q('INSERT INTO players SET ?', [{ code, name, mobile, contact: mobile, pw_hash: pw, created: t, dob, gender, city, category, emergency: full ? '98200221' + (10 + i) : '', address: full ? `Flat ${i + 3}, Shivaji Nagar` : '', state: full ? 'Maharashtra' : '', photo_v: 0, kyc_status: full ? 'verified' : 'none', kyc_last4: full ? String(4310 + i * 7) : null, kyc_name: full ? name : null, kyc_at: full ? t : null, pay_status: paid ? 'paid' : 'none', app: paid ? stage : 'draft', note, submitted: paid ? t : null, decided: ['approved', 'rejected', 'correction'].includes(stage) ? t + day : null }]);
    if (paid) await q('INSERT INTO payments SET ?', [{ player_id: id, order_id: `${code}-seed`, status: 'paid', closed: 1, ref: `TEST${1000 + i}`, amount: FEE, created: t, updated: t }]);
    await notify(id, 'Account created', `Your Player ID is ${code}.`);
}
await audit('Seed', `Added ${rows.length} sample players`);
return `Added ${rows.length} sample players. Log in as 9820112233 / password123.`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { await migrate(); console.log(await seed()); await pool.end(); }
