'use strict';
/* Имитация REST-API Upstash Redis (только нужные команды) — чтобы проверить код хранилища без интернета. */
const http = require('http');
module.exports = function start(port) {
  const kv = new Map(), hs = new Map();
  const H = k => { if (!hs.has(k)) hs.set(k, new Map()); return hs.get(k); };
  const run = ([cmd, ...a]) => {
    switch (String(cmd).toUpperCase()) {
      case 'HGETALL': { const o = []; for (const [f, v] of H(a[0])) o.push(f, v); return o; }
      case 'HGET': return H(a[0]).has(a[1]) ? H(a[0]).get(a[1]) : null;
      case 'HSET': { H(a[0]).set(a[1], a[2]); return 1; }
      case 'HDEL': return H(a[0]).delete(a[1]) ? 1 : 0;
      case 'INCR': { const n = Number(kv.get(a[0]) || 0) + 1; kv.set(a[0], String(n)); return n; }
      case 'GET': return kv.has(a[0]) ? kv.get(a[0]) : null;
      case 'SET': kv.set(a[0], String(a[1])); return 'OK';
      case 'EXPIRE': return 1;
      default: throw new Error('unsupported ' + cmd);
    }
  };
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer mock-token') { res.statusCode = 401; return res.end('{"error":"unauthorized"}'); }
      const cmds = JSON.parse(b || '[]');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(cmds.map(c => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } })));
    });
  });
  srv.dump = () => JSON.stringify([...hs].map(([k, v]) => [k, [...v]]));
  return new Promise(r => srv.listen(port, () => r(srv)));
};
