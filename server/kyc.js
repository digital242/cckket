import crypto from 'node:crypto';
import { q, one, tx } from './db.js';
import { Oops, audit } from './security.js';
import { OPEN, READY, notify } from './players.js';
import { kyc } from './providers.js';

/* Two names match when every word of the shorter one appears in the longer: "Rohan Patil" and "Rohan Suresh Patil". */
export function sameName(a, b) {
  const words = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  let [x, y] = [words(a), words(b)]; if (x.length > y.length) [x, y] = [y, x];
  if (!x.length || (x.length === 1 && y.length > 1)) return false;
  const rest = [...y]; return x.every((w) => { const i = rest.indexOf(w); if (i < 0) return false; rest.splice(i, 1); return true; });
}

export async function startKyc(player) {
  const ref = `${player.code}-${crypto.randomBytes(6).toString('hex')}`;
  const r = await q(`UPDATE players SET kyc_status='pending', kyc_ref=?, kyc_consent=?, kyc_reason=NULL WHERE id=? AND ${OPEN} AND ${READY.profile} AND kyc_status<>'verified'`, [ref, Date.now(), player.id]);
  if (!r.affectedRows) throw new Oops(409, 'Finish your profile and photo first.');
  try { const url = await kyc.start(ref); await audit(player.code, 'Gave consent and started the Aadhaar check'); return { url, ref }; } catch (e) {
    console.error('kyc start', e.message);
    await q(`UPDATE players SET kyc_status='none', kyc_ref=NULL WHERE id=? AND kyc_ref=?`, [player.id, ref]);
    throw new Oops(502, 'DigiLocker isn’t responding. Try again in a few minutes.');
  }
}

export async function finishKyc(player) {
  if (player.kyc_status !== 'pending' || !player.kyc_ref) return;
  let r;
  try { r = await kyc.check(player.kyc_ref); } catch (e) { console.error('kyc check', e.message); throw new Oops(502, 'We couldn’t reach DigiLocker. Your check isn’t lost. Try again in a minute.'); }
  if (r.state === 'waiting') return;
  await tx(async (c) => {
    const p = await one(`SELECT * FROM players WHERE id=? AND kyc_ref=? AND kyc_status='pending' FOR UPDATE`, [player.id, player.kyc_ref], c);
    if (!p) return;
    let reason = '';
    if (r.state === 'stopped') reason = 'The DigiLocker check was cancelled or ran out of time.';
    else if (!/^\d{4}$/.test(r.last4)) reason = 'DigiLocker didn’t return your Aadhaar details. Try again.';
    else if (!sameName(r.name, p.name)) reason = `The name on your Aadhaar doesn’t match your profile name, ${p.name}.`;
    else if (r.dob !== p.dob) reason = 'The date of birth on your Aadhaar doesn’t match your profile.';
    else {
      const twins = await q(`SELECT kyc_name FROM players WHERE kyc_status='verified' AND kyc_last4=? AND dob=? AND id<>?`, [r.last4, r.dob, p.id], c);
      if (twins.some((t) => t.kyc_name.toLowerCase() === r.name.toLowerCase())) reason = 'This Aadhaar is already used by another player account. Log in to that account, or ask the club for help.';
    }
    await q('UPDATE players SET kyc_status=?, kyc_last4=?, kyc_name=?, kyc_at=?, kyc_reason=?, kyc_ref=NULL WHERE id=?', [reason ? 'failed' : 'verified', r.last4 || null, reason ? null : r.name, Date.now(), reason || null, p.id], c);
    await audit(p.code, reason ? 'Aadhaar check failed' : 'Aadhaar verified', c);
    await notify(p.id, reason ? 'Aadhaar check failed' : 'Aadhaar verified', reason || 'Your identity check is complete.', reason ? 'red' : 'green', c);
  });
}
