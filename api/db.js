'use strict';
const { wrap, send, readJson, checkOrigin, HttpError } = require('./_lib/util');
const { makeCtx } = require('./_lib/ctx');
const { applyOp } = require('./_lib/rules');
const { sessionCookie } = require('./_lib/auth');

/* Все изменения данных: {op:'set'|'update'|'delete', c:'members|songs|services|lists', id, data}. Права проверяются в rules.js */
module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method');
  checkOrigin(req);
  const b = await readJson(req, 1500000);
  const ctx = await makeCtx(req);
  await applyOp(ctx, b.op, b.c, b.id, b.data);
  const headers = {};
  if (ctx.reissue) { // пользователь сменил себе пароль: старые сессии закрыты, текущую продлеваем
    const u = await ctx.store.get('members', ctx.user.id);
    headers['Set-Cookie'] = sessionCookie(req, ctx.user.id, (u && u.sv) || 0);
  }
  send(res, 200, { ok: true }, headers);
});
