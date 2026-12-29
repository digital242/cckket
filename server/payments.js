import crypto from 'node:crypto';
import { FEE } from './config.js';
import { q, one, tx } from './db.js';
import { Oops, audit } from './security.js';
import { OPEN, READY, notify } from './players.js';
import { pay } from './providers.js';

const ORDER_LIFE = 30 * 6e4;

export async function startPayment(player) {
  if (player.pay_status === 'paid') throw new Oops(409, 'Your fee is already paid.');
  // Ask about earlier orders first, so nobody is asked to pay twice.
  for (const o of await q('SELECT order_id FROM payments WHERE player_id=? AND closed=0', [player.id])) await reconcile(o.order_id);
  const orderId = `${player.code}-${crypto.randomBytes(5).toString('hex')}`;
  const plan = await tx(async (c) => {
    const p = await one(`SELECT * FROM players WHERE id=? AND ${OPEN} AND ${READY.category} FOR UPDATE`, [player.id], c); // one at a time per player
    if (!p) throw new Oops(409, 'Finish the earlier steps before you pay.');
    if (p.pay_status === 'paid') return { paid: true };
    const live = await one(`SELECT * FROM payments WHERE player_id=? AND closed=0 AND session_id IS NOT NULL AND created>? ORDER BY id DESC LIMIT 1`, [p.id, Date.now() - ORDER_LIFE + 3 * 6e4], c);
    if (live) return { orderId: live.order_id, session: live.session_id };
    const now = Date.now();
    await q('INSERT INTO payments (player_id,order_id,amount,created,updated) VALUES (?,?,?,?,?)', [p.id, orderId, FEE, now, now], c);
    return { orderId, player: p, expires: now + ORDER_LIFE };
  });
  if (plan.paid || plan.session) return plan;
  try {
    const session = await pay.createOrder(plan);
    await q('UPDATE payments SET session_id=? WHERE order_id=?', [session, orderId]);
    return { orderId, session };
  } catch (e) {
    console.error('createOrder', e.message);
    if (e.http) await q('DELETE FROM payments WHERE order_id=?', [orderId]); // refused outright; a timeout is left for the sweep
    throw new Oops(502, 'The payment service isn’t responding. No money was taken. Try again in a few minutes.');
  }
}

/* The only place that marks a fee as paid, and only on the gateway's own answer, never on what a phone or a webhook body says. */
export async function reconcile(orderId) {
  const row = await one('SELECT * FROM payments WHERE order_id=?', [orderId]);
  if (!row || row.closed) return;
  let r;
  try { r = await pay.getOrder(orderId); } catch (e) {
    if (e.http !== 404) throw e;
    if (Date.now() - row.created > ORDER_LIFE) await q('DELETE FROM payments WHERE id=? AND closed=0', [row.id]); // the order never reached the gateway
    return;
  }
  await tx(async (c) => {
    const p = await one('SELECT id, code, pay_status FROM players WHERE id=? FOR UPDATE', [row.player_id], c);
    const now = await one('SELECT * FROM payments WHERE id=? FOR UPDATE', [row.id], c);
    if (now.closed || (now.status === r.status && !r.closed && now.ref === r.ref)) return;
    await q('UPDATE payments SET status=?, closed=?, ref=?, updated=? WHERE id=?', [r.status, r.closed ? 1 : 0, r.ref, Date.now(), row.id], c);
    if (now.status === r.status) return;
    if (r.status === 'paid' && p.pay_status === 'paid') {
      await audit('Payment gateway', `REFUND NEEDED: ${p.code} paid twice. Second order ${orderId}, ref ${r.ref}`, c);
      return notify(p.id, 'You paid twice', `The club has been told about the second payment, ref ${r.ref}.`, 'amber', c);
    }
    if (p.pay_status === 'paid' || r.status === 'created') return;
    await q('UPDATE players SET pay_status=? WHERE id=?', [r.status, p.id], c);
    await audit('Payment gateway', `₹${FEE} ${r.status} for ${p.code}, ref ${r.ref || orderId}`, c);
    if (r.status === 'paid') await notify(p.id, 'Payment received', `₹${FEE} confirmed. Reference ${r.ref}.`, 'green', c);
    if (r.status === 'failed') await notify(p.id, 'Payment failed', 'No fee was recorded. You can try again.', 'red', c);
  });
}
export async function checkPlayer(playerId) {
  for (const o of await q('SELECT order_id FROM payments WHERE player_id=? AND closed=0', [playerId])) await reconcile(o.order_id);
}
export async function sweepPayments() {
  for (const o of await q('SELECT order_id FROM payments WHERE closed=0 AND created<? ORDER BY updated LIMIT 30', [Date.now() - 3 * 6e4])) await reconcile(o.order_id).catch((e) => console.error('sweep', o.order_id, e.message));
}
