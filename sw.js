// Permite abrir la app sin conexión. Con conexión siempre coge la versión más nueva.

// Subir el número cada vez que se publiquen cambios.
const CACHE = 'patrimonio-v2';

const FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/calc.js',
  './js/categories.js',
  './js/charts.js',
  './js/dates.js',
  './js/demo.js',
  './js/money.js',
  './js/prices.js',
  './js/quotes.js',
  './js/store.js',
  './js/ui.js',
  './js/views/assets.js',
  './js/views/common.js',
  './js/views/debts.js',
  './js/views/forms.js',
  './js/views/investment-form.js',
  './js/views/settings.js',
  './js/views/summary.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // `reload` evita guardar copias antiguas de la caché del navegador.
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('patrimonio-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(async () => {
        const saved = await caches.match(request, { ignoreSearch: true });
        if (saved) return saved;
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      }),
  );
});
