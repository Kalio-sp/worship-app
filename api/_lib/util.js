'use strict';
class HttpError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || {}; }
}
function send(res, status, obj, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (headers) for (const k of Object.keys(headers)) res.setHeader(k, headers[k]);
  res.end(JSON.stringify(obj));
}
async function readBody(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) throw new HttpError(413, 'too_large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function readJson(req, limit = 1000000) {
  if (!/application\/json/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'bad_content_type');
  const b = await readBody(req, limit);
  if (!b.length) return {};
  try { return JSON.parse(b.toString('utf8')); } catch (e) { throw new HttpError(400, 'bad_json'); }
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
}
/* CSRF: state-changing requests must come from the same site */
function checkOrigin(req) {
  const o = req.headers.origin;
  if (!o) return;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  let ok = false;
  try { ok = new URL(o).host === host; } catch (e) { ok = false; }
  if (!ok) throw new HttpError(403, 'bad_origin');
}
function wrap(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (e instanceof HttpError) send(res, e.status, Object.assign({ error: e.code }, e.extra));
      else { console.error(e); send(res, 500, { error: 'server_error' }); }
    }
  };
}
module.exports = { HttpError, send, readBody, readJson, clientIp, checkOrigin, wrap };
