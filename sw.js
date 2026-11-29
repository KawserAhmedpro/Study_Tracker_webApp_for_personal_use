/**
 * StudyTracker — Service Worker (PWA Shell Cache)
 * Provides offline application shell caching while letting Firebase Auth and Firestore communicate directly with Google Cloud.
 */

const CACHE_NAME = 'studytracker-firebase-v1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/lib/chart.umd.min.js',
  './css/main.css',
  './css/auth.css',
  './css/dashboard.css',
  './css/planner.css',
  './css/timer.css',
  './css/history.css',
  './css/statistics.css',
  './css/settings.css',
  './js/app.js',
  './js/firebase/firebaseConfig.js',
  './js/firebase/firebaseAuth.js',
  './js/firebase/firestoreService.js',
  './js/models/validators.js',
  './js/services/studyService.js',
  './js/services/subjectService.js',
  './js/services/plannerService.js',
  './js/services/statisticsService.js',
  './js/services/timerService.js',
  './js/services/backupService.js',
  './js/components/icons.js',
  './js/components/toast.js',
  './js/components/modal.js',
  './js/components/subjectModal.js',
  './js/components/sessionModal.js',
  './js/components/taskModal.js',
  './js/components/importModal.js',
  './js/pages/auth.js',
  './js/pages/dashboard.js',
  './js/pages/planner.js',
  './js/pages/timer.js',
  './js/pages/history.js',
  './js/pages/statistics.js',
  './js/pages/settings.js',
  './js/utils/dateUtils.js',
  './js/utils/timeUtils.js',
  './js/utils/formatUtils.js',
  './js/utils/idUtils.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_ASSETS.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: 'no-cache' });
            if (response.ok) {
              await cache.put(assetUrl, response);
            }
          } catch (err) {
            console.warn('StudyTracker: Warning precaching', assetUrl, err);
          }
        })
      );
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Bypass service worker for Firebase, Google APIs, and auth endpoints
  if (
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebaseapp.com') ||
    url.hostname.includes('gstatic.com') ||
    !url.protocol.startsWith('http')
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // Cache hit: Return cached response immediately while revalidating in background
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, networkResponse);
              });
            }
          })
          .catch(() => {});

        return cachedResponse;
      }

      // Cache miss: Fetch from network
      return fetch(event.request)
        .then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return networkResponse;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
