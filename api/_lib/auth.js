'use strict';
const crypto = require('crypto');
const { HttpError } = require('./util');
const COOKIE = 'wl_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 дней

let warned = false;
function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.VERCEL) throw new Error('Не задана переменная окружения SESSION_SECRET (случайная строка от 32 символов).');
  if (!warned) { console.warn('[auth] SESSION_SECRET не задан — используется временный ключ разработки'); warned = true; }
  return 'dev-only-secret-do-not-use-in-production';
}

/* ---------- пароли ---------- */
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, (e, k) => e ? rej(e) : res(k)));
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt);
  return 's1$' + salt.toString('hex') + '$' + key.toString('hex');
}
async function verifyPassword(pw, stored) {
  if (!stored || !stored.startsWith('s1$')) return false;
  const [, saltHex, keyHex] = stored.split('$');
  const key = await scrypt(pw, Buffer.from(saltHex, 'hex'));
  const want = Buffer.from(keyHex, 'hex');
  return want.length === key.length && crypto.timingSafeEqual(key, want);
}
/* старый формат из прежней версии: sha256("логин:пароль") — принимаем один раз и сразу заменяем на scrypt */
const legacyHash = (login, pw) => crypto.createHash('sha256').update(login + ':' + pw).digest('hex');

/* ---------- шифрование «пароля для выгрузки» (виден только Администратору) ---------- */
const dataKey = () => crypto.createHash('sha256').update('wl-data|' + secret()).digest();
function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', dataKey(), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map(b => b.toString('base64url')).join('.');
}
function decrypt(enc) {
  try {
    const [iv, tag, ct] = enc.split('.').map(s => Buffer.from(s, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', dataKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  } catch (e) { return null; }
}

/* ---------- сессии (подписанная cookie) ---------- */
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sig = data => crypto.createHmac('sha256', secret()).update(data).digest('base64url');
function sign(payload) { const d = b64(payload); return d + '.' + sig(d); }
function verify(token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [d, s] = token.split('.');
  const want = Buffer.from(sig(d)), got = Buffer.from(s || '');
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(d, 'base64url').toString('utf8'));
    return p.exp > Date.now() ? p : null;
  } catch (e) { return null; }
}
function parseCookies(h) {
  const o = {};
  String(h || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return o;
}
function isHttps(req) { return req.headers['x-forwarded-proto'] === 'https' || !!process.env.VERCEL; }
function sessionCookie(req, userId, sv) {
  const token = sign({ uid: userId, sv: sv || 0, exp: Date.now() + MAX_AGE * 1000 });
  return COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + MAX_AGE + (isHttps(req) ? '; Secure' : '');
}
function clearCookie(req) {
  return COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (isHttps(req) ? '; Secure' : '');
}
/* текущий пользователь по cookie; проверяет, что учётка существует, не заблокирована и пароль не менялся */
async function currentUser(req, store) {
  const p = verify(parseCookies(req.headers.cookie)[COOKIE]);
  if (!p) throw new HttpError(401, 'unauthenticated');
  const u = await store.get('members', p.uid);
  if (!u || (u.sv || 0) !== (p.sv || 0)) throw new HttpError(401, 'unauthenticated');
  if (u.blocked) throw new HttpError(403, 'blocked', { role: u.role });
  return Object.assign({}, u, { id: p.uid });
}
module.exports = { hashPassword, verifyPassword, legacyHash, encrypt, decrypt, sessionCookie, clearCookie, currentUser };
