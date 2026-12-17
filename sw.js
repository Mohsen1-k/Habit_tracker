'use strict';

const CACHE_NAME = 'chelleh-v2.2.0';
const APP_SHELL = [
  './',
  './index.html',
  './app.js?v=2.2.0',
  './chelleh-upgrade.js?v=2.2.0',
  './chelleh-ui-v2.js?v=2.2.0',
  './style.css?v=2.2.0',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

async function injectUiUpdate(response) {
  if (!response || !response.ok) return response;
  const html = await response.clone().text();
  if (html.includes('chelleh-ui-v2.js')) return response;

  const upgradeTag = '<script src="./chelleh-upgrade.js" defer></script>';
  const uiTag = '<script src="./chelleh-ui-v2.js" defer></script>';
  let updated = html;

  if (updated.includes(upgradeTag)) {
    updated = updated.replace(upgradeTag, `${upgradeTag}\n  ${uiTag}`);
  } else if (updated.includes('</body>')) {
    updated = updated.replace('</body>', `  ${uiTag}\n</body>`);
  } else {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.delete('etag');
  return new Response(updated, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.filter(path => path !== './' && path !== './index.html'));
    const response = await fetch('./index.html', { cache: 'reload' });
    const updated = await injectUiUpdate(response);
    await cache.put('./index.html', updated.clone());
    await cache.put('./', updated.clone());
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => /^(hamrah-adat-|chille-|chilleh-|chelleh-)/.test(key) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const updated = await injectUiUpdate(response);
        const cache = await caches.open(CACHE_NAME);
        await cache.put('./index.html', updated.clone());
        await cache.put('./', updated.clone());
        return updated;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    } catch (_) {
      return Response.error();
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({ type: 'OPEN_HOME' });
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow('./');
  })());
});
