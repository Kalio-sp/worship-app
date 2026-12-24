# Прославление — приложение для команды прославления

Веб-приложение для церкви: песни с аккордами и сменой тональности, календарь служений, пользователи и роли,
выгрузка песен в PDF/ZIP и пользователей в Excel. Данные **общие для всех**: всё, что добавил один человек,
после входа видят остальные — в пределах прав их роли.

## Стек и архитектура

```
Браузер (Vite + React 18 + TypeScript + SCSS)
        │  HTTPS, HttpOnly cookie-сессия
        ▼
API (папка api/ — Vercel Functions или Node.js на VM)
        ├──► Upstash Redis или локальный .data/db.json  (пользователи, песни, служения, справочники)
        └──► Vercel Blob или локальный .data/files      (MP3-файлы песен)
```

- **Фронтенд:** `Vite 6 + React 18 + TypeScript + React Router + Sass`. Библиотеки `jsPDF`, `JSZip`, `SheetJS (xlsx)` загружаются лениво (code-splitting) без зависимости от внешних CDN.
- **Бэкенд:** `Node.js ≥ 18` (serverless-функции в `api/`, локальный и VM-сервер в `dev-server.js`).
- **Безопасность:** пароли хранятся в `scrypt` с солью (плюс AES-256-GCM копия для выгрузки в Excel админом), сессия в подписанной `HMAC-SHA256` `HttpOnly`-cookie, серверный RBAC в `api/_lib/rules.js`, rate-limit, CSRF (`Origin`), строгий CSP.
- **Синхронизация:** ревизионный polling (`/api/sync?rev=N`) раз в 15 секунд на активной вкладке и сразу после каждого изменения.

## Структура проекта

```
index.html              — точка входа Vite
vite.config.ts          — конфигурация Vite (dev-прокси на /api и /_files)
tsconfig.json           — настройки TypeScript (strict)
public/icons/*.svg      — SVG-иконки
src/
  api/                  — типизированный HTTP-клиент (/api/*)
  components/           — общие UI-компоненты (Header, Modal, Dropdown, LyricBlock, ThemePicker, PickSongModal)
  context/              — AppContext (данные и синхронизация), ThemeContext, ToastContext
  domain/               — роли/права, аккорды/транспонирование/поиск, экспорт PDF/ZIP/Excel
  pages/                — Login, Home, Songs, SongView, SongEdit, Services, Users, Profile
  styles/styles.scss    — стили и темы
  types/                — TypeScript-модели
api/                    — серверные эндпоинты: login, logout, sync, db, upload, export-users, import
api/_lib/               — хранилище (store.js), криптография и сессии (auth.js), права (rules.js)
dev-server.js           — Node.js сервер для локального API и запуска продакшн-сборки (dist/) на VM
test/                   — 81 интеграционный тест API + E2E-тесты на Puppeteer
vercel.json             — настройки сборки, SPA-rewrites и заголовки безопасности
```

## Локальная разработка

```bash
npm install
cp .env.example .env.local        # задайте SESSION_SECRET и ADMIN_PASSWORD
```

Запуск в режиме разработки (два терминала):

```bash
# 1. API-сервер (порт 3000)
node --env-file=.env.local dev-server.js

# 2. Vite dev-server с HMR (порт 5173, проксирует /api и /_files на :3000)
npm run dev
```

Сборка и запуск продакшн-версии локально или на виртуальной машине (VM):

```bash
npm run build
node --env-file=.env.local dev-server.js   # http://localhost:3000 (раздаёт dist/ и /api/*)
```

Тесты и проверка типов:

```bash
npm run typecheck                 # проверка типов TypeScript
npm test                          # 81 проверка API (файловое хранилище и имитация Upstash Redis)
npm run test:e2e                  # сквозные сценарии в браузере (требуется собранный dist/ и Chrome/Puppeteer)
```

## Переменные окружения

| Переменная | Значение |
|---|---|
| `SESSION_SECRET` | случайная строка от 32 символов (`openssl rand -base64 32`). **Обязательна в продакшне.** Не меняйте позже: от неё зависит расшифровка паролей для Excel |
| `ADMIN_PASSWORD` | пароль Администратора для первого входа (от 8 символов), если база пуста |
| `ADMIN_LOGIN` | логин Администратора (по умолчанию `admin@worship.list`) |
| `IMPORT_TOKEN` | временный токен (от 16 символов) для разового переноса через `/api/import` |
| `TZ_OFFSET_HOURS` | смещение часового пояса от UTC (по умолчанию `5`) |
| `PORT` / `HOST` | порт (по умолчанию `3000`) и адрес прослушивания (по умолчанию `0.0.0.0`) для запуска на VM |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis (опционально; без них на VM используется `.data/db.json`) |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob для MP3 (опционально; без него на VM используется `.data/files/`) |

## iOS (веб-приложение / PWA)

1. Откройте адрес сервера в **Safari** на iPhone/iPad.
2. Нажмите **Поделиться → На экран «Домой»**.
3. Приложение появится с иконкой и будет открываться на весь экран без адресной строки Safari.
   *(Кэширование через Service Worker и флаг `Secure` у cookie включатся автоматически, когда подключите домен с HTTPS.)*

## Android (сборка `.apk` через Capacitor)

Android-приложение работает в режиме WebView к серверу (`CAP_SERVER_URL`), поэтому обновления интерфейса после деплоя на VM появляются на телефонах сразу без переустановки APK. HTTP по IP разрешён (`cleartext: true`).

### Сборка `.apk` в GitHub Actions (без Android Studio)

1. В репозитории GitHub откройте **Settings → Secrets and variables → Actions → Variables** и добавьте переменную `CAP_SERVER_URL` со значением адреса вашей VM (например `http://1.2.3.4:3000`).
2. Откройте вкладку **Actions → Build Android APK → Run workflow** (URL можно также указать вручную при запуске).
3. Скачайте готовый `app-debug.apk` из раздела **Artifacts** завершённого запуска.

### Локальная сборка `.apk`

```bash
npm run build
CAP_SERVER_URL=http://<IP_ВАШЕЙ_VM>:3000 npm run cap:sync
cd android && ./gradlew assembleDebug
# Готовый файл: android/app/build/outputs/apk/debug/app-debug.apk
```
