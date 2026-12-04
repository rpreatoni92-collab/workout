/* Static shell only. The build replaces the hash and the explicit asset list. */
const CACHE_PREFIX = `passo-shell-v1:${self.registration.scope}:`;
const CACHE_NAME = CACHE_PREFIX + '__PASSO_BUILD_HASH__';
const ASSETS = ['__PASSO_SHELL_ASSETS__'];
const urls = ASSETS.map(path => new URL(path, self.registration.scope).href);
const allowed = new Set(urls);
const home = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(urls)));
  // A running session keeps its release until explicit in-app activation.
});
self.addEventListener('message', event => {
  if (event.data?.type === 'IRONVALE_ACTIVATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  // Never intercept Auth callbacks, query strings, API traffic, or external SDKs.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search || !allowed.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Keep HTML and modules in the same installed release until the next worker
    // activates naturally. Network-first HTML could mix new markup with old JS.
    const cached = await cache.match(request) || (request.mode === 'navigate' ? await cache.match(home) : null);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode !== 'navigate') throw error;
      return new Response('Apri IRONVALE online almeno una volta per renderlo disponibile sul dispositivo.',
        { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
