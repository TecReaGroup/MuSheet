/// <reference types="@capacitor/splash-screen" />
import { readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import type { CapacitorConfig } from '@capacitor/cli';
import { parse } from 'smol-toml';

// The splash stays until the page reports its first render, but never longer than this.
const SPLASH_MAX_DURATION_MS = 3000;
const PAGE_BACKGROUND_COLOR = '#f9fafb';

loadEnvFile('.env');
const appHost = process.env.APP_HOST;
if (!appHost) throw new Error('Set APP_HOST in .env');
const appConfig = parse(readFileSync('config/config.toml', 'utf8')) as { android: { package_id: string } };

// The web build ships inside the APK. Serving it under the server's hostname makes the backend same-origin;
// ServerRequestWebViewClient.java sends /api/ and /file/ to the real server.
const config: CapacitorConfig = {
  appId: appConfig.android.package_id,
  appName: 'MuSheet',
  webDir: 'dist',
  backgroundColor: PAGE_BACKGROUND_COLOR,
  server: {
    hostname: appHost,
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: SPLASH_MAX_DURATION_MS,
      launchFadeOutDuration: 200,
    },
  },
};

export default config;
