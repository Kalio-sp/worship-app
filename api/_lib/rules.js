'use strict';
/*
 * Права доступа. Все проверки выполняются на сервере: интерфейс только скрывает кнопки,
 * но менять данные может лишь тот, кому это разрешено ролью.
 */
const { HttpError } = require('./util');
const { hashPassword, encrypt, decrypt } = require('./auth');

const PR = ['admin', 'leader', 'host', 'singer', 'musician'];
const KEYS = ['Ab', 'A', 'A#', 'Bb', 'H', 'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#'];
const MODES = ['major', 'minor'];
const ACCENTS = ['orange', 'red', 'green', 'blue', 'yellow', 'teal', 'black', 'white', 'brown'];
const THEMES = ['default', 'auto', 'light', 'dark'];
const ID_RE = /^[0-9a-f-]{36}$/;

const same = (a, b) => JSON.stringify(a === undefined || a === null ? '' : a) === JSON.stringify(b === undefined || b === null ? '' : b);
const forbid = () => new HttpError(403, 'forbidden');
const invalid = f => new HttpError(400, 'invalid', { field: f });
const rolesOf = m => (m.roles && m.roles.length) ? m.roles : (m.role ? [m.role] : []);
const hasRole = (m, r) => rolesOf(m).includes(r);
const prim = a => PR.find(r => a.includes(r)) || a[0] || '';
const sameOrg = (a, b) => (a.city || '') === (b.city || '') && (a.church || '') === (b.church || '');
const isAdmin = u => u.role === 'admin';
const isMgr = u => u.role === 'admin' || u.role === 'leader';
const canSvc = u => isMgr(u) || hasRole(u, 'host');
const canEditSongs = u => isMgr(u) || !!u.canEdit;
const nameOf = m => m.name || m.email;

/* «сегодня» для проверки, что служение закончилось (часовой пояс — TZ_OFFSET_HOURS, по умолчанию Ташкент UTC+5) */
function todayStr() {
  const off = Number(process.env.TZ_OFFSET_HOURS || 5);
  return new Date(Date.now() + off * 3600e3).toISOString().slice(0, 10);
}
const ended = s => !!s.date && s.date < todayStr();

/* ---------- что видит пользователь ---------- */
function visibleMember(u, m) {
  if (u.id === m.id || isAdmin(u)) return true;
  if (m.role === 'admin') return false;
  if (u.role === 'leader' || hasRole(u, 'host')) return sameOrg(u, m);
  return false;
}
const visibleService = (u, s) => isAdmin(u) || sameOrg(u, s);
function publicMember(m) {
  const o = Object.assign({}, m);
  for (const k of ['pwHash', 'pwEnc', 'ph', 'pw', 'sv', 'photo']) delete o[k];
  return o;
}
function viewFor(user, snap) {
  const out = { members: {}, songs: snap.songs, services: {}, lists: snap.lists };
  for (const [id, m] of Object.entries(snap.members)) if (visibleMember(user, Object.assign({ id }, m))) out.members[id] = publicMember(m);
  for (const [id, s] of Object.entries(snap.services)) if (visibleService(user, s)) out.services[id] = s;
  return out;
}

/* ---------- проверки значений ---------- */
function str(v, max, field, required) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string' || v.length > max) throw invalid(field);
  v = v.trim();
  if (required && !v) throw invalid(field);
  return v;
}
function cleanLogin(v) { return str(v, 80, 'email', true).toLowerCase(); }
function cleanPassword(v) {
  if (typeof v !== 'string' || v.length < 4 || v.length > 200) throw new HttpError(400, 'invalid', { field: 'password' });
  return v;
}
function cleanRoles(v) {
  if (!Array.isArray(v) || v.length > 20) throw invalid('roles');
  return [...new Set(v.map(r => str(r, 60, 'roles', true)))];
}
function cleanList(v, field) {
  if (!Array.isArray(v) || v.length > 300) throw invalid(field);
  return [...new Set(v.map(x => str(x, 100, field, true)))];
}

async function uniqueLogin(all, email, exceptId) {
  for (const [id, m] of Object.entries(all)) if (id !== exceptId && (m.email || '').toLowerCase() === email) throw new HttpError(409, 'dup_login');
}
async function uniquePassword(all, pw, exceptId) {
  for (const [id, m] of Object.entries(all)) if (id !== exceptId && m.pwEnc && decrypt(m.pwEnc) === pw) throw new HttpError(409, 'dup_password');
}

