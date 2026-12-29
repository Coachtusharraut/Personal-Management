const CACHE = 'lifeos-workout-shell-v3';
const SHELL_FILES = ['/', '/index.html', '/manifest.webmanifest', '/lifeos-icon.svg', '/go-eagle.html', '/eagle-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/__/') || url.pathname.includes('firestore') || url.pathname.includes('identitytoolkit')) return;

  if (request.mode === 'navigate') {
    const fallback = url.pathname === '/go-eagle.html' ? '/go-eagle.html' : '/index.html';
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match(fallback)))
    );
    return;
  }

  if (url.pathname === '/go-eagle.html' || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { data: { title: 'Daily Workout Ready', body: event.data?.text() || 'Tap to open in landscape.' } };
  }

  const data = payload.data || {};
  const notif = payload.notification || {};
  const title = data.title || notif.title || 'Tushar LifeOS · Workout Ready 💪';
  const body = data.body || notif.body || 'Tap to launch today’s video in landscape.';
  const dayKey = data.dayKey || 'today';
  const targetUrl =
    data.url || `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&source=notification`;
  const sparkUrl =
    data.sparkUrl ||
    `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&spark=1&source=notification`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/lifeos-icon.svg',
      badge: '/lifeos-icon.svg',
      tag: data.tag || `lifeos-workout-${dayKey}`,
      renotify: true,
      requireInteraction: false,
      vibrate: [140, 70, 140],
      data: {
        url: targetUrl,
        sparkUrl,
        snoozeUrl: '/?tab=workout&action=snooze15&source=notification',
        dayKey
      },
      actions: [
        { action: 'start', title: 'Start Landscape' },
        { action: 'spark5', title: '5-Min Spark' },
        { action: 'snooze15', title: 'Snooze 15m' }
      ]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  let relativeUrl = data.url || '/?tab=workout&day=today&autoplay=1&layout=landscape&source=notification';
  if (event.action === 'snooze15') {
    relativeUrl = data.snoozeUrl || '/?tab=workout&action=snooze15&source=notification';
  } else if (event.action === 'spark5') {
    relativeUrl = data.sparkUrl || '/?tab=workout&day=today&autoplay=1&layout=landscape&spark=1&source=notification';
  }

  const targetFullUrl = new URL(relativeUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        const clientPath = new URL(client.url).pathname;
        if (clientPath !== '/go-eagle.html' && 'focus' in client) {
          client.postMessage({ type: 'WORKOUT_NAVIGATE', url: relativeUrl });
          if ('navigate' in client) {
            return client.navigate(targetFullUrl).then((navClient) => navClient?.focus() || client.focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetFullUrl);
      }
      return undefined;
    })
  );
});
