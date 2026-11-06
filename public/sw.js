/* GrooFlow PWA — caché mínima del shell (no cachea API ni datos). */
const CACHE = 'grooflow-shell-v4';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // No cachear API, assets ni el index: evita pantallas rotas tras un deploy.
  if (
    url.pathname.includes('/grooflow/api') ||
    url.pathname.includes('/assets/') ||
    url.pathname.endsWith('/grooflow/') ||
    url.pathname.endsWith('/grooflow/index.html') ||
    url.pathname.endsWith('/index.html')
  ) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req));
  }
});