/* ---------- пользователи ---------- */
async function memberCreate(ctx, id, d) {
  const u = ctx.user;
  if (!isMgr(u)) throw forbid();
  if (!ID_RE.test(id)) throw invalid('id');
  const all = await ctx.members();
  if (all[id]) throw new HttpError(409, 'exists');
  const email = cleanLogin(d.email), pw = cleanPassword(d.password);
  await uniqueLogin(all, email, null);
  await uniquePassword(all, pw, null);
  const roles = cleanRoles(d.roles);
  if (!roles.length) throw invalid('roles');
  if (roles.includes('admin')) throw forbid();
  const leader = u.role === 'leader';
  const city = leader ? (u.city || '') : str(d.city, 80, 'city');
  const church = leader ? (u.church || '') : str(d.church, 80, 'church');
  const mx = Math.max(0, ...Object.values(all).map(m => m.uid || 0));
  await ctx.store.setMin('uid', mx);
  const uid = await ctx.store.incr('uid');
  return {
    email, pwHash: await hashPassword(pw), pwEnc: encrypt(pw), sv: 0,
    name: str(d.name, 120, 'name'), role: prim(roles), roles,
    canEdit: false, uid, city, church, blocked: false, last: ''
  };
}

const SELF = ['name', 'theme', 'accent', 'seen'];
async function memberUpdate(ctx, id, d, cur) {
  const u = ctx.user, self = id === u.id;
  let allowed;
  if (self) { allowed = SELF.slice(); if (isMgr(u)) allowed.push('email', 'password'); if (isAdmin(u)) allowed.push('city', 'church'); }
  else if (isAdmin(u)) allowed = ['name', 'city', 'church', 'roles', 'canEdit', 'blocked', 'email', 'password'];
  else if (u.role === 'leader') {
    if (cur.role === 'admin' || !sameOrg(u, cur)) throw forbid();
    allowed = ['name', 'roles', 'canEdit', 'blocked', 'email', 'password'];
  } else throw forbid();

  const IGNORE = ['role', 'uid', 'id', 'last', 'by', 'photo'];
  const next = Object.assign({}, cur);
  const all = await ctx.members();
  for (const k of Object.keys(d)) {
    if (IGNORE.includes(k)) continue;
    if (!allowed.includes(k)) {
      // поле, которое менять нельзя: допускаем только отправку прежнего значения
      if (same(d[k], cur[k])) continue;
      throw forbid();
    }
    const v = d[k];
    switch (k) {
      case 'name': next.name = str(v, 120, 'name'); break;
      case 'theme': if (!THEMES.includes(v)) throw invalid('theme'); next.theme = v; break;
      case 'accent': if (!ACCENTS.includes(v)) throw invalid('accent'); next.accent = v; break;
      case 'seen': {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw invalid('seen');
        const e = Object.entries(v).filter(([a, b]) => typeof a === 'string' && a.length < 60 && typeof b === 'number').slice(-300);
        next.seen = Object.fromEntries(e); break;
      }
      case 'city': next.city = str(v, 80, 'city'); break;
      case 'church': next.church = str(v, 80, 'church'); break;
      case 'canEdit': next.canEdit = !!v; break;
      case 'blocked':
        if (self || cur.role === 'admin') { if (!!v === !!cur.blocked) break; throw forbid(); }
        next.blocked = !!v; break;
      case 'roles': {
        const roles = cleanRoles(v);
        if (roles.includes('admin') && cur.role !== 'admin') throw forbid();
        if (self && isAdmin(u) && !roles.includes('admin')) throw forbid();
        next.roles = roles; next.role = prim(roles); break;
      }
      case 'email': {
        const email = cleanLogin(v);
        await uniqueLogin(all, email, id); next.email = email; break;
      }
      case 'password': {
        const pw = cleanPassword(v);
        await uniquePassword(all, pw, id);
        next.pwHash = await hashPassword(pw); next.pwEnc = encrypt(pw);
        next.sv = (cur.sv || 0) + 1; delete next.ph; delete next.pw;
        if (self) ctx.reissue = true;
        break;
      }
    }
  }
  return next;
}

