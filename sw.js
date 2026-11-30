/* RSA Block Lab - sw.js
 * Service worker for the installed copy (http/https only; js/app.js never registers it on file:///).
 * Install: fetch every precache entry, check its SHA-256 against the build list, cache all of them only if all match.
 * Activate: delete every other rbl-* cache. Fetch: cache-first for same-origin GET, network fallback.
 * Update: a new version waits; the page is told ({type:'updateReady'}) and sends {type:'skipWaiting'} on Reload.
 * VERSION and PRECACHE are placeholders here; tools/build.js writes the real values into dist/local/sw.js. */
'use strict';

const VERSION = 'dev';
const PRECACHE = [];

const CACHE = 'rbl-' + VERSION;
const PREFIX = 'rbl-';
// Unbuilt source copy (repo root): no precache list, so it caches nothing and leaves other rbl-* caches alone
// (Cache Storage is shared per origin, and a built copy under dist/local/ may live on the same origin).
const DEV = PRECACHE.length === 0;

function hex(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}

async function fetchVerified(entry) {
  const url = new URL(entry.url, self.registration.scope).href;
  const res = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
  if (!res.ok) throw new Error(`precache: ${entry.url} answered ${res.status}`);
  const digest = hex(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
  if (digest !== entry.sha256) throw new Error(`precache: ${entry.url} has SHA-256 ${digest}, expected ${entry.sha256}`);
  return [url, res];
}

async function notify(message) {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of list) c.postMessage(message);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    if (DEV) { await self.skipWaiting(); return; }
    // Fetch and verify everything first; nothing is cached unless every file matches (else install fails).
    const verified = await Promise.all(PRECACHE.map(fetchVerified));
    await caches.delete(CACHE); // a half-written cache of the same version must not survive
    const cache = await caches.open(CACHE);
    await Promise.all(verified.map(([url, res]) => cache.put(url, res)));
    // First install activates at once; an update waits until the page asks (Update ready · Reload).
    if (self.registration.active) await notify({ type: 'updateReady', version: VERSION });
    else await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = DEV ? [] : await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (DEV || req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return; // passed through untouched
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    return hit || fetch(req);
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'skipWaiting') self.skipWaiting();
  else if (data.type === 'getVersion' && event.source) event.source.postMessage({ type: 'version', version: VERSION, cache: CACHE });
});
