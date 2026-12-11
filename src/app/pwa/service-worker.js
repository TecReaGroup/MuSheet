// Build template: vite.config.ts injects the placeholders below and emits the result as /sw.js.
// API data and PDFs are cached in IndexedDB by the app itself (they must also work over plain HTTP,
// where service workers are unavailable), so this worker only keeps the app shell and static files.

const CACHE_VERSION = self.__CACHE_VERSION__;
const PRECACHE_URLS = self.__PRECACHE_URLS__;
// From SERVICE_WORKER_CACHE in src/shared/storage/storage-name.ts.
const CACHE_NAME = self.__CACHE_NAME__;

const SHELL_CACHE = `${CACHE_NAME.shellPrefix}${CACHE_VERSION}`;
const STATIC_CACHE = `${CACHE_NAME.staticPrefix}${CACHE_VERSION}`;
const IMMUTABLE_CACHE = CACHE_NAME.immutable;
const SHARED_FILE_CACHE = CACHE_NAME.sharedFile;
const VERSIONED_CACHE_PREFIXES = [CACHE_NAME.shellPrefix, CACHE_NAME.staticPrefix];

const APP_SHELL_URL = '/index.html';
// Past this, a slow or half-reachable server loses to the cached shell; the app then reads cached data.
const NAVIGATION_TIMEOUT_MS = 3000;
const SKIP_WAITING_MESSAGE = 'skip-waiting';
// Must match share_target in public/manifest.webmanifest.
const SHARE_TARGET_PATH = '/share-target';
const SHARE_TARGET_FILE_FIELD = 'file';
const SHARE_LANDING_URL = '/';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const isCurrent = name => name === SHELL_CACHE || name === STATIC_CACHE;
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => VERSIONED_CACHE_PREFIXES.some(prefix => name.startsWith(prefix)) && !isCurrent(name))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

// The page asks for this after the user accepts the update prompt, so a release never swaps code mid-performance.
self.addEventListener('message', event => {
  if (event.data === SKIP_WAITING_MESSAGE) void self.skipWaiting();
});

function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

async function respondToNavigation(request) {
  try {
    const response = await withTimeout(fetch(request), NAVIGATION_TIMEOUT_MS);
    // A reverse proxy answers 502/504 while the app server is down; treat that as offline too.
    if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
    return response;
  } catch {
    return (await caches.match(APP_SHELL_URL)) ?? Response.error();
  }
}

async function respondCacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Only complete 200s: 206 range replies and 401s from an expired session must not be replayed.
  if (response.status === 200) {
    const cache = await caches.open(cacheName);
    void cache.put(request, response.clone());
  }
  return response;
}

function cacheNameFor(pathname) {
  if (pathname.startsWith('/assets/')) return IMMUTABLE_CACHE;
  // PDFs stream with range requests and are stored by the app in IndexedDB.
  if (pathname.startsWith('/file/pdf/')) return undefined;
  if (pathname.startsWith('/file/')) return IMMUTABLE_CACHE;
  if (pathname.startsWith('/pdfjs/') || pathname.startsWith('/icon/')) return STATIC_CACHE;
  if (PRECACHE_URLS.includes(pathname)) return SHELL_CACHE;
  return undefined;
}

// The page cannot read a POST body it was navigated with, so the worker parks the files in a cache
// and redirects; the app picks them up from there on its next mount.
async function receiveSharedFiles(request) {
  const formData = await request.formData();
  const files = formData.getAll(SHARE_TARGET_FILE_FIELD).filter(entry => entry instanceof File);
  await caches.delete(SHARED_FILE_CACHE);
  const cache = await caches.open(SHARED_FILE_CACHE);
  // The key carries the file name; the index keeps two files with the same name apart.
  await Promise.all(files.map((file, index) => cache.put(
    `/shared-file/${index}/${encodeURIComponent(file.name)}`,
    new Response(file, { headers: { 'Content-Type': file.type } }),
  )));
  return Response.redirect(SHARE_LANDING_URL, 303);
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === 'POST' && url.pathname === SHARE_TARGET_PATH) {
    event.respondWith(receiveSharedFiles(request));
    return;
  }
  if (request.method !== 'GET') return;

  // Navigations into the API are file downloads (the APK), which may wait on GitHub far past the shell timeout.
  if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    event.respondWith(respondToNavigation(request));
    return;
  }
  const cacheName = cacheNameFor(url.pathname);
  if (cacheName) event.respondWith(respondCacheFirst(request, cacheName));
});
