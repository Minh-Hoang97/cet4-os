const CACHE_NAME = 'cet4-os-shell-v6';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/theme-pixel-dark.css',
  './js/app.js',
  './js/core/storage.js',
  './js/core/rpg.js',
  './js/core/companion.js',
  './js/core/router.js',
  './js/engine/sm2.js',
  './js/engine/tts.js',
  './js/engine/lrc.js',
  './js/modules/dashboard.js',
  './js/modules/vocab.js',
  './js/modules/listening.js',
  './js/modules/reading.js',
  './js/modules/grammar.js',
  './js/modules/writing.js',
  './js/modules/mistakes.js',
  './js/modules/mock.js',
  './js/modules/vault.js',
  './data/vocab_tier1_core.json',
  './data/vocab_tier2_high.json',
  './data/vocab_tier3_sprint.json',
  './data/vocab_synonyms.json',
  './data/listening_drills.json',
  './data/reading_bank.json',
  './data/grammar_surgery.json',
  './data/writing_trans.json',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return resp;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
