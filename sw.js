/* Funcionamiento sin conexión. En cada cambio de la app hay que subir VERSION (v1, v2, v3…). */
const VERSION = 'v6';
const CACHE = 'suscripciones-' + VERSION;
const ARCHIVOS = [
  './',
  'index.html',
  'iconos.js',
  'manrope.woff2',
  'cripto.js',
  'seguridad.js',
  'styles.css',
  'modelo.js',
  'csv.js',
  'sync.js',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k.startsWith('suscripciones-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // el script de Google va directo a la red
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const r = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('index.html') : null);
      return r || fetch(req);
    })
  );
});
