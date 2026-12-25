import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAP_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'app.worship.list',
  appName: 'Praise and Worship',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: serverUrl.startsWith('http://'),
      }
    : {
        cleartext: true,
        androidScheme: 'http',
      },
};

export default config;
