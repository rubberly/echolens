// Sightline service worker: the app opens offline after the first visit.
// The sound model and its runtime are cached the first time sound alerts load.
const VERSION = 'echolens-v32';
const RUNTIME = 'echolens-runtime';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'lab.html', 'lab.js', 'speak.html', 'speak.js',
  'test.html', 'test.js', 'sitewrite.js', 'results.js', 'private-asr.js', 'asr-worker.js', 'room.js', 'play.js', 'phone3d.js', 'motion.js',
  'pitch.html', 'pitch.css', 'pitch.js', 'languages.js', 'lablock.js', 'home-train.js', 'media-captions.js', 'accuracy.html', 'accuracy.js', 'notes.js', 'i18n.js', 'i18n-es.js', 'media/eval/set.json', 'slides.html', 'report.html', 'qa.html',
  'media/diagram.svg', 'media/qr-app.svg', 'media/qr-pitch.svg'];
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== RUNTIME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // App files: network first so updates arrive; the cache is used when offline.
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (RUNTIME_HOSTS.includes(url.hostname)) {
    // Pinned libraries, the sound model and fonts don't change: cache first.
    e.respondWith(caches.open(RUNTIME).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
  }
});

// Tapping an alert notification (on the phone or the watch) brings Sightline to the front.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = all.find(c => new URL(c.url).pathname.endsWith('/') || c.url.includes('index.html'));
    if (app) return app.focus();
    return self.clients.openWindow('./');
  })());
});
