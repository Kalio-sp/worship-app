'use strict';
const crypto = require('crypto');
const { wrap, send, readJson, HttpError } = require('./_lib/util');
const { getStore } = require('./_lib/ctx');
const { importData } = require('./_lib/importer');

/* Разовый перенос данных. Работает только если задана переменная IMPORT_TOKEN (после переноса удалите её).
 * curl -X POST https://<сайт>/api/import -H "Authorization: Bearer <IMPORT_TOKEN>" -H "Content-Type: application/json" --data @worship-data-export.json
 * В пустую базу — без параметров; если база уже не пуста (например, вы успели войти) — добавьте ?force=1 */
module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method');
  const token = process.env.IMPORT_TOKEN;
  if (!token || token.length < 16) throw new HttpError(404, 'not_found');
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got), b = Buffer.from(token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'unauthenticated');
  const force = new URL(req.url, 'http://x').searchParams.get('force') === '1';
  const data = await readJson(req, 4000000);
  send(res, 200, { ok: true, imported: await importData(getStore(), data, force) });
});
