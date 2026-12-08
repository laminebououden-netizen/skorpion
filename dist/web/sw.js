// Hors ligne : l'appli fonctionne sans réseau une fois ouverte une première fois.
const CACHE = 'scorpion-v1-7';
const FICHIERS = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg',
  'lib/normalize.js', 'lib/lexique.js', 'lib/courses.js', 'lib/operations.js', 'lib/categories.js', 'lib/store.js', 'lib/observateur.js', 'lib/affichage.js',
  'lib/xlsx.js', 'lib/classeur.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
