/* Outside services. Each has a "test" stand-in with the same functions.
   Cashfree paths and fields come from its published SDKs: cashfree-pg 6.0.6 and cashfree-verification 4.0.1. */
import crypto from 'node:crypto';
import { config, FEE } from './config.js';

async function call(product, method, path, body, extra = {}) {
  const kyc = product === 'verification', [id, secret] = kyc ? config.cashfree.kyc : config.cashfree.pg;
  const r = await fetch(`${config.cashfree.host}/${product}${path}`, {
    method, signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-client-id': id, 'x-client-secret': secret, 'x-api-version': kyc ? '2023-12-18' : '2026-01-01', ...extra },
    body: body && JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`Cashfree ${product} ${path.split('?')[0]} ${r.status} ${data.code || ''} ${data.message || ''}`); e.http = r.status; throw e; }
  return { ...data, httpStatus: r.status, list: Array.isArray(data) ? data : undefined };
}

const cashfreePay = {
  async createOrder({ orderId, player, expires }) {
    const o = await call('pg', 'POST', '/orders', {
      order_id: orderId, order_amount: FEE, order_currency: 'INR', order_note: `Registration fee ${player.code}`, order_expiry_time: new Date(expires).toISOString(),
      customer_details: { customer_id: player.code.replace(/\W/g, ''), customer_phone: player.contact, customer_name: player.name, ...(player.email && { customer_email: player.email }) },
      order_meta: { return_url: `${config.baseUrl}/return/pay`, notify_url: `${config.baseUrl}/api/webhooks/cashfree`, payment_methods: 'upi' },
    }, { 'x-idempotency-key': orderId });
    return o.payment_session_id;
  },
  /* What the gateway itself says about an order. Returns { status, closed, ref }. */
  async getOrder(orderId) {
    const o = await call('pg', 'GET', `/orders/${encodeURIComponent(orderId)}`);
    const tries = (await call('pg', 'GET', `/orders/${encodeURIComponent(orderId)}/payments`)).list || [];
    if (o.order_status === 'PAID') {
      const ok = tries.find((t) => t.payment_status === 'SUCCESS');
      if (Number(o.order_amount) !== FEE || o.order_currency !== 'INR') throw new Error(`Order ${orderId} was paid with the wrong amount: ${o.order_amount} ${o.order_currency}`);
      return { status: 'paid', closed: true, ref: String(ok?.bank_reference || ok?.cf_payment_id || o.cf_order_id) };
    }
    const closed = o.order_status !== 'ACTIVE';
    const waiting = tries.find((t) => t.payment_status === 'PENDING'), tried = tries.length > 0;
    return { status: waiting ? 'pending' : tried ? 'failed' : closed ? 'failed' : 'created', closed: closed && !waiting, ref: String((waiting || tries[0])?.cf_payment_id || '') };
  },
  /* Signature = base64(HMAC-SHA256(timestamp + raw body, secret)). Returns the order ID, or null if it is not genuine. */
  readWebhook(headers, raw) {
    const mine = crypto.createHmac('sha256', config.cashfree.pg[1]).update(String(headers['x-webhook-timestamp'] || '')).update(raw).digest();
    const theirs = Buffer.from(String(headers['x-webhook-signature'] || ''), 'base64');
    if (theirs.length !== mine.length || !crypto.timingSafeEqual(mine, theirs)) return null;
    return { orderId: JSON.parse(raw.toString('utf8'))?.data?.order?.order_id || '' };
  },
};

const digits = (s) => String(s || '').replace(/\D/g, '');
function isoDate(s) { // DigiLocker gives DD-MM-YYYY or DD/MM/YYYY
  let m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s || ''); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[0] : '';
}
const cashfreeKyc = {
  async start(ref) {
    const r = await call('verification', 'POST', '/digilocker', { verification_id: ref, document_requested: ['AADHAAR'], redirect_url: `${config.baseUrl}/return/kyc` });
    if (!/^https:\/\//.test(r.url || '')) throw new Error('DigiLocker returned no link');
    return r.url;
  },
  /* Returns { state: 'waiting' | 'stopped' | 'done', name, dob, last4 }. The Aadhaar number, photo and address are dropped here. */
  async check(ref) {
    const vid = encodeURIComponent(ref), s = String((await call('verification', 'GET', `/digilocker?verification_id=${vid}`)).status || '').toUpperCase();
    if (/EXPIRED|DENIED|FAIL|REJECT|CANCEL/.test(s)) return { state: 'stopped' };
    if (s !== 'AUTHENTICATED') return { state: 'waiting' };
    const d = await call('verification', 'GET', `/digilocker/document/AADHAAR?verification_id=${vid}`);
    if (d.httpStatus === 202 || !d.name) return { state: 'waiting' };
    return { state: 'done', name: String(d.name).trim(), dob: isoDate(d.dob), last4: digits(d.uid).slice(-4) };
  },
};

/* ---------- test stand-ins ---------- */
const faked = new Map();
export const fake = (id, result) => faked.set(id, result);
const testPay = {
  createOrder: async () => 'test-session',
  getOrder: async (id) => { const s = faked.get(id) || 'created'; return { status: s, closed: s === 'paid', ref: s === 'created' ? '' : 'TEST' + digits(id).slice(-8) }; },
  readWebhook: () => null,
};
const testKyc = { start: async () => '', check: async (ref) => faked.get(ref) || { state: 'waiting' } };

export const pay = config.payProvider === 'cashfree' ? cashfreePay : testPay;
export const kyc = config.kycProvider === 'cashfree' ? cashfreeKyc : testKyc;
