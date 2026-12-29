import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { q, one } from './db.js';

/* An error the person should see. `fields` maps form fields to messages. */
export class Oops extends Error { constructor(status, message, fields) { super(message); this.status = status; this.fields = fields; } }

export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const hashPassword = (p) => bcrypt.hash(p, 11);
const decoy = bcrypt.hashSync('nobody has this password', 11);
export const checkPassword = async (p, hash) => (await bcrypt.compare(String(p), hash || decoy)) && !!hash; // same time whether or not the account exists
export const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(String(a))), Buffer.from(sha(String(b))));

/* ---------- sessions: random token in the cookie, only its hash in the database ---------- */
const LIFE = { player: 30 * 864e5, admin: 8 * 36e5, code: 5 * 60e3 };
const cookieName = (kind) => (config.prod ? '__Host-' : '') + 'kcc_' + kind;
const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: config.prod, path: '/' };
const readCookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
export async function startSession(res, kind, owner) {
  const token = crypto.randomBytes(32).toString('base64url');
  await q('INSERT INTO sessions VALUES (?,?,?,?)', [sha(token), kind, owner, Date.now() + LIFE[kind]]);
  res.cookie(cookieName(kind), token, { ...cookieOpts, maxAge: LIFE[kind] });
}
export async function session(req, kind) {
  const token = readCookie(req, cookieName(kind));
  if (!token) return null;
  return await one('SELECT * FROM sessions WHERE token=? AND kind=? AND expires>?', [sha(token), kind, Date.now()]) || null;
}
export async function endSession(req, res, kind) {
  const token = readCookie(req, cookieName(kind));
  if (token) await q('DELETE FROM sessions WHERE token=?', [sha(token)]);
  res.clearCookie(cookieName(kind), cookieOpts);
}
export const endAllSessions = (kind, owner, except = '') => q('DELETE FROM sessions WHERE kind=? AND owner=? AND token<>?', [kind, owner, except]);

/* ---------- rate limits, kept in the database so restarts don't reset them ---------- */
export async function limit(name, max, minutes, message) {
  const k = sha(name), now = Date.now();
  await q('INSERT INTO throttle VALUES (?,1,?) ON DUPLICATE KEY UPDATE n=IF(resets<?,1,n+1), resets=IF(resets<?,?,resets)', [k, now + minutes * 6e4, now, now, now + minutes * 6e4]);
  const row = await one('SELECT n, resets FROM throttle WHERE k=?', [k]);
  if (row.n > max) throw new Oops(429, message || `Too many tries. Wait ${Math.max(1, Math.ceil((row.resets - now) / 6e4))} minutes and try again.`);
}
export const clearLimit = (name) => q('DELETE FROM throttle WHERE k=?', [sha(name)]);
export async function cleanUp() { await q('DELETE FROM throttle WHERE resets<?', [Date.now()]); await q('DELETE FROM sessions WHERE expires<?', [Date.now()]); }

/* ---------- TOTP (RFC 6238), works with any authenticator app ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newTotpKey = () => Array.from(crypto.randomBytes(32), (b) => B32[b & 31]).join('');
export function totpAt(key, step) {
  let bits = ''; for (const c of key) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))), msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', secret).update(msg).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const stepNow = () => Math.floor(Date.now() / 30000);
/* Each code works once, and one step early or late to allow for slow clocks. */
export async function useTotp(admin, code) {
  const key = open(admin.totp), now = stepNow();
  const step = [now, now - 1, now + 1].find((s) => same(totpAt(key, s), code));
  if (!step) return false;
  return (await q('UPDATE admins SET totp_step=? WHERE id=? AND totp_step<?', [step, admin.id, step])).affectedRows === 1;
}
const key = Buffer.from(config.appKey, 'hex');
export function seal(text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); }
export function open(sealed) { const b = Buffer.from(sealed, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8'); }

export const audit = (who, text, c) => q('INSERT INTO audit (t,who,text) VALUES (?,?,?)', [Date.now(), who, text.slice(0, 800)], c);