function memberDelete(ctx, id, cur) {
  const u = ctx.user;
  if (id === u.id || cur.role === 'admin') throw forbid();
  if (isAdmin(u)) return;
  if (u.role === 'leader' && sameOrg(u, cur)) return;
  throw forbid();
}

/* ---------- песни ---------- */
function cleanSong(d) {
  const title = str(d.title, 200, 'title', true);
  const key = d.key ? str(d.key, 4, 'key') : '';
  if (key && !KEYS.includes(key)) throw invalid('key');
  const mode = d.mode ? str(d.mode, 10, 'mode').toLowerCase() : 'major';
  if (!MODES.includes(mode)) throw invalid('mode');
  const bpm = d.bpm ? str(String(d.bpm), 4, 'bpm') : '';
  if (bpm && !/^\d+$/.test(bpm)) throw invalid('bpm');
  if (!Array.isArray(d.sections) || d.sections.length > 80) throw invalid('sections');
  const sections = d.sections.map(s => {
    if (!s || typeof s !== 'object') throw invalid('sections');
    const o = { t: str(s.t, 60, 'sections', true), x: str(s.x === undefined ? '' : s.x, 30000, 'sections') };
    if (s.x !== undefined) o.x = typeof s.x === 'string' ? s.x : '';
    if (s.f) {
      if (typeof s.f !== 'object' || typeof s.f.url !== 'string' || !/^(https:\/\/|\/_files\/)/.test(s.f.url) || s.f.url.length > 600) throw invalid('file');
      o.f = { id: str(s.f.id || '', 80, 'file'), url: s.f.url, name: str(s.f.name || '', 200, 'file') };
    }
    return o;
  });
  const doc = { title, alt: str(d.alt, 200, 'alt'), en: str(d.en, 200, 'en'), key, mode, bpm, sections };
  if (JSON.stringify(doc).length > 400000) throw new HttpError(413, 'too_large');
  return doc;
}
function songSet(ctx, id, d, cur) {
  const u = ctx.user;
  if (!canEditSongs(u)) throw forbid();
  if (!cur && !ID_RE.test(id)) throw invalid('id');
  const doc = cleanSong(d), who = { id: u.id, name: nameOf(u) };
  if (cur) { if (cur.addedBy) doc.addedBy = cur.addedBy; doc.editedBy = who; }
  else doc.addedBy = who;
  return doc;
}

