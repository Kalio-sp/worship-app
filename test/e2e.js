'use strict';
/* Сквозная проверка в браузере: два пользователя работают с одной базой.  node test/e2e.js  (нужен puppeteer) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer');
const PORT = 3198, BASE = 'http://localhost:' + PORT, DATA = path.join(os.tmpdir(), 'wl-e2e-' + process.pid + '.json');
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, name, x) => { c ? pass++ : (fail++, console.log('  ✗', name, x !== undefined ? JSON.stringify(x) : '')); };
(async () => {
  try { fs.unlinkSync(DATA); } catch (e) { /* нет файла */ }
  const srv = spawn('node', ['dev-server.js'], { env: Object.assign({}, process.env, { PORT, WL_DATA_FILE: DATA, ADMIN_PASSWORD: 'AdminPass-123', SESSION_SECRET: 'e2e-secret-e2e-secret-e2e-secret', VERCEL: '' }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await wait(100); } }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--disable-gpu'], headless: 'new' });
  const errs = [];
  const open = async () => {
    const ctx = await browser.createBrowserContext(), p = await ctx.newPage();
    await p.evaluateOnNewDocument(() => { window.WL_POLL_MS = 1500; });
    await p.setViewport({ width: 430, height: 1400 });
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/cdnjs|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.goto(BASE + '/', { waitUntil: 'load' }); await wait(500);
    const click = async s => { await p.evaluate(x => { const e = document.querySelector(x); if (!e) throw new Error('нет ' + x); e.click(); }, s); await wait(400); };
    const text = () => p.evaluate(() => document.getElementById('app').innerText.replace(/\s+/g, ' '));
    const modal = () => p.evaluate(() => { const d = document.querySelector('#mdl>div'); return d ? d.innerText.replace(/\s+/g, ' ') : null; });
    const login = async (l, pw) => { await set('#em', l); await set('#pw', pw); await click('[data-a="auth"]'); await wait(800); };
    const set = (sel, v) => p.evaluate((s, v) => { const e = document.querySelector(s); if (e.tagName === 'BUTTON' && e.classList.contains('kb')) { e.click(); const opt = [...e.closest('.kd').querySelectorAll('.ko')].find(x => x.dataset.v === v || x.textContent.trim() === v); if (opt) opt.click(); return; } const proto = Object.getPrototypeOf(e); const desc = Object.getOwnPropertyDescriptor(proto, 'value'); if (desc && desc.set) desc.set.call(e, v); else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
    return { p, click, text, modal, login, set };
  };
  try {
    const A = await open(), B = await open();
    // --- не вошли ---
    ok((await A.text()).includes('Вход'), 'без входа виден экран входа');
    await A.login('nobody', 'x'); ok((await A.modal() || '').includes('Вы не зарегистрированы'), 'неизвестный логин → окно «Вы не зарегистрированы»');
    await A.click('[data-x="close"]');
    // --- Администратор ---
    await A.login('admin@worship.list', 'AdminPass-123');
    ok((await A.text()).includes('Вы вошли как «Администратор»'), 'вошёл Администратор');
    await A.click('[data-a="go"][data-v="profile"]');
    await A.set('#lc', 'Фергана'); await A.set('#lh', 'Надежда'); await A.set('#lr', 'Звукорежиссёр');
    await A.click('[data-a="savel"]'); await wait(300);
    await A.click('[data-a="go"][data-v="users"]'); await A.click('[data-a="addmodal"]');
    await A.set('#an', 'Тест Музыкант'); await A.set('#ae', 'm1'); await A.set('#ap', 'pass-m1'); await A.set('#ac', 'Фергана'); await A.set('#ah', 'Надежда');
    await A.p.evaluate(() => { document.querySelector('[data-ar="musician"]').click(); });
    await A.click('[data-x="asave"]'); await wait(500);
    ok((await A.text()).includes('Тест Музыкант'), 'пользователь появился в списке', await A.text());
    // дубликат
    await A.click('[data-a="addmodal"]'); await A.set('#an', 'Дубль'); await A.set('#ae', 'M1'); await A.set('#ap', 'другой-пароль');
    await A.p.evaluate(() => { document.querySelector('[data-ar="musician"]').click(); }); await A.click('[data-x="asave"]');
    ok((await A.modal() || '').includes('Такой логин уже существует'), 'дубль логина отклонён сервером');
    await A.click('[data-x="close"]');
    // песня
    await A.click('[data-a="go"][data-v="songs"]'); await A.click('[data-a="new"]');
    await A.set('[data-f="title"]', 'Песня для всех'); await A.set('select[data-f="key"]', 'G'); await A.set('textarea[data-f="x"]', '[G]Слава [C]Тебе');
    await A.click('[data-a="save"]'); await wait(500);
    ok((await A.text()).includes('Песня для всех'), 'песня сохранена');
    // --- Музыкант в другом браузере видит ту же базу ---
    await B.login('m1', 'pass-m1');
    ok((await B.text()).includes('Вы вошли как «Тест Музыкант»'), 'вошёл Музыкант');
    ok(!(await B.text()).includes('Календарь служений') && !(await B.text()).includes('Список пользователей'), 'Музыканту не видны разделы Лидера');
    await B.click('[data-a="go"][data-v="songs"]'); await B.click('[data-a="fold"]');
    ok((await B.text()).includes('Песня для всех'), 'Музыкант видит песню, добавленную Администратором');
    ok(!(await B.text()).includes('+ Песня'), 'у Музыканта нет кнопки «+ Песня»');
    // правка песни Администратором доходит до Музыканта без перезагрузки
    await A.click('[data-a="edit"]'); await A.set('[data-f="title"]', 'Песня обновлена'); await A.click('[data-a="save"]');
    await wait(3500);
    ok((await B.text()).includes('Песня обновлена'), 'правка доходит до другого пользователя за несколько секунд');
    // страница ЛК у Музыканта
    await B.click('[data-a="go"][data-v="profile"]');
    ok(!(await B.p.evaluate(() => !!document.querySelector('#pw'))), 'у Музыканта нет поля смены пароля');
    // --- блокировка ---
    await A.click('[data-a="go"][data-v="users"]'); await A.p.evaluate(() => { [...document.querySelectorAll('[data-a="det"]')].find(b => b.closest('tr').innerText.includes('Тест Музыкант')).click(); }); await wait(300);
    await A.click('[data-x="edit"]'); await A.p.evaluate(() => { document.querySelector('#mb').click(); }); await A.click('[data-x="save"]'); await wait(400);
    await wait(3500);
    ok((await B.modal() || '').includes('Ваш аккаунт заблокирован'), 'заблокированный пользователь выходит и видит окно блокировки', await B.modal());
    ok((await B.text()).includes('Вход'), 'после блокировки показан экран входа');
    // --- выход ---
    await A.click('[data-a="go"][data-v="profile"]'); await A.click('[data-a="out"]'); await wait(300);
    ok((await A.text()).includes('Вход'), 'после выхода показан экран входа');
    await A.p.reload({ waitUntil: 'load' }); await wait(800);
    ok((await A.text()).includes('Вход'), 'после перезагрузки сессии нет');
    const AA = await open(); await AA.login('admin@worship.list', 'AdminPass-123'); await AA.p.reload({ waitUntil: 'load' }); await wait(900);
    ok((await AA.text()).includes('Вы вошли как «Администратор»'), 'сессия сохраняется после перезагрузки страницы');
    ok(errs.length === 0, 'ошибок в консоли нет', errs);
  } catch (e) { fail++; console.log('  ✗ ошибка теста:', e.message); }
  await browser.close(); srv.kill(); try { fs.unlinkSync(DATA); } catch (e) { /* ok */ }
  console.log('Пройдено: ' + pass + ', провалено: ' + fail);
  process.exit(fail ? 1 : 0);
})();
