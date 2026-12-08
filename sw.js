/**
 * Lightweight Offline-First Service Worker for INFI-TAC Global Web PWA.
 * - Core app shell (HTML / JS / CSS / core metadata): Network-First with cache fallback (<250 KB precache).
 * - Heavy assets (pdf.js 1.65 MB & per-faction JSONs): Cached lazily on first use (Stale-While-Revalidate)
 *   so first-time web visitors enjoy instant sub-second page load!
 * - Never intercepts external AI API or Infinity Wiki requests.
 */
const CACHE_NAME = 'infi-tac-global-v2.2.1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/app.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './data/meta.json',
  './data/fp_index.json',
  './data/rules_n5.en.json',
  './data/its18_missions.en.json',
  './src/main.js',
  './src/version.js',
  './src/i18n/index.js',
  './src/i18n/en.js',
  './src/i18n/zh.js',
  './src/ai/providers.js',
  './src/ai/anthropic-adapter.js',
  './src/ai/provider-client.js',
  './src/data/db.js',
  './src/parsers/pdf-extract.js',
  './src/parsers/army-code.js',
  './src/parsers/list-parser.js',
  './src/parsers/semantic-aligner.js',
  './src/parsers/vision-importer.js',
  './src/engine/match-state.js',
  './src/engine/lt-analyzer.js',
  './src/engine/marker-solver.js',
  './src/engine/rules-search.js',
  './src/engine/vector-search.js',
  './src/harness/tools.js',
  './src/harness/red-team-auditor.js',
  './src/harness/orchestrator.js',
  './src/ui/markdown.js',
  './src/ui/onboarding.js',
  './src/ui/render-import.js',
  './src/ui/render-intel.js',
  './src/ui/render-query.js',
  './src/ui/render-rules.js',
  './src/ui/render-settings.js',
];

function isAppShellRequest(url) {
  const p = url.pathname;
  return (
    p.endsWith('/') ||
    p.endsWith('.html') ||
    p.endsWith('.js') ||
    p.endsWith('.css') ||
    p.endsWith('.webmanifest')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((asset) =>
            fetch(asset, { cache: 'reload' })
              .then((resp) => (resp.ok ? cache.put(asset, resp) : null))
              .catch(() => null)
          )
        )
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isAppShellRequest(url)) {
    event.respondWith(
      fetch(req)
        .then((networkResp) => {
          if (networkResp && networkResp.ok) {
            const copy = networkResp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return networkResp;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Lazy Stale-While-Revalidate for faction JSONs, pdf.js, and icons
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((networkResp) => {
          if (networkResp && networkResp.ok) {
            const copy = networkResp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return networkResp;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
