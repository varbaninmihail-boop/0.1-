// Service worker: запоминаем открытые страницы, чтобы без интернета хоть что-то показывалось
const CACHE = 'grushhub-v4'
const FILES = ['/static/css/app.css', '/static/js/splash.js', '/static/js/motion.js', '/static/img/logo.svg', '/static/img/icon-192.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  )
  self.clients.claim()
})

// сначала сеть, если её нет — из кэша. POST (заявки, сообщения) не трогаем
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) return

  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() => caches.match(event.request))
  )
})
