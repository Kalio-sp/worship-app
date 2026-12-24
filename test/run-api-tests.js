'use strict';
/* Кроссплатформенный запуск API-тестов (Windows / Linux / macOS) для файлового хранилища и имитации Upstash Redis */
const { spawnSync } = require('child_process');
const path = require('path');

const testFile = path.join(__dirname, 'api.test.js');
for (const envExtra of [{}, { USE_MOCK_REDIS: '1' }]) {
  const res = spawnSync(process.execPath, [testFile], {
    stdio: 'inherit',
    env: Object.assign({}, process.env, envExtra),
  });
  if (res.status !== 0) process.exit(res.status || 1);
}
