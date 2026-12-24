'use strict';
const { wrap, send, HttpError } = require('./_lib/util');
const { makeCtx } = require('./_lib/ctx');
const { isAdmin } = require('./_lib/rules');
const { decrypt } = require('./_lib/auth');

/* Данные для Excel: только Администратор. Пароль расшифровывается на сервере и нигде не хранится открытым текстом. */
module.exports = wrap(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method');
  const ctx = await makeCtx(req);
  if (!isAdmin(ctx.user)) throw new HttpError(403, 'forbidden');
  const all = await ctx.members();
  const rows = Object.values(all).sort((a, b) => (a.uid || 99999) - (b.uid || 99999)).map(m => ({
    uid: m.uid || '', name: m.name || '', city: m.city || '', church: m.church || '', email: m.email || '',
    password: m.pwEnc ? (decrypt(m.pwEnc) || '') : ''
  }));
  send(res, 200, { rows });
});
