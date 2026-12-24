'use strict';
/*
 * Хранилище данных. Коллекции: members, songs, services, lists.
 *  • Продакшн (Vercel): Upstash Redis (REST) — переменные KV_REST_API_URL / KV_REST_API_TOKEN
 *    (или UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN), создаются подключением Upstash Redis из Vercel Marketplace.
 *  • Локальная разработка: файл .data/db.json (если переменные не заданы и приложение запущено не на Vercel).
 */
const fs = require('fs');
const path = require('path');
const COLS = ['members', 'songs', 'services', 'lists'];

function upstashConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function pipeline(cfg, cmds) {
  const r = await fetch(cfg.url + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('Redis HTTP ' + r.status);
  const out = await r.json();
  return out.map(x => { if (x && x.error) throw new Error('Redis: ' + x.error); return x ? x.result : null; });
}
function toObject(v) {
  if (!v) return {};
  const o = {};
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i += 2) o[v[i]] = JSON.parse(v[i + 1]); }
  else { for (const k of Object.keys(v)) o[k] = typeof v[k] === 'string' ? JSON.parse(v[k]) : v[k]; }
  return o;
}

function upstashStore(cfg) {
  const K = c => 'wl:' + c;
  return {
    kind: 'upstash',
    async snapshot() {
      const r = await pipeline(cfg, [...COLS.map(c => ['HGETALL', K(c)]), ['GET', K('rev')]]);
      const snap = { rev: Number(r[COLS.length] || 0) };
      COLS.forEach((c, i) => { snap[c] = toObject(r[i]); });
      return snap;
    },
    async rev() { const [v] = await pipeline(cfg, [['GET', K('rev')]]); return Number(v || 0); },
    async all(c) { const [v] = await pipeline(cfg, [['HGETALL', K(c)]]); return toObject(v); },
    async get(c, id) { const [v] = await pipeline(cfg, [['HGET', K(c), id]]); return v ? JSON.parse(v) : null; },
    async set(c, id, obj) { await pipeline(cfg, [['HSET', K(c), id, JSON.stringify(obj)], ['INCR', K('rev')]]); },
    async del(c, id) { await pipeline(cfg, [['HDEL', K(c), id], ['INCR', K('rev')]]); },
    async incr(key) { const [v] = await pipeline(cfg, [['INCR', K(key)]]); return Number(v); },
    async setMin(key, min) { // гарантирует, что счётчик не меньше min
      const [v] = await pipeline(cfg, [['GET', K(key)]]);
      if (Number(v || 0) < min) await pipeline(cfg, [['SET', K(key), String(min)]]);
    },
    async hit(key, ttl) {
      const [n] = await pipeline(cfg, [['INCR', K('rl:' + key)]]);
      if (Number(n) === 1) await pipeline(cfg, [['EXPIRE', K('rl:' + key), ttl]]);
      return Number(n);
    }
  };
}

function fileStore(file) {
  let db = null;
  const load = () => {
    if (db) return db;
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { db = {}; }
    for (const c of COLS) db[c] = db[c] || {};
    db._rev = db._rev || 0; db._seq = db._seq || {}; db._rl = db._rl || {};
    return db;
  };
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  return {
    kind: 'file',
    async snapshot() { const d = load(); const s = { rev: d._rev }; for (const c of COLS) s[c] = clone(d[c]); return s; },
    async rev() { return load()._rev; },
    async all(c) { return clone(load()[c]); },
    async get(c, id) { const v = load()[c][id]; return v ? clone(v) : null; },
    async set(c, id, obj) { const d = load(); d[c][id] = clone(obj); d._rev++; save(); },
    async del(c, id) { const d = load(); delete d[c][id]; d._rev++; save(); },
    async incr(key) { const d = load(); d._seq[key] = (d._seq[key] || 0) + 1; save(); return d._seq[key]; },
    async setMin(key, min) { const d = load(); if ((d._seq[key] || 0) < min) { d._seq[key] = min; save(); } },
    async hit(key, ttl) {
      const d = load(), now = Date.now(), e = d._rl[key];
      if (!e || e.exp < now) d._rl[key] = { n: 1, exp: now + ttl * 1000 }; else e.n++;
      return d._rl[key].n;
    }
  };
}

let instance = null;
function getStore() {
  if (instance) return instance;
  const cfg = upstashConfig();
  if (cfg) instance = upstashStore(cfg);
  else if (process.env.VERCEL) throw new Error('База данных не подключена: добавьте Upstash Redis в проект Vercel (Storage → Marketplace).');
  else instance = fileStore(process.env.WL_DATA_FILE || path.join(process.cwd(), '.data', 'db.json'));
  return instance;
}
module.exports = { getStore, COLS };
