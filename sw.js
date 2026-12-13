const CACHE_NAME = 'lederg-net-shell-v26';
const CORE_ASSETS = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './styles.css', './styles-v3.css', './app.js', './panzer-tools.js', './music-cover.svg', './services/ai-command-center/', './services/ai-command-center/index.html', './services/ai-command-center/app.js', './services/ai-command-center/styles.css', './services/ai-command-center/providers.json', './services/ledergtube/', './services/ledergtube/index.html', './services/ledergtube/app.js', './services/ledergtube/styles.css'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put('./index.html', response.clone()));
      return response;
    }).catch(async () => (await caches.match(request)) || (await caches.match('./index.html')) || (await caches.match('./'))));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    return response;
  })));
});