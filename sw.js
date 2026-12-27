// go2go service worker: התראות + עבודה מהירה
const API = 'https://script.google.com/macros/s/AKfycbz2XgToCgu_mWmyUOduU6KxQF2RPe49ZoD9cv6BBLKoBlerskbwKGkOg_pnmf1khPOw/exec';
const SHELL = 'go2go-shell-v80';
const FILES = ['./', 'index.html', 'app.js?v=80', 'logo.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('go2go-shell') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// קבצי האפליקציה: קודם מהרשת. אם אין רשת, או שהיא איטית (4 שניות), מהזיכרון
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  const nav = e.request.mode === 'navigate', key = nav ? u.origin + u.pathname : e.request; // קוד נשמר לפי גרסה, כדי שדף חדש לא יקבל קוד ישן
  const old = () => caches.match(key).then(m => m || (nav ? caches.match('index.html') : undefined));
  const net = fetch(e.request).then(r => {
    if (r.ok && !nav) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(key, copy)); }
    return r;
  });
  const slow = new Promise(ok => setTimeout(ok, 4000)).then(old).then(m => m || net);
  e.respondWith(Promise.race([net, slow]).catch(() => old().then(m => m || Response.error())));
});

async function cfg(key, val) {
  const c = await caches.open('go2go-cfg');
  if (val !== undefined) return c.put('/cfg/' + key, new Response(String(val)));
  const r = await c.match('/cfg/' + key);
  return r ? r.text() : '';
}

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const code = await cfg('code');
    const since = +(await cfg('last')) || 0;
    let list = [];
    try {
      const r = await fetch(API + '?api=alerts&code=' + encodeURIComponent(code) + '&since=' + since);
      list = (await r.json()).list || [];
    } catch (err) {}
    if (!list.length) {
      return self.registration.showNotification('orange2go', { body: 'יש עדכון חדש באפליקציה', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'he', dir: 'rtl' });
    }
    await cfg('last', Math.max.apply(null, list.map(a => a.id)));
    for (const a of list.slice(0, 3).reverse()) {
      await self.registration.showNotification(a.title, {
        body: a.body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'a' + a.id, lang: 'he', dir: 'rtl',
        data: { tab: /רואה החשבון/.test(a.title) ? 'print' : /סבב|ממלאים|מילוי|בוקר|תגבור|יוצא/.test(a.title) ? 'plan' : /ליד|לחזור אליהם/.test(a.title) ? 'lead' : /להיגמר:/.test(a.title) ? 'inv' : /הערה|תמונה/.test(a.title) ? 'alerts' : 'mac' }
      });
    }
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = (e.notification.data && e.notification.data.tab) || 'mac';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { c.postMessage({ tab: tab }); return c.focus(); }
    return self.clients.openWindow('./?tab=' + tab);
  }));
});
