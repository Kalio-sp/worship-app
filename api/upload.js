'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { wrap, send, readBody, checkOrigin, HttpError } = require('./_lib/util');
const { makeCtx } = require('./_lib/ctx');
const { canEditSongs } = require('./_lib/rules');

const LIMIT = 4 * 1024 * 1024; // лимит тела запроса у функций Vercel — 4,5 МБ

/* Загрузка MP3 для песни. Продакшн: Vercel Blob (BLOB_READ_WRITE_TOKEN). Локально: папка .data/files */
module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method');
  checkOrigin(req);
  const ctx = await makeCtx(req);
  if (!canEditSongs(ctx.user)) throw new HttpError(403, 'forbidden');
  const buf = await readBody(req, LIMIT);
  const isMp3 = buf.length > 4 && (buf.slice(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0));
  if (!isMp3) throw new HttpError(415, 'not_mp3');
  const id = crypto.randomBytes(12).toString('hex');
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = require('@vercel/blob');
    const r = await put('songs/' + id + '.mp3', buf, { access: 'public', contentType: 'audio/mpeg', token: process.env.BLOB_READ_WRITE_TOKEN });
    return send(res, 200, { id, url: r.url });
  }
  if (process.env.VERCEL) throw new HttpError(501, 'storage_not_configured');
  const dir = path.join(process.cwd(), '.data', 'files');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.mp3'), buf);
  send(res, 200, { id, url: '/_files/' + id + '.mp3' });
});
