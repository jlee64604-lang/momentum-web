// 앱 파일을 변경해 배포할 때 버전을 올린다. 새 버전은 기존 창을 닫은 뒤 적용된다.
const prefix = 'momentum-shell:' + self.registration.scope + ':';
const cacheName = prefix + 'eeeed8432f4b636ada30';
const files = [
  'index.html', 'assets/css/style.css', 'assets/js/app.js', 'assets/js/ai-config.js', 'assets/js/ai-chat.js', 'manifest.webmanifest',
  'assets/icons/momentum-180.png', 'assets/icons/momentum-192.png', 'assets/icons/momentum-512.png'
];
const urls = new Set(files.map(path => new URL(path, self.registration.scope).href));
const entry = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...urls].map(url => new Request(url, {cache: 'reload'})))
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  let url = request.url;
  if (request.mode === 'navigate') {
    const path = new URL(url);
    path.search = '';
    if (path.href !== self.registration.scope && path.href !== entry) return;
    url = entry;
  }
  if (!urls.has(url)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(url)) || fetch(request)));
});
