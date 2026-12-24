'use strict';
/* Перенос данных из прежней версии (claude.ai) в базу. Пароли из старой версии:
 *  • «pw» (открытый текст) → надёжный хеш + шифрованная копия, открытый текст не сохраняется;
 *  • «ph» (старый хеш) → сохраняется как есть и заменяется надёжным хешем при первом входе пользователя. */
const { HttpError } = require('./util');
const { hashPassword, encrypt } = require('./auth');

const pick = (o, keys) => { const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = o[k]; return r; };

async function importData(store, data, force) {
  if (!data || typeof data !== 'object') throw new HttpError(400, 'bad_data');
  const existing = await store.all('members');
  if (Object.keys(existing).length && !force) throw new HttpError(409, 'not_empty');
  const sum = { members: 0, songs: 0, services: 0, lists: 0, droppedFiles: 0 };

  let maxUid = 0;
  for (const [id, m] of Object.entries(data.members || {})) {
    const roles = (m.roles && m.roles.length) ? m.roles : (m.role ? [m.role] : []);
    const doc = Object.assign(pick(m, ['email', 'name', 'photo', 'canEdit', 'uid', 'city', 'church', 'blocked', 'last', 'theme', 'accent', 'seen']), {
      email: String(m.email || '').trim().toLowerCase(), roles, role: m.role || roles[0] || '', sv: 0
    });
    if (m.pw) { doc.pwHash = await hashPassword(m.pw); doc.pwEnc = encrypt(m.pw); }
    else if (m.pwHash) { doc.pwHash = m.pwHash; if (m.pwEnc) doc.pwEnc = m.pwEnc; }
    else if (m.ph) doc.ph = m.ph;
    if (!doc.email) continue;
    maxUid = Math.max(maxUid, doc.uid || 0);
    await store.set('members', id, doc); sum.members++;
  }
  await store.setMin('uid', maxUid);

  for (const [id, s] of Object.entries(data.songs || {})) {
    const doc = Object.assign({}, s);
    doc.sections = (s.sections || []).map(x => {
      const o = Object.assign({}, x);
      if (o.f && !o.f.url) { delete o.f; sum.droppedFiles++; } // файлы из claude.ai перенести нельзя — загрузите MP3 заново
      return o;
    });
    await store.set('songs', id, doc); sum.songs++;
  }
  for (const [id, s] of Object.entries(data.services || {})) { await store.set('services', id, s); sum.services++; }
  for (const [id, l] of Object.entries(data.lists || {})) { await store.set('lists', id, l); sum.lists++; }
  return sum;
}
module.exports = { importData };
