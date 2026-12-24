// Nijatask service worker: caches the app shell so the PWA also opens offline.
// It does not touch API or Cloudinary requests (other origins): data always comes from the network.
// __BUILD_ID__ is replaced with a hash of the files on every build (vite.config.ts): a new deploy removes the old cache.
const CACHE = 'nijatask-__BUILD_ID__';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const save = (key, res) => {
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(key, copy));
  }
  return res;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Pages: network first (so a new version arrives immediately), the cached shell if offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => save('/', res))
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Vite files carry a hash in their name and never change: cache first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => save(req, res))));
    return;
  }

  // Icons, manifest, etc.: serve from cache immediately, refresh in the background
  event.respondWith(
    caches.match(req).then((hit) => {
      const fresh = fetch(req).then((res) => save(req, res));
      return hit || fresh;
    })
  );
});

// Push notification: the server sends { title, body, url }
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    // The title does not include the app name: iOS adds "from Nijatask" itself
    self.registration.showNotification(data.title || 'New notification', {
      body: data.body || '',
      icon: '/icon-192.png',
      data: { url: data.url || '/' },
    })
  );
});

// When a notification is tapped: go to an open window if there is one, otherwise open the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) return win.navigate(url).then((c) => (c || win).focus());
      return self.clients.openWindow(url);
    })
  );
});
