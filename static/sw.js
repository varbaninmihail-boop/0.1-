// Service worker: запоминаем открытые страницы, чтобы без интернета хоть что-то показывалось
const CACHE = 'grushhub-v12'
const FILES = ['/static/css/app.css', '/static/js/splash.js', '/static/js/motion.js', '/static/img/logo.svg', '/static/img/icon-192.png', '/static/offline.html']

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

// сначала сеть, если её нет — из кэша. Только страницы и статика: опросы чатов, звонков
// и новых сообщений идут мимо, иначе при плохой связи можно увидеть старые данные
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (event.request.mode !== 'navigate' && !url.pathname.startsWith('/static/')) return

  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() => caches.match(event.request)
        // страницы нет в кэше - хотя бы скажем, что пропал интернет, а не белый экран
        .then(cached => cached || (event.request.mode === 'navigate' ? caches.match('/static/offline.html') : undefined)))
  )
})