/* ---------- служения ---------- */
function ownsService(u, s, all) {
  if (isAdmin(u) || s.by === u.id || (s.host && s.host.id === u.id)) return true;
  if (u.role !== 'leader') return false;
  const c = all[s.by];
  return !!c && hasRole(c, 'host') && sameOrg(u, c);
}
async function people(arr, all, ref, field, restrict) {
  if (!Array.isArray(arr) || arr.length > 150) throw invalid(field);
  return arr.map(p => {
    if (!p || typeof p.id !== 'string') throw invalid(field);
    const m = all[p.id];
    if (m && restrict && ref && !sameOrg(ref, m)) throw forbid();
    return { id: p.id, name: m ? nameOf(m) : str(p.name, 120, field) };
  });
}
async function cleanService(ctx, d, base) {
  const u = ctx.user, all = await ctx.members(), out = {};
  const has = k => d[k] !== undefined;
  if (has('title') || !base) out.title = str(d.title, 200, 'title', true);
  if (has('date') || !base) { if (typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) throw invalid('date'); out.date = d.date; }
  if (has('time') || !base) {
    const tm = d.time === undefined || d.time === null ? '' : str(d.time, 5, 'time');
    if (tm && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(tm)) throw invalid('time');
    out.time = tm;
  }
  if (has('comment') || !base) {
    const raw = d.comment === undefined || d.comment === null ? '' : d.comment;
    if (typeof raw !== 'string' || raw.length > 3000) throw invalid('comment');
    out.comment = raw.replace(/\r\n?/g, '\n').replace(/[ \t\n]+$/, '');
  }
  // ведущий
  let hostMember = null;
  if (has('host') || !base) {
    if (u.role === 'host') hostMember = Object.assign({ id: u.id }, u);
    else if (d.host && d.host.id) {
      const m = all[d.host.id];
      if (!m || !hasRole(m, 'host')) throw invalid('host');
      if (u.role === 'leader' && !sameOrg(u, m)) throw forbid();
      hostMember = Object.assign({ id: d.host.id }, m);
    }
    out.host = hostMember ? { id: hostMember.id, name: nameOf(hostMember) } : null;
  } else if (base.host && all[base.host.id]) hostMember = Object.assign({ id: base.host.id }, all[base.host.id]);
  const ref = hostMember || (isAdmin(u) ? null : u), restrict = !isAdmin(u) || !!hostMember;
  if (has('musicians') || !base) out.musicians = await people(d.musicians || [], all, ref, 'musicians', restrict);
  if (has('singers') || !base) out.singers = await people(d.singers || [], all, ref, 'singers', restrict);
  if (has('extra') || !base) {
    const ex = Array.isArray(d.extra) ? d.extra : [];
    if (ex.length > 30) throw invalid('extra');
    out.extra = [];
    for (const e of ex) out.extra.push({ role: str(e.role, 60, 'extra', true), people: await people(e.people || [], all, ref, 'extra', restrict) });
  }
  if (has('songs')) {
    if (!Array.isArray(d.songs) || d.songs.length > 300) throw invalid('songs');
    out.songs = d.songs.map(s => ({ id: str(s.id, 60, 'songs', true), title: str(s.title, 200, 'songs', true), key: str(s.key || '', 4, 'songs') }));
  } else if (!base) out.songs = [];
  return { out, hostMember };
}
async function serviceCreate(ctx, id, d) {
  const u = ctx.user;
  if (!canSvc(u)) throw forbid();
  if (!ID_RE.test(id)) throw invalid('id');
  const { out, hostMember } = await cleanService(ctx, d, null);
  const src = isAdmin(u) ? (hostMember || {}) : u;
  return Object.assign(out, { by: u.id, created: Date.now(), city: src.city || '', church: src.church || '' });
}
async function serviceUpdate(ctx, id, d, cur) {
  const u = ctx.user, all = await ctx.members();
  if (!ownsService(u, cur, all) || (ended(cur) && !isAdmin(u))) throw forbid();
  const { out } = await cleanService(ctx, d, cur);
  return Object.assign({}, cur, out, { edited: { at: Date.now(), by: u.id } });
}
async function serviceDelete(ctx, id, cur) {
  if (!ownsService(ctx.user, cur, await ctx.members())) throw forbid();
}

/* ---------- справочники ---------- */
function listsSet(ctx, id, d, cur) {
  if (!isAdmin(ctx.user)) throw forbid();
  if (id !== 'main') throw invalid('id');
  const doc = Object.assign({}, cur || {});
  for (const k of ['cities', 'churches', 'roles', 'struct']) if (d[k] !== undefined) doc[k] = cleanList(d[k], k);
  return doc;
}

/* ---------- единая точка входа ---------- */
async function applyOp(ctx, op, c, id, d) {
  const store = ctx.store;
  if (!['set', 'update', 'delete'].includes(op)) throw invalid('op');
  if (typeof id !== 'string' || id.length > 80) throw invalid('id');
  if (!['members', 'songs', 'services', 'lists'].includes(c)) throw invalid('c');
  const cur = await store.get(c, id);
  if (op === 'delete') {
    if (!cur) return;
    if (c === 'members') memberDelete(ctx, id, cur);
    else if (c === 'songs') { if (!canEditSongs(ctx.user)) throw forbid(); }
    else if (c === 'services') await serviceDelete(ctx, id, cur);
    else throw forbid();
    return store.del(c, id);
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw invalid('data');
  if (op === 'update' && !cur) throw new HttpError(404, 'not_found');
  let doc;
  if (c === 'members') doc = cur ? await memberUpdate(ctx, id, d, cur) : await memberCreate(ctx, id, d);
  else if (c === 'songs') doc = songSet(ctx, id, op === 'update' ? Object.assign({}, cur, d) : d, cur);
  else if (c === 'services') doc = cur ? await serviceUpdate(ctx, id, d, cur) : await serviceCreate(ctx, id, d);
  else doc = listsSet(ctx, id, d, cur);
  await store.set(c, id, doc);
}

module.exports = { PR, KEYS, rolesOf, hasRole, prim, isAdmin, isMgr, canSvc, canEditSongs, visibleMember, publicMember, viewFor, applyOp, hashPassword, encrypt, ended };
