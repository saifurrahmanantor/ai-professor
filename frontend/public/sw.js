/* Offline support: pages come from the network first, built files from the cache. API answers are never stored. */
const CACHE = 'ai-professor-v2', BASE = new URL('./', location).pathname;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE, `${BASE}manifest.webmanifest`, `${BASE}icon-192.png`])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ai-professor') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname.startsWith('/__clerk')) return;
  const keep = (r) => { if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; };
  if (url.pathname.startsWith('/_next/static/') || /\/c-\w+\.js$|\.(woff2|png|svg)$/.test(url.pathname)) { e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(keep))); return; }
  if (e.request.mode === 'navigate' || /\.(js|css)$/.test(url.pathname)) e.respondWith(fetch(e.request).then(keep).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' && (await caches.match(BASE))) || Response.error()));
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow(BASE)))); });
