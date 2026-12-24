'use strict';
const { wrap, send, HttpError } = require('./_lib/util');
const { makeCtx } = require('./_lib/ctx');
const { viewFor } = require('./_lib/rules');

/* Отдаёт текущему пользователю только то, что ему разрешено видеть. ?rev=N — если база не менялась, вернёт {same:true}. */
module.exports = wrap(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method');
  const ctx = await makeCtx(req);
  const want = Number(new URL(req.url, 'http://x').searchParams.get('rev'));
  const rev = await ctx.store.rev();
  if (Number.isFinite(want) && want === rev) return send(res, 200, { same: true, rev, me: { id: ctx.user.id } });
  const snap = await ctx.store.snapshot();
  send(res, 200, Object.assign({ rev: snap.rev, me: { id: ctx.user.id } }, viewFor(ctx.user, snap)));
});
