// Service worker for offline play; not part of the bundle. tools/build-sw.js puts these in front:
// VERSION  hash of the release
// PAGE     content of index.html
// ASSETS   URLs of the script and styles that page loads

const PREFIX = 'neotris-'; // other sites on the same origin have caches too
const CACHE = PREFIX + VERSION;
const HOME = new URL('./', self.location).href;
const NETWORK_WAIT = 3000; // then a bad connection counts as none

const htmlResponse = (html) =>
  new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

// Stores a whole release or nothing. The page comes from this file instead of the network, so
// it always fits the assets, even while a server still hands out the previous one.
async function store() {
  const cache = await caches.open(CACHE);
  await cache.addAll(ASSETS);
  await cache.put(HOME, htmlResponse(PAGE));
  await self.skipWaiting();
}

async function removeOldReleases() {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  }
}

// The newest page when online, the stored one otherwise.
async function openPage() {
  try {
    const response = await fetch(HOME, {
      cache: 'no-cache', signal: AbortSignal.timeout(NETWORK_WAIT),
    });
    if (response.ok) return htmlResponse(await response.text());
  } catch {
    // offline or too slow
  }
  return await caches.match(HOME) ?? Response.error();
}

async function openAsset(request) {
  return await caches.match(request) ?? fetch(request);
}

self.addEventListener('install', (e) => e.waitUntil(store()));
self.addEventListener('activate', (e) => e.waitUntil(removeOldReleases()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = request.url.split(/[?#]/)[0];
  if (request.mode === 'navigate') {
    if (url === HOME || url === `${HOME}index.html`) e.respondWith(openPage());
  } else if (url.startsWith(`${HOME}assets/`)) {
    e.respondWith(openAsset(request));
  }
});
