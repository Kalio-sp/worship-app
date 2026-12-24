'use strict';
/*
 * Универсальный сервер для локальной разработки (API + статика) и запуска на виртуальной машине (VM).
 * Обслуживает собранный Vite-фронтенд из папки dist/ (со SPA fallback) и функции из папки api/.
 * Запуск: npm start  (или: node --env-file=.env.local dev-server.js)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const distDir = path.join(root, 'dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/* Заголовки безопасности из vercel.json — одинаковые в проде на Vercel, на VM и локально */
let secHeaders = [];
try {
  secHeaders = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers[0].headers;
} catch (e) { /* нет файла */ }

function applySecHeaders(req, res) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https';
  for (const h of secHeaders) {
    if (h.key === 'Strict-Transport-Security' && !isHttps) continue;
    res.setHeader(h.key, h.value);
  }
}

function sendFile(req, res, filePath, cacheControl) {
  res.setHeader('Content-Type', types[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);
  applySecHeaders(req, res);
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  try {
    /* 1. Serverless API функции */
    if (p.startsWith('/api/')) {
      const name = p.slice(5).replace(/\/$/, '');
      const file = path.join(root, 'api', name + '.js');
      if (!/^[a-z-]+$/.test(name) || !fs.existsSync(file)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end('{"error":"not_found"}');
      }
      return await require(file)(req, res);
    }

    /* 2. Локальные MP3-файлы */
    const rel = p.replace(/^\/+/, '');
    if (rel.startsWith('_files/')) {
      const filesBase = path.join(root, '.data', 'files');
      const full = path.normalize(path.join(filesBase, rel.slice(7)));
      if (!full.startsWith(filesBase) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
        res.statusCode = 404;
        return res.end('Not found');
      }
      return sendFile(req, res, full, 'public, max-age=3600');
    }

    /* 3. Собранный фронтенд из dist/ (Vite build) */
    if (fs.existsSync(distDir)) {
      const candidate = path.normalize(path.join(distDir, rel || 'index.html'));
      if (candidate.startsWith(distDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const cache = rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
        return sendFile(req, res, candidate, cache);
      }
      /* SPA fallback для клиентских маршрутов (/songs, /songs/:id, /services, /users, /profile) */
      if (!path.extname(rel)) {
        const idx = path.join(distDir, 'index.html');
        if (fs.existsSync(idx)) return sendFile(req, res, idx, 'no-cache');
      }
      res.statusCode = 404;
      return res.end('Not found');
    }

    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Frontend is not built yet. Run "npm run build" or use "npm run dev" for Vite dev server.');
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.end('error');
  }
});

const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 3000);
server.listen(port, host, () => {
  console.log(`http://localhost:${port}${process.env.ADMIN_PASSWORD ? '' : '   (для первого входа задайте ADMIN_PASSWORD)'}`);
});
