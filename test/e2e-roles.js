'use strict';
/* Сквозная проверка ролей через интерфейс: Администратор создаёт команду, Лидер и Ведущий работают со своими данными.  node test/e2e-roles.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer');
const PORT = 3196, BASE = 'http://localhost:' + PORT, DATA = path.join(os.tmpdir(), 'wl-e2er-' + process.pid + '.json');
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
    await p.setViewport({ width: 430, height: 1600 });
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/cdnjs|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.goto(BASE + '/', { waitUntil: 'load' }); await wait(500);
    const click = async s => { await p.evaluate(x => { const e = document.querySelector(x); if (!e) throw new Error('нет ' + x); e.click(); }, s); await wait(450); };
    const text = () => p.evaluate(() => document.getElementById('app').innerText.replace(/\s+/g, ' '));
    const modal = () => p.evaluate(() => { const d = document.querySelector('#mdl>div'); return d ? d.innerText.replace(/\s+/g, ' ') : null; });
    const set = (sel, v) => p.evaluate((s, v) => { const e = document.querySelector(s); if (e.tagName === 'BUTTON' && e.classList.contains('kb')) { e.click(); const opt = [...e.closest('.kd').querySelectorAll('.ko')].find(x => x.dataset.v === v || x.textContent.trim() === v); if (opt) opt.click(); return; } const proto = Object.getPrototypeOf(e); const desc = Object.getOwnPropertyDescriptor(proto, 'value'); if (desc && desc.set) desc.set.call(e, v); else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
    const login = async (l, pw) => { await set('#em', l); await set('#pw', pw); await click('[data-a="auth"]'); await wait(700); };
    const check = (sel, on = true) => p.evaluate((s, on) => { const e = document.querySelector(s); if (e.checked !== on) e.click(); }, sel, on);
    const openDetails = name => p.evaluate(n => { [...document.querySelectorAll('[data-a="det"]')].find(b => b.closest('tr').innerText.includes(n)).click(); }, name);
    return { p, click, text, modal, set, login, check, openDetails };
  };
  const addUser = async (U, name, login, pw, role, city) => {
    await U.click('[data-a="addmodal"]');
    await U.set('#an', name); await U.set('#ae', login); await U.set('#ap', pw);
    if (city) { await U.set('#ac', 'Фергана'); await U.set('#ah', 'Надежда'); }
    await U.check('[data-ar="' + role + '"]'); await U.click('[data-x="asave"]'); await wait(300);
  };
  try {
    const A = await open();
    await A.login('admin@worship.list', 'AdminPass-123');
    await A.click('[data-a="go"][data-v="profile"]');
    await A.set('#lc', 'Фергана'); await A.set('#lh', 'Надежда'); await A.click('[data-a="savel"]'); await wait(300);
    await A.click('[data-a="go"][data-v="users"]');
    await addUser(A, 'Лидер Иван', 'lead1', 'pass-lead', 'leader', true);
    await addUser(A, 'Ведущий Пётр', 'host1', 'pass-host', 'host', true);
    await addUser(A, 'Музыкант Анна', 'mus1', 'pass-mus', 'musician', true);
    await addUser(A, 'Чужой Музыкант', 'mus2', 'pass-mus2', 'musician', false);
    const t = await A.text(); ok(['Лидер Иван', 'Ведущий Пётр', 'Музыкант Анна', 'Чужой Музыкант'].every(n => t.includes(n)), 'Администратор создал 4 пользователей', t);

    // ---- Лидер ----
    const L = await open(); await L.login('lead1', 'pass-lead');
    ok((await L.text()).includes('Вы вошли как «Лидер Иван»'), 'вошёл Лидер');
    await L.click('[data-a="go"][data-v="users"]');
    const lt = await L.text();
    ok(lt.includes('Музыкант Анна') && lt.includes('Ведущий Пётр') && !lt.includes('Чужой Музыкант') && !lt.includes('Администратор'), 'Лидер видит только свою Церковь', lt);
    await L.openDetails('Музыкант Анна'); await L.click('[data-x="edit"]');
    await L.set('#mn', 'Анна Музыкант'); await L.click('[data-x="save"]');
    ok((await L.text()).includes('Анна Музыкант') || (await L.modal() || '').includes('Анна Музыкант'), 'Лидер переименовал пользователя');
    await L.click('[data-x="close"]');
    await addUser(L, 'Певец Мария', 'sing1', 'pass-sing', 'singer', false);
    ok((await L.text()).includes('Певец Мария'), 'Лидер добавил пользователя');
    await wait(1800);
    const ad = await A.p.evaluate(() => 0); await A.click('[data-a="go"][data-v="songs"]'); await A.click('[data-a="go"][data-v="users"]');
    const at = await A.text(); ok(at.includes('Певец Мария'), 'Администратор сразу видит пользователя, добавленного Лидером');
    // блокировка Лидером
    await L.openDetails('Анна Музыкант'); await L.click('[data-x="edit"]'); await L.check('#mb', true); await L.click('[data-x="save"]');
    const M = await open(); await M.login('mus1', 'pass-mus');
    ok((await M.modal() || '').includes('Ваш аккаунт заблокирован'), 'заблокированный Лидером не входит');

    // ---- Ведущий ----
    await L.openDetails('Анна Музыкант'); await L.click('[data-x="edit"]'); await L.check('#mb', false); await L.click('[data-x="save"]');
    const H = await open(); await H.login('host1', 'pass-host');
    ok((await H.text()).includes('Календарь служений') && !(await H.text()).includes('Список пользователей'), 'у Ведущего есть календарь, нет списка пользователей');
    await H.click('[data-a="go"][data-v="svc"]'); await H.click('[data-a="svcadd"]');
    const lists = await H.p.evaluate(() => [...document.querySelectorAll('#mdl .pk')].map(b => b.innerText.replace(/\s+/g, ' ')));
    ok(lists[0].includes('Анна Музыкант') && !lists[0].includes('Чужой Музыкант'), 'в списке музыкантов только своя Церковь', lists);
    ok(await H.p.evaluate(() => document.querySelector('#sh').disabled), 'поле «Ведущий» зафиксировано');
    await H.set('#st', 'Воскресное служение'); await H.set('#sd', '2099-03-01'); await H.check('[data-mus]', true); await H.click('[data-x="svc_save"]'); await wait(400);
    ok((await H.text()).includes('Воскресное служение'), 'служение создано');
    await H.click('[data-a="svcdet"]'); await H.click('[data-x="svc_edit"]'); await H.set('#st', 'Служение (правка)'); await H.click('[data-x="svc_upd"]'); await wait(400);
    ok((await H.modal() || '').includes('Служение (правка)'), 'Ведущий правит своё служение');
    await H.click('[data-x="svc_del"]'); await H.click('[data-x="svc_yes"]'); await wait(400);
    ok(!(await H.text()).includes('Служение (правка)'), 'Ведущий удаляет своё служение');
    ok(errs.length === 0, 'ошибок в консоли нет', errs);
  } catch (e) { fail++; console.log('  ✗ ошибка теста:', e.message); }
  await browser.close(); srv.kill(); try { fs.unlinkSync(DATA); } catch (e) { /* ok */ }
  console.log('Пройдено: ' + pass + ', провалено: ' + fail);
  process.exit(fail ? 1 : 0);
})();
