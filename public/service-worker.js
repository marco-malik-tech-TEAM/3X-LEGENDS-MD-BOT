'use strict';
const CACHE_NAME = '3x-legends-shell-v1';
const SHELL_FILES = [
    '/offline.html',
    '/style.css', '/app.js', '/bg.js', '/pwa-install.js',
    '/admin.css', '/admin.js',
    '/manifest.webmanifest', '/admin-manifest.webmanifest',
    '/logo.jpg', '/icons/icon-192.png', '/icons/icon-512.png',
    '/icons/icon-512-maskable.png', '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(caches.keys().then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('3x-legends-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    // Never cache session state, admin/API responses, or live Socket.IO traffic.
    if (url.pathname.startsWith('/admin/api/') || url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
        return;
    }

    if (!/\.(?:css|js|png|jpe?g|webmanifest)$/i.test(url.pathname)) return;
    const cachePromise = caches.open(CACHE_NAME);
    const cachedPromise = cachePromise.then((cache) => cache.match(request));
    const refreshPromise = cachePromise.then((cache) => fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
    }));
    event.waitUntil(refreshPromise.catch(() => {}));
    event.respondWith(cachedPromise.then((cached) => cached || refreshPromise));
});
