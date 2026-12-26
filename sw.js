// Service worker for صلاتي. Bump VERSION on every deploy.
const VERSION = 'v3';
const CACHE = 'salahi-' + VERSION;
const PRECACHE = [
    "./",
    "./index.html",
    "./styles.css",
    "./app.js",
    "./player.js",
    "./manifest.webmanifest",
    "./lib/content.js",
    "./lib/surahs.js",
    "./lib/quran.js",
    "./lib/prayer-times.js",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./icons/icon-maskable-512.png",
    "./icons/apple-touch-icon.png",
    "./audio/afasy-001.mp3",
    "./audio/afasy-108.mp3",
    "./audio/afasy-112.mp3",
    "./audio/afasy-113.mp3",
    "./audio/afasy-114.mp3",
    "./audio/dosari-001.mp3",
    "./audio/dosari-108.mp3",
    "./audio/dosari-112.mp3",
    "./audio/dosari-113.mp3",
    "./audio/dosari-114.mp3",
    "./audio/minshawi-001.mp3",
    "./audio/minshawi-108.mp3",
    "./audio/minshawi-112.mp3",
    "./audio/minshawi-113.mp3",
    "./audio/minshawi-114.mp3",
    "./audio/muaiqly-001.mp3",
    "./audio/muaiqly-108.mp3",
    "./audio/muaiqly-112.mp3",
    "./audio/muaiqly-113.mp3",
    "./audio/muaiqly-114.mp3",
    "./audio/sobhi-001.mp3",
    "./audio/sobhi-108.mp3",
    "./audio/sobhi-112.mp3",
    "./audio/sobhi-113.mp3",
    "./audio/sobhi-114.mp3"
];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        await Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)));
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((name) => name.startsWith('salahi-') && name !== CACHE).map((name) => caches.delete(name)));
        await self.clients.claim();
    })());
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const offlinePage = () => caches.match('./index.html');

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // Quran audio streams straight from the network

    if (request.mode === 'navigate') {
        event.respondWith((async () => {
            try {
                const fresh = await Promise.race([
                    fetch(request),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 3500)),
                ]);
                const cache = await caches.open(CACHE);
                cache.put('./index.html', fresh.clone()).catch(() => undefined);
                return fresh;
            } catch {
                return (await offlinePage()) ?? fetch(request);
            }
        })());
        return;
    }

    event.respondWith((async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        try {
            const fresh = await fetch(request);
            if (fresh && fresh.ok) {
                const cache = await caches.open(CACHE);
                cache.put(request, fresh.clone()).catch(() => undefined);
            }
            return fresh;
        } catch {
            return cached ?? Response.error();
        }
    })());
});
