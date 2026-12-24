'use strict';
const crypto = require('crypto');
const { wrap, send, readJson, checkOrigin, clientIp, HttpError } = require('./_lib/util');
const { getStore, bootstrapAdmin } = require('./_lib/ctx');
const { verifyPassword, legacyHash, hashPassword, encrypt, sessionCookie } = require('./_lib/auth');

module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method');
  checkOrigin(req);
  const b = await readJson(req, 10000);
  const login = String(b.login || '').trim().toLowerCase(), pw = String(b.password || '');
  if (!login || !pw) throw new HttpError(400, 'invalid');
  const store = getStore();
  await bootstrapAdmin(store);
  // защита от подбора пароля: по IP и по логину
  const n1 = await store.hit('ip:' + clientIp(req), 900);
  const n2 = await store.hit('u:' + crypto.createHash('sha256').update(login).digest('hex').slice(0, 16), 900);
  if (n1 > 60 || n2 > 10) throw new HttpError(429, 'too_many');
  const all = await store.all('members');
  const entry = Object.entries(all).find(([, m]) => (m.email || '').toLowerCase() === login);
  if (!entry) throw new HttpError(404, 'not_registered');
  const [id, u] = entry;
  let ok = false, upgrade = false;
  if (u.pwHash) ok = await verifyPassword(pw, u.pwHash);
  else if (u.ph) { ok = legacyHash(login, pw) === u.ph; upgrade = ok; } // пароль из прежней версии: принимаем и сразу пересохраняем надёжным хешем
  if (!ok) throw new HttpError(401, 'bad_password');
  if (u.blocked) throw new HttpError(403, 'blocked', { role: u.role });
  const next = Object.assign({}, u, { last: new Date().toISOString() });
  if (upgrade) { next.pwHash = await hashPassword(pw); next.pwEnc = encrypt(pw); delete next.ph; delete next.pw; }
  await store.set('members', id, next);
  send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, id, next.sv || 0) });
});
