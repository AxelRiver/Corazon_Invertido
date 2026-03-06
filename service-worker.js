// service-worker.js
const CACHE_NAME = 'corazon-corazon-v1';     // Cambia el número cuando actualices mucho
const STATIC_ASSETS = [
  '/',                        // la página principal (index.html)
  '/index.html',              // por si acceden directamente
  // Si tienes otros archivos estáticos agrégalos aquí, ej:
  // '/styles.css',
  // '/logo.png',
  // etc.
];

const DYNAMIC_CACHE_NAME = 'corazon-dynamic-v1';

// Archivos que queremos que se cacheen dinámicamente (como el mp3)
const AUDIO_FILES = [
  '/1.mp3'
];

// ── Instalación: pre-caché archivos estáticos ───────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Pre-cargando assets estáticos');
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => self.skipWaiting()) // Activar inmediatamente el nuevo SW
  );
});

// ── Activación: limpiar cachés viejos ────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => {
          return name !== CACHE_NAME && name !== DYNAMIC_CACHE_NAME;
        }).map(name => {
          console.log('[SW] Eliminando caché antigua:', name);
          return caches.delete(name);
        })
      );
    }).then(() => self.clients.claim()) // Tomar control de las páginas inmediatamente
  );
});

// ── Interceptar peticiones (fetch) ───────────────────────────────────────────
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Solo manejar peticiones del mismo origen (por seguridad)
  if (url.origin !== self.location.origin) {
    return; // dejar que el navegador maneje peticiones cross-origin
  }

  // 1. Archivos estáticos → Cache First
  if (STATIC_ASSETS.some(asset => event.request.url.includes(asset)) ||
      event.request.url.endsWith('.html') ||
      event.request.url.endsWith('/')) {
    
    event.respondWith(
      caches.match(event.request)
        .then(cachedResponse => {
          // Devolver del caché si existe
          if (cachedResponse) {
            return cachedResponse;
          }
          // Si no → red + guardar en caché
          return fetch(event.request).then(networkResponse => {
            if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
              return networkResponse;
            }
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME)
              .then(cache => cache.put(event.request, responseToCache));
            return networkResponse;
          }).catch(() => {
            // Offline fallback (puedes devolver una página offline personalizada)
            return caches.match('/index.html');
          });
        })
    );
    return;
  }

  // 2. Audio (1.mp3) → Network First, pero cachear para offline futuro
  if (AUDIO_FILES.some(file => event.request.url.includes(file))) {
    event.respondWith(
      fetch(event.request)
        .then(networkResponse => {
          if (!networkResponse || networkResponse.status !== 200) {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(DYNAMIC_CACHE_NAME)
            .then(cache => {
              cache.put(event.request, responseToCache);
            });
          return networkResponse;
        })
        .catch(() => {
          // Si falla la red → intentar desde caché
          return caches.match(event.request)
            .then(cached => cached || new Response('Sin conexión y audio no cacheado aún', { status: 503 }));
        })
    );
    return;
  }

  // Todo lo demás → intenta red primero, fallback a caché
  event.respondWith(
    fetch(event.request)
      .catch(() => caches.match(event.request))
  );
});