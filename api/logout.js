'use strict';
const { wrap, send, checkOrigin, HttpError } = require('./_lib/util');
const { clearCookie } = require('./_lib/auth');
module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method');
  checkOrigin(req);
  send(res, 200, { ok: true }, { 'Set-Cookie': clearCookie(req) });
});
