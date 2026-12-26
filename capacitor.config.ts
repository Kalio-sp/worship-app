import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAP_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'app.worship.list',
  appName: 'Praise and Worship',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#7d2531',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'DARK',
    },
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
