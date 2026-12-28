// פתיחה גם בלי קליטה: קודם מהרשת, ואם אין אז מהזיכרון
const C = 'go2go-worker-2';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'w.js?v=2', 'manifest.webmanifest', '../logo.svg', '../logo-w.svg'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('go2go-worker-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const old = () => caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
  const net = fetch(e.request).then(r => { if (r.ok) { const x = r.clone(); caches.open(C).then(c => c.put(e.request, x)); } return r; });
  e.respondWith(Promise.race([net, new Promise(ok => setTimeout(ok, 4000)).then(old).then(m => m || net)]).catch(() => old().then(m => m || Response.error())));
});
