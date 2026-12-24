'use strict';
/* Интеграционные тесты сервера: запускает dev-server с временной базой и проверяет вход, видимость данных и права по ролям.  npm test */
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PORT = 3199, BASE = 'http://localhost:' + PORT;
const DATA = path.join(os.tmpdir(), 'wl-test-' + process.pid + '.json');
const ADMIN_PW = 'AdminPass-123';
let pass = 0, fail = 0;
const uuid = () => crypto.randomUUID();
const ok = (c, name, extra) => { if (c) { pass++; } else { fail++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra) : ''); } };

async function call(method, url, { body, cookie, headers, raw } = {}) {
  const h = Object.assign({}, headers);
  if (cookie) h.Cookie = cookie;
  if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers: h, body: raw ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch (e) { /* не JSON */ }
  const sc = r.headers.get('set-cookie');
  return { status: r.status, json, cookie: sc ? sc.split(';')[0] : null };
}
const login = async (l, p) => (await call('POST', '/api/login', { body: { login: l, password: p } }));
const db = (cookie, op, c, id, data) => call('POST', '/api/db', { cookie, body: { op, c, id, data } });
const sync = cookie => call('GET', '/api/sync?rev=-1', { cookie });

(async () => {
  try { fs.unlinkSync(DATA); } catch (e) { /* нет файла */ }
  let mock = null;
  const rawDb = () => mock ? mock.dump() : fs.readFileSync(DATA, 'utf8');
  if (process.env.USE_MOCK_REDIS) { mock = await require('./mock-upstash')(3190); console.log('(хранилище: имитация Upstash Redis)'); }
  const srv = spawn('node', ['dev-server.js'], { env: Object.assign({}, process.env, mock ? { KV_REST_API_URL: 'http://localhost:3190', KV_REST_API_TOKEN: 'mock-token' } : {}, { PORT, WL_DATA_FILE: DATA, ADMIN_PASSWORD: ADMIN_PW, IMPORT_TOKEN: 'import-token-123456789', SESSION_SECRET: 'test-secret-test-secret-test-secret', VERCEL: '' }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
  try {
    console.log('Вход');
    ok((await sync(null)).status === 401, 'sync без входа → 401');
    ok((await login('nobody', 'x')).status === 404, 'неизвестный логин → 404 not_registered');
    ok((await login('admin@worship.list', 'wrong')).status === 401, 'неверный пароль → 401');
    const a = await login('admin@worship.list', ADMIN_PW); ok(a.status === 200 && a.cookie, 'вход администратора', a);
    const A = a.cookie;
    let s = await sync(A); ok(s.status === 200 && s.json.me.id === 'admin-root', 'sync админа');
    ok(!JSON.stringify(s.json).match(/pwHash|pwEnc|"ph"/), 'в ответе нет хешей и паролей');

    console.log('Справочники и пользователи');
    ok((await db(A, 'set', 'lists', 'main', { cities: ['Фергана', 'Наманган'], churches: ['Надежда', 'Другая'], roles: ['Звукорежиссёр'] })).status === 200, 'админ сохраняет справочники');
    const org = { city: 'Фергана', church: 'Надежда' }, org2 = { city: 'Наманган', church: 'Другая' };
    const ids = { L: uuid(), H1: uuid(), H2: uuid(), M1: uuid(), M2: uuid(), E: uuid(), S: uuid() };
    const mk = (id, email, pw, roles, o, extra) => db(A, 'set', 'members', id, Object.assign({ email, password: pw, name: email, roles }, o, extra));
    ok((await mk(ids.L, 'lider', 'pass-L1', ['leader'], org)).status === 200, 'создан Лидер');
    ok((await mk(ids.H1, 'host1', 'pass-H1', ['host'], org)).status === 200, 'создан Ведущий 1');
    ok((await mk(ids.H2, 'host2', 'pass-H2', ['host'], org2)).status === 200, 'создан Ведущий 2 (другая Церковь)');
    ok((await mk(ids.M1, 'musik1', 'pass-M1', ['musician'], org)).status === 200, 'создан Музыкант 1');
    ok((await mk(ids.M2, 'musik2', 'pass-M2', ['musician'], org2)).status === 200, 'создан Музыкант 2 (другая Церковь)');
    ok((await mk(ids.E, 'editor', 'pass-E1', ['singer'], org)).status === 200, 'создан Певец');
    ok((await db(A, 'update', 'members', ids.E, { canEdit: true })).status === 200, 'админ даёт Певцу право редактировать песни');
    ok((await mk(uuid(), 'x1', 'pass-X', ['admin'], org)).status === 403, 'роль Администратор назначить нельзя');
    ok((await mk(uuid(), 'LIDER', 'pass-X', ['musician'], org)).json.error === 'dup_login', 'повтор логина (без учёта регистра) → dup_login');
    ok((await mk(uuid(), 'new', 'pass-M1', ['musician'], org)).json.error === 'dup_password', 'повтор пароля → dup_password');
    s = await sync(A);
    const uids = Object.values(s.json.members).map(m => m.uid).sort((x, y) => x - y);
    ok(uids.join() === '1,2,3,4,5,6,7', 'ID выдаются по порядку', uids);

    console.log('Лидер');
    const L = (await login('lider', 'pass-L1')).cookie;
    s = await sync(L);
    const names = Object.values(s.json.members).map(m => m.email).sort();
    ok(names.join() === 'editor,host1,lider,musik1', 'Лидер видит только свою Церковь и не видит Администратора', names);
    const r3 = await db(L, 'set', 'members', ids.S, { email: 'sing1', password: 'pass-S1', name: 'S', roles: ['singer'], city: 'Наманган', church: 'Другая' });
    ok(r3.status === 200, 'Лидер создаёт пользователя');
    s = await sync(A); ok(s.json.members[ids.S].city === 'Фергана' && s.json.members[ids.S].church === 'Надежда', 'город и Церковь нового пользователя взяты у Лидера', s.json.members[ids.S]);
    ok((await db(L, 'update', 'members', ids.M2, { name: 'Взлом' })).status === 403, 'Лидер не меняет пользователя другой Церкви');
    ok((await db(L, 'update', 'members', ids.M1, { city: 'Наманган' })).status === 403, 'Лидер не меняет город пользователя');
    ok((await db(L, 'update', 'members', 'admin-root', { name: 'x' })).status === 403, 'Лидер не меняет Администратора');
    ok((await db(L, 'update', 'members', ids.M1, { roles: ['admin'] })).status === 403, 'Лидер не назначает Администратора');
    ok((await db(L, 'update', 'members', ids.M1, { blocked: true })).status === 200, 'Лидер блокирует пользователя');
    const bl = await login('musik1', 'pass-M1'); ok(bl.status === 403 && bl.json.error === 'blocked', 'заблокированный не входит', bl);
    ok((await db(L, 'update', 'members', ids.M1, { blocked: false })).status === 200, 'Лидер снимает блокировку');
    ok((await db(L, 'set', 'lists', 'main', { cities: [] })).status === 403, 'Лидер не меняет справочники');
    ok((await call('GET', '/api/export-users', { cookie: L })).status === 403, 'Лидер не выгружает пароли');
    ok((await db(L, 'delete', 'members', 'admin-root')).status === 403, 'Лидер не удаляет Администратора');
    ok((await db(L, 'delete', 'members', ids.S)).status === 200, 'Лидер удаляет пользователя своей Церкви');

    console.log('Обычный пользователь');
    const M1 = (await login('musik1', 'pass-M1')).cookie;
    s = await sync(M1);
    ok(Object.keys(s.json.members).length === 1 && s.json.members[ids.M1], 'Музыкант видит только себя');
    ok((await db(M1, 'set', 'songs', uuid(), { title: 'Песня', sections: [] })).status === 403, 'Музыкант не добавляет песни');
    ok((await db(M1, 'update', 'members', ids.M1, { name: 'Новое имя', theme: 'dark', accent: 'blue' })).status === 200, 'Музыкант меняет имя и тему');
    ok((await db(M1, 'update', 'members', ids.M1, { roles: ['leader'] })).status === 403, 'Музыкант не меняет роль');
    ok((await db(M1, 'update', 'members', ids.M1, { blocked: false, city: 'Ташкент' })).status === 403, 'Музыкант не меняет город');
    ok((await db(M1, 'update', 'members', ids.M1, { password: 'my-new-pass' })).status === 403, 'Музыкант не меняет пароль');
    ok((await db(M1, 'update', 'members', ids.M1, { accent: 'pink' })).status === 400, 'неизвестный цвет отклонён');

    console.log('Песни');
    const sid = uuid();
    const song = { title: 'Иисус', alt: '', en: '', key: 'G', bpm: '120', sections: [{ t: 'КУПЛЕТ', x: '[G]Слова' }] };
    ok((await db(L, 'set', 'songs', sid, song)).status === 200, 'Лидер добавляет песню');
    ok((await db(L, 'set', 'songs', uuid(), Object.assign({}, song, { key: 'Z' }))).status === 400, 'неверная тональность отклонена');
    ok((await db(L, 'set', 'songs', uuid(), Object.assign({}, song, { bpm: '12x' }))).status === 400, 'bpm только цифры');
    const E = (await login('editor', 'pass-E1')).cookie;
    ok((await db(E, 'set', 'songs', sid, Object.assign({}, song, { title: 'Иисус 2' }))).status === 200, 'Певец с правом редактирования правит песню');
    s = await sync(M1); const sg = s.json.songs[sid];
    ok(sg && sg.addedBy.name === 'lider' && sg.editedBy.name === 'editor', 'автор и редактор записаны сервером', sg);
    ok((await db(M1, 'delete', 'songs', sid)).status === 403, 'Музыкант не удаляет песню');

    console.log('Служения');
    const H1 = (await login('host1', 'pass-H1')).cookie, H2 = (await login('host2', 'pass-H2')).cookie;
    const svc = uuid();
    const base = { title: 'Воскресенье', date: '2099-05-10', host: { id: ids.H2, name: 'подмена' }, musicians: [{ id: ids.M1, name: 'x' }], singers: [], comment: '' };
    ok((await db(H1, 'set', 'services', svc, base)).status === 200, 'Ведущий создаёт служение');
    s = await sync(A); const sv = s.json.services[svc];
    ok(sv && sv.host.id === ids.H1 && sv.by === ids.H1 && sv.city === 'Фергана', 'ведущим записан сам создатель, город взят у него', sv);
    ok(sv.musicians[0].name === 'musik1' || sv.musicians[0].name === 'Новое имя', 'имена участников подставлены сервером', sv.musicians);
    ok((await db(H1, 'set', 'services', uuid(), Object.assign({}, base, { musicians: [{ id: ids.M2, name: 'x' }] }))).status === 403, 'в служение нельзя добавить человека из другой Церкви');
    ok((await sync(M1)).json.services[svc], 'Музыкант своей Церкви видит служение');
    const M2 = (await login('musik2', 'pass-M2')).cookie;
    ok(!(await sync(M2)).json.services[svc], 'пользователь другой Церкви служение не видит');
    ok((await db(H2, 'update', 'services', svc, { title: 'Чужое' })).status === 403, 'чужой Ведущий не редактирует служение');
    ok((await db(L, 'update', 'services', svc, { comment: 'правка Лидера' })).status === 200, 'Лидер правит служение Ведущего своей Церкви');
    ok((await db(H1, 'update', 'services', svc, { songs: [{ id: sid, title: 'Иисус', key: 'D' }] })).status === 200, 'Ведущий добавляет песню в своё служение');
    s = await sync(A); ok(s.json.services[svc].edited && s.json.services[svc].songs.length === 1, 'метка изменения проставлена сервером');
    const old = uuid();
    await db(H1, 'set', 'services', old, Object.assign({}, base, { date: '2020-01-01' }));
    ok((await db(H1, 'update', 'services', old, { title: 'Правка' })).status === 403, 'закончившееся служение Ведущий не правит');
    ok((await db(A, 'update', 'services', old, { title: 'Правка админа' })).status === 200, 'Администратор правит закончившееся');
    ok((await db(H1, 'delete', 'services', old)).status === 200, 'Ведущий удаляет своё закончившееся служение');
    ok((await db(M1, 'set', 'services', uuid(), base)).status === 403, 'Музыкант не создаёт служения');

    console.log('Пароли и сессии');
    const ex = await call('GET', '/api/export-users', { cookie: A });
    ok(ex.status === 200 && ex.json.rows.find(r => r.email === 'admin@worship.list').password === ADMIN_PW, 'Администратор выгружает пароли');
    const ch = await db(A, 'update', 'members', 'admin-root', { password: 'NewAdminPass-9' });
    ok(ch.status === 200 && ch.cookie, 'смена своего пароля продлевает текущую сессию', ch);
    ok((await sync(A)).status === 401, 'старая сессия после смены пароля закрыта');
    ok((await sync(ch.cookie)).status === 200, 'новая сессия работает');
    ok((await login('admin@worship.list', ADMIN_PW)).status === 401, 'старый пароль не подходит');
    ok((await login('admin@worship.list', 'NewAdminPass-9')).status === 200, 'новый пароль подходит');


    console.log('Перенос данных из прежней версии');
    const tok = { Authorization: 'Bearer import-token-123456789' };
    const legacy = crypto.createHash('sha256').update('old@worship.list:old-pass-1').digest('hex');
    const payload = { members: { 'old-1': { email: 'OLD@worship.list', ph: legacy, name: 'Старый', role: 'musician', uid: 40, city: 'Фергана', church: 'Надежда' }, 'old-2': { email: 'plain@worship.list', pw: 'plain-pass-2', name: 'С паролем', role: 'host', roles: ['host'], uid: 41 } },
      songs: { 's-1': { title: 'Из старой версии', key: 'C', sections: [{ t: 'ФАЙЛ', x: '', f: { id: 'abc', name: 'a.mp3' } }] } }, services: {}, lists: {} };
    const imp = (t, q) => call('POST', '/api/import' + (q || ''), { headers: t || {}, body: payload });
    ok((await imp()).status === 401, 'перенос без токена отклонён');
    ok((await imp({ Authorization: 'Bearer wrong-wrong-wrong' })).status === 401, 'перенос с неверным токеном отклонён');
    ok((await imp(tok)).json.error === 'not_empty', 'перенос в непустую базу отклонён без force');
    const im = await imp(tok, '?force=1');
    ok(im.status === 200 && im.json.imported.members === 2 && im.json.imported.droppedFiles === 1, 'перенос с force=1', im.json);
    const lo = await login('old@worship.list', 'old-pass-1');
    ok(lo.status === 200, 'старый пароль (sha256) принимается при первом входе', lo.status);
    ok(rawDb().indexOf('"ph"') < 0 || !rawDb().includes(legacy), 'старый хеш заменён после входа');
    ok((await login('plain@worship.list', 'plain-pass-2')).status === 200, 'пароль из «pw» работает');
    ok(!rawDb().includes('plain-pass-2'), 'открытый пароль не сохранён');

    console.log('Защита');
    ok((await call('POST', '/api/db', { cookie: L, headers: { Origin: 'https://evil.example' }, body: { op: 'delete', c: 'songs', id: sid } })).status === 403, 'запрос с чужого сайта отклонён (CSRF)');
    ok((await call('POST', '/api/db', { cookie: L, raw: 'op=delete', headers: { 'Content-Type': 'text/plain' } })).status === 415, 'не-JSON отклонён');
    let last; for (let i = 0; i < 12; i++) last = await login('lider', 'bad' + i);
    ok(last.status === 429, 'после серии неверных паролей вход временно закрыт', last.status);
    const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200, 1)]);
    ok((await call('POST', '/api/upload', { cookie: M1, raw: mp3, headers: { 'Content-Type': 'application/octet-stream' } })).status === 403, 'Музыкант не загружает файлы');
    ok((await call('POST', '/api/upload', { cookie: E, raw: Buffer.from('not an mp3 at all'), headers: { 'Content-Type': 'application/octet-stream' } })).status === 415, 'не MP3 отклонён');
    const up = await call('POST', '/api/upload', { cookie: E, raw: mp3, headers: { 'Content-Type': 'application/octet-stream' } });
    ok(up.status === 200 && /^\/_files\//.test(up.json.url), 'MP3 загружен', up);
    if (up.json) { const f = await fetch(BASE + up.json.url); ok(f.status === 200 && (await f.arrayBuffer()).byteLength === mp3.length, 'MP3 отдаётся обратно'); }
    const raw = rawDb();
    ok(!raw.includes(ADMIN_PW) && !raw.includes('pass-M1'), 'в файле базы нет паролей открытым текстом');
  } catch (e) { fail++; console.log('  ✗ ошибка теста:', e); }
  srv.kill(); if (mock) mock.close(); try { fs.unlinkSync(DATA); } catch (e) { /* ok */ }
  console.log('\nПройдено: ' + pass + ', провалено: ' + fail);
  process.exit(fail ? 1 : 0);
})();
