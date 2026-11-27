/* JALIMA EXPRESS - service worker
   - Archivos de la app: red primero, y si no hay internet usa la copia guardada.
   - Librerías de Firebase (gstatic, con versión fija): copia guardada primero.
   - Notificaciones push: muestra el aviso aunque la app esté cerrada. */
const VERSION = 'jx-v4';
const SHELL = [
  './', './index.html', './css/styles.css', './js/app.js', './js/config.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }))
    );
  }
});

/* ---- notificaciones push ---- */
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = {}; }
  const d = p.data || {}, n = p.notification || {};
  const title = d.title || n.title || 'JALIMA EXPRESS';
  const opts = {
    body: d.body || n.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    tag: d.tag || d.orderId || 'jalima',
    renotify: true,
    vibrate: [250, 120, 250, 120, 250],
    requireInteraction: d.urgent === '1',
    data: { url: './' }
  };
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      if (d.type === 'update') list.forEach(c => c.postMessage({ type: 'update' }));
      // Si la app está abierta y visible, ya avisa por dentro (sonido y mensaje): no duplicar.
      if (list.some(c => c.visibilityState === 'visible')) return;
      return self.registration.showNotification(title, opts);
    })
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const c = list.find(x => 'focus' in x);
      return c ? c.focus() : self.clients.openWindow('./');
    })
  );
});
