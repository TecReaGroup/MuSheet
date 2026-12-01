import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import packageJson from './package.json' with { type: 'json' };
import { SERVICE_WORKER_CACHE } from './src/shared/storage/storage-name';

const BACKEND_ORIGIN = 'http://localhost:8787';

// pdf.js needs its CMaps, standard fonts and wasm decoders at runtime; serving them
// ourselves keeps CJK/legacy-font scores readable without reaching any CDN.
const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm'];

const SERVICE_WORKER_TEMPLATE = 'src/app/pwa/service-worker.js';
// Code and styles are precached so the app opens offline. Fonts (dozens of CJK subsets) and
// pdf.js data are left to on-demand caching instead of being downloaded up front.
const PRECACHED_BUNDLE_FILE = /\.(m?js|css)$/;
// Listed by hand: index.html may be emitted after this plugin runs, and public/ files never enter the bundle.
const PRECACHED_FIXED_URLS = ['/index.html', '/manifest.webmanifest', '/icon/favicon.png', '/icon/app-icon-512.png'];

/** Emits /sw.js with this build's precache list; the list's hash versions the caches. */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'musheet-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const bundleUrls = Object.keys(bundle).filter(fileName => PRECACHED_BUNDLE_FILE.test(fileName)).map(fileName => `/${fileName}`);
      const precacheUrls = [...PRECACHED_FIXED_URLS, ...bundleUrls];
      const cacheVersion = createHash('sha256').update(precacheUrls.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync(SERVICE_WORKER_TEMPLATE, 'utf8')
        .replace('self.__CACHE_VERSION__', JSON.stringify(cacheVersion))
        .replace('self.__PRECACHE_URLS__', JSON.stringify(precacheUrls))
        .replace('self.__CACHE_NAME__', JSON.stringify(SERVICE_WORKER_CACHE));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    serviceWorkerPlugin(),
    viteStaticCopy({
      targets: PDFJS_ASSET_DIRS.map(dir => ({ src: `node_modules/pdfjs-dist/${dir}`, dest: 'pdfjs' })),
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@contract': fileURLToPath(new URL('./contract', import.meta.url)),
    },
  },
  server: {
    // Exposed on LAN so the app can be tried on a tablet during development.
    host: true,
    proxy: {
      '/api': BACKEND_ORIGIN,
      '/file': BACKEND_ORIGIN,
    },
  },
});
