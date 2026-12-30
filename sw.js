// Service worker for صلاتي. Bump VERSION on every deploy.
const VERSION = 'v51';
const CACHE = 'salahi-' + VERSION;

// Only what the first screen needs: the shell, the styles and the code.
// Audio is cached the first time it is played instead of on install, so the
// app opens fast on a weak connection.
const PRECACHE = [
    "./",
    "./index.html",
    "./styles.css",
    "./gold.css",
    "./app.js",
    "./player.js",
    "./manifest.webmanifest",
    "./lib/content.js",
    "./lib/surahs.js",
    "./lib/quran.js",
    "./lib/duas.js",
    "./lib/prayer-times.js",
    "./reciters31.js",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./icons/icon-maskable-512.png",
    "./icons/apple-touch-icon.png"
];

const OFFLINE_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>صلاتي</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0d1524;color:#f5efe2;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;padding:24px;line-height:1.8}strong{display:block;font-size:20px;margin-bottom:8px;color:#e8c766}</style>
</head><body><div><strong>مفيش نت ومفيش نسخة محفوظة</strong>افتح التطبيق مرة والنت شغال، وبعدها هيشتغل من غير نت.</div></body></html>`;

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

// Keep a copy of the page in the background without making the user wait for it.
const refreshShell = (request) => (async () => {
    try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            await cache.put('./index.html', fresh.clone());
        }
        return fresh;
    } catch {
        return null;
    }
})();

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
        // Serve the saved copy immediately and refresh it in the background:
        // the app opens in well under a second, even on a slow connection.
        const network = refreshShell(request);
        event.waitUntil(network.catch(() => undefined));
        event.respondWith((async () => {
            const cached = await caches.match('./index.html');
            if (cached) return cached;
            const fresh = await network;
            if (fresh) return fresh;
            return new Response(OFFLINE_HTML, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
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
            return new Response('', { status: 504, statusText: 'offline' });
        }
    })());
});
