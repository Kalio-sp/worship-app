'use strict';
const { getStore } = require('./store');
const { currentUser, hashPassword, encrypt } = require('./auth');

/* Первый запуск: если пользователей нет, создаём Администратора из переменных окружения ADMIN_LOGIN / ADMIN_PASSWORD */
async function bootstrapAdmin(store) {
  const all = await store.all('members');
  if (Object.keys(all).length) return;
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 8) return;
  const email = (process.env.ADMIN_LOGIN || 'admin@worship.list').trim().toLowerCase();
  await store.setMin('uid', 1);
  await store.set('members', 'admin-root', {
    email, pwHash: await hashPassword(pw), pwEnc: encrypt(pw), sv: 0, name: 'Администратор', role: 'admin', roles: ['admin'],
    photo: '', canEdit: true, uid: 1, city: '', church: '', blocked: false, last: ''
  });
}

async function makeCtx(req) {
  const store = getStore();
  const user = await currentUser(req, store);
  let cache = null;
  return { store, user, reissue: false, members: async () => (cache = cache || await store.all('members')) };
}
module.exports = { getStore, bootstrapAdmin, makeCtx };
