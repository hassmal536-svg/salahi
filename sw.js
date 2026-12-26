// Service worker for صلاتي. Bump VERSION on every deploy.
const VERSION = 'v36';
const CACHE = 'salahi-' + VERSION;
const PRECACHE = [
    "./gold.css",
    "./lib/salahi-reciters.js",
    "./salahi-stories.js",
    "./audio/adhan.mp3",
    "./audio/salawat.mp3",
    "./",
    "./index.html",
    "./styles.css",
    "./app.js",
    "./player.js",
    "./manifest.webmanifest",
    "./lib/content.js",
    "./lib/surahs.js",
    "./lib/quran.js",
    "./lib/duas.js",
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


// Push is wired so a sender can reach installed copies; nothing sends yet.
self.addEventListener('push', (event) => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
    event.waitUntil(self.registration.showNotification(data.title || 'صلاتي', {
        body: data.body || 'حان وقت الصلاة',
        tag: 'salahi-adhan',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        vibrate: [300, 150, 300, 150, 300],
        requireInteraction: true,
        data: { url: './#/' },
    }));
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        all.forEach((client) => client.postMessage({ type: 'ADHAN_PUSH' }));
    })());
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const open = all.find((client) => client.url.includes(self.registration.scope));
        if (open) { await open.focus(); open.postMessage({ type: 'ADHAN_OPEN' }); return; }
        await self.clients.openWindow('./#/');
    })());
});

const offlinePage = () => caches.match('./index.html');

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    const AUDIO_HOSTS = ['audio.opendua.org', 'everyayah.com', 'cdn.islamic.network', 'cdn.mp3quran.net', 'www.islamcan.com'];
    if (url.origin !== self.location.origin) {
        // recitation and adhan audio: keep a copy after the first play so it works offline
        if (!AUDIO_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))) return;
        event.respondWith((async () => {
            const cached = await caches.match(request);
            if (cached) return cached;
            const fresh = await fetch(request);
            if (fresh && (fresh.ok || fresh.type === 'opaque')) {
                const cache = await caches.open(CACHE);
                cache.put(request, fresh.clone()).catch(() => undefined);
            }
            return fresh;
        })());
        return;
    }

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
