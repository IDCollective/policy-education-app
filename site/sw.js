// Keeps a copy of the page on the phone so the app opens without a signal.
// It always tries the internet first, so changes show up right away. Sign-ups never pass through here.
'use strict';

const CACHE = 'capitol-1';
const WAIT_MS = 4000;
const FILES = [
  './',
  'app.js',
  'config.js',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  'fonts/caveat-latin-700-normal.woff2',
  'fonts/courier-prime-latin-700-normal.woff2',
  'fonts/gochi-hand-latin-400-normal.woff2',
  'img/favicon.svg',
  'img/wash-dates.webp',
  'img/wash-how.webp',
  'img/wash-in.webp',
  'img/wash-speak.webp',
  'img/wash-start.webp',
  'img/wash-support.webp',
  'img/wash-topics.webp',
  'img/wash-you.webp',
  'index.html',
  'privacy.html',
  'styles.css',
  'terms.html'
];

self.addEventListener('install', (event) => {
  const fresh = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

async function answer(request) {
  const url = new URL(request.url);
  const key = url.origin + url.pathname;
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  const live = fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' })).then((response) => {
    if (response.ok && response.type === 'basic' && !response.redirected && saved) cache.put(key, response.clone());
    return response;
  });
  if (!saved) return live;
  const slow = new Promise((resolve) => setTimeout(resolve, WAIT_MS, saved.clone()));
  return Promise.race([live.catch(() => saved), slow]);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answer(request));
});
