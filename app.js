import { PRAYERS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS, dayKey, shiftDays, logged, streakOf, ADHKAR, fullProgress } from './lib/content.js';
import { DUAS, DUAS_CREDIT } from './lib/duas.js';
import { PRAYER_KEYS, PRAYER_LABELS, clockIn, nextPrayer, timesFor } from './lib/prayer-times.js';
import { renderQuran, stopAudio } from './player.js';

const CITIES = [
    { id: 'cairo', name: 'القاهرة', lat: 30.0444, lng: 31.2357 },
    { id: 'giza', name: 'الجيزة', lat: 30.0131, lng: 31.2089 },
    { id: 'alexandria', name: 'الإسكندرية', lat: 31.2001, lng: 29.9187 },
    { id: 'mansoura', name: 'المنصورة', lat: 31.0409, lng: 31.3785 },
    { id: 'tanta', name: 'طنطا', lat: 30.7865, lng: 31.0004 },
    { id: 'damanhour', name: 'دمنهور', lat: 31.0341, lng: 30.4682 },
    { id: 'edku', name: 'إدكو', lat: 31.3057, lng: 30.2986 },
    { id: 'kafrelsheikh', name: 'كفر الشيخ', lat: 31.11, lng: 30.94 },
    { id: 'damietta', name: 'دمياط', lat: 31.4165, lng: 31.8133 },
    { id: 'zagazig', name: 'الزقازيق', lat: 30.5877, lng: 31.502 },
    { id: 'banha', name: 'بنها', lat: 30.466, lng: 31.1848 },
    { id: 'asyut', name: 'أسيوط', lat: 27.1809, lng: 31.1837 },
];

const store = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem('salahi.' + key);
            return raw ? JSON.parse(raw) : fallback;
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem('salahi.' + key, JSON.stringify(value)); } catch { /* private mode */ }
    },
};

const ar2 = (value) => new Intl.NumberFormat('ar-EG', { minimumIntegerDigits: 2, useGrouping: false }).format(value);
const pad2 = (value) => String(value).padStart(2, '0');
const mmss = (value) => {
    const total = Math.max(0, Math.round(value || 0));
    return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
};
const root = () => document.getElementById('view');
let ticker = null;

const city = () => CITIES.find((entry) => entry.id === store.get('city', 'cairo')) ?? CITIES[0];

function setView(html) {
    root().innerHTML = html;
}

function headerLine() {
    const today = new Date();
    document.getElementById('today-line').textContent = `${WEEKDAYS[today.getDay()]} ${today.getDate()} ${MONTHS[today.getMonth()]}`;
}

/* ---------- prayer times ---------- */

function renderTimes() {
    const current = city();
    const hint = store.get('hint', 'show');
    const adhan = adhanState();
    const options = CITIES.map((entry) => `<option value="${entry.id}"${entry.id === current.id ? ' selected' : ''}>${entry.name}</option>`).join('');
    setView(`
        ${hint === 'show' ? `<div class="pray-hint" id="hint">
            <p class="pray-hint-text">عايز التطبيق على الشاشة الرئيسية؟ من قائمة المتصفح اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»، وهيشتغل زي أي تطبيق.</p>
            <button class="btn ghost" data-act="dismiss-hint">تمام</button>
        </div>` : ''}
        <div class="city-row">
            <label for="city">المدينة</label>
            <select id="city">${options}</select>
        </div>
        <div class="pray-next">
            <span class="pray-next-label" id="next-label">باقي على</span>
            <span class="pray-next-time" id="countdown">--:--:--</span>
            <span class="pray-next-at" id="next-at"></span>
        </div>
        <h2 class="group">مواقيت النهاردة</h2>
        <div class="pray-times" id="times-list"></div>
        <p class="caption">المواقيت محسوبة على طريقة الهيئة المصرية العامة للمساحة، بتوقيت القاهرة.</p>
        <a class="memorial-mini" href="#/ahbab">
            <span class="memorial-mini-label">أحباب رحلوا</span>
            <span class="memorial-mini-name">${memorials.length ? memorialName(memorials[0]) : 'ادعُ لمن تحب'}</span>
            <span class="memorial-mini-count" id="memorial-count-line">${memorials.length ? (memorials[0].count || 0).toLocaleString('ar-EG') + ' دعوة' : ''}</span>
        </a>
        <h2 class="group">تنبيه الأذان</h2>
        <div class="adhan-card">
            <div class="adhan-row">
                <span class="adhan-title">التنبيه</span>
                <button type="button" class="chip${adhan.on ? ' is-on' : ''}" id="adhan-toggle">${adhan.on ? 'مفعّل' : 'مقفول'}</button>
            </div>
            <div class="adhan-row adhan-sounds">
                <span class="adhan-title">صوت الأذان</span>
                <div class="pray-chips">
                    ${Object.entries(ADHAN_SOUNDS).map(([id, sound]) => `<button type="button" class="chip${adhan.sound === id ? ' is-on' : ''}" data-adhan-sound="${id}">${sound.name}</button>`).join('')}
                </div>
            </div>
            <div class="adhan-row">
                <span class="adhan-title">تذكير كل ساعة</span>
                <button type="button" class="chip${salawatOn() ? ' is-on' : ''}" id="salawat-toggle">${salawatOn() ? 'مفعّل' : 'مقفول'}</button>
            </div>
            <p class="caption salawat-caption">بيقولهالك بصوت مسجّل: «${SALAWAT.text}» مرة كل ساعة، والتطبيق مفتوح.</p>
            <div class="pray-actions"><button type="button" class="btn ghost" id="adhan-test">جرّب الأذان</button></div>
            <p class="caption" id="adhan-note">${adhanNote()}</p>
        </div>
    `);
    bindAdhan();
    root().querySelectorAll('[data-pray]').forEach((button) => {
        button.addEventListener('click', () => prayFor(button.dataset.pray));
    });
    document.getElementById('city').addEventListener('change', async (event) => {
        store.set('city', event.target.value);
        renderTimes();
        if (adhanState().push) await syncPushSubscription();
    });
    document.addEventListener('click', onTimesClick);
    paintTimes();
}

function onTimesClick(event) {
    const action = event.target.closest('[data-act]')?.dataset.act;
    if (action === 'dismiss-hint') {
        store.set('hint', 'hidden');
        document.getElementById('hint')?.remove();
    }
}

function paintTimes() {
    const current = city();
    const now = new Date();
    const today = timesFor(now, current);
    const next = nextPrayer(now, current);
    const left = Math.max(0, next.at.getTime() - now.getTime());
    const hours = Math.floor(left / 3600000);
    const minutes = Math.floor((left % 3600000) / 60000);
    const seconds = Math.floor((left % 60000) / 1000);

    const label = document.getElementById('next-label');
    if (!label) return;
    label.textContent = next.tomorrow ? 'باقي على فجر بكرة' : `باقي على ${PRAYER_LABELS[next.key]}`;
    document.getElementById('countdown').textContent = `${ar2(hours)}:${ar2(minutes)}:${ar2(seconds)}`;
    document.getElementById('next-at').textContent = `${PRAYER_LABELS[next.key]} ${clockIn(next.at)} · ${current.name}`;

    const list = document.getElementById('times-list');
    const signature = `${current.id}-${dayKey(now)}-${next.key}`;
    if (list.dataset.signature !== signature) {
        list.dataset.signature = signature;
        list.innerHTML = PRAYER_KEYS.map((key) => {
            const at = today[key];
            const passed = at ? at.getTime() < now.getTime() : false;
            const isNext = key === next.key && !next.tomorrow;
            const memorial = passed && memorials.length ? memorials[0] : null;
            return `<div class="pray-time${isNext ? ' is-next' : ''}${passed ? ' is-past' : ''}">
                <span class="pray-time-name">${PRAYER_LABELS[key]}</span>
                <span class="pray-time-clock">${clockIn(at)}</span>
                ${memorial ? `<button type="button" class="pray-memorial" data-pray="${memorial.id}">دعوة لـ ${memorialName(memorial)}</button>` : ''}
            </div>`;
        }).join('');
    }
}

/* ---------- daily prayers ---------- */

function renderPrayers() {
    const today = new Date();
    const log = store.get('prayers', {});
    const done = logged(log, today);
    const week = Array.from({ length: 7 }, (_, index) => shiftDays(today, index - 6));
    const weekTotal = week.reduce((total, date) => total + logged(log, date).length, 0);
    const streak = streakOf(log, today);

    setView(`
        <div class="pray-hero"><span class="pray-big">${done.length}</span><span class="pray-outof">من 5</span></div>
        <div class="pray-segments">${PRAYERS.map((prayer) => `<span class="pray-seg${done.includes(prayer.id) ? ' is-on' : ''}"></span>`).join('')}</div>
        <p class="body">${done.length === 5 ? 'صلّيت الخمسة النهاردة. تقبّل الله.' : done.length === 0 ? 'لسه مفيش حاجة متعلّمة النهاردة. ابدأ بالفجر.' : 'كمّل اللي فاضل.'}</p>
        <div class="pray-list">
            ${PRAYERS.map((prayer) => `<button type="button" class="pray-card${done.includes(prayer.id) ? ' is-done' : ''}" data-prayer="${prayer.id}">
                <span class="pray-name">${prayer.name}</span><span class="pray-check">✓</span>
            </button>`).join('')}
        </div>
        <div class="pray-stats">
            <div class="pray-stat"><b>${weekTotal} من 35</b><span>صلاة الأسبوع</span></div>
            <div class="pray-stat"><b>${streak} ${streak === 1 ? 'يوم' : 'أيام'}</b><span>متواصلة</span></div>
        </div>
        <div class="pray-week">
            ${week.map((date) => `<div class="pray-day${dayKey(date) === dayKey(today) ? ' is-today' : ''}"><em>${WEEKDAYS_SHORT[date.getDay()]}</em><b>${logged(log, date).length}</b></div>`).join('')}
        </div>
        <p class="caption">اليوم بيتحسب في السلسلة لو علّمت فيه صلاة واحدة على الأقل.</p>
    `);

    root().querySelectorAll('[data-prayer]').forEach((button) => {
        button.addEventListener('click', () => {
            const key = dayKey(new Date());
            const current = logged(store.get('prayers', {}), new Date());
            const id = button.dataset.prayer;
            const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id];
            const all = store.get('prayers', {});
            all[key] = next;
            store.set('prayers', all);
            renderPrayers();
        });
    });
}

/* ---------- adhkar ---------- */

function renderAdhkar() {
    const todayKey = dayKey(new Date());
    const saved = store.get('adhkar', { day: '', left: {} });
    const active = store.get('adhkar.section', ADHKAR[0].id);
    const section = ADHKAR.find((entry) => entry.id === active) ?? ADHKAR[0];
    const left = saved.day === todayKey ? saved.left : {};
    const remaining = (item) => (typeof left[item.id] === 'number' ? left[item.id] : item.count);
    const finished = section.items.filter((item) => remaining(item) === 0).length;

    setView(`
        <div class="pray-chips">${ADHKAR.map((entry) => `<button type="button" class="chip${entry.id === section.id ? ' is-on' : ''}" data-section="${entry.id}">${entry.name}</button>`).join('')}</div>
        <p class="body">${section.note}</p>
        <div class="pray-progress">
            <span class="pray-progress-label">${finished} من ${section.items.length} خلصوا</span>
            <span class="pray-progress-track"><span class="pray-progress-fill" style="width:${(finished / section.items.length) * 100}%"></span></span>
        </div>
        <div class="pray-dhikr-list">
            ${section.items.map((item) => {
                const count = remaining(item);
                return `<button type="button" class="pray-dhikr${count === 0 ? ' is-done' : ''}" data-dhikr="${item.id}">
                    <span class="pray-dhikr-text">${item.text}</span>
                    <span class="pray-dhikr-count">${count === 0 ? '✓' : count}</span>
                </button>`;
            }).join('')}
        </div>
        <div class="pray-actions"><button type="button" class="btn ghost" data-act="reset">ابدأ القسم من جديد</button></div>
        <p class="caption">اضغط على الذكر عشان ينقص واحد. لما يوصل صفر يبان إنه خلص.</p>
    `);

    root().querySelectorAll('[data-section]').forEach((button) => {
        button.addEventListener('click', () => {
            store.set('adhkar.section', button.dataset.section);
            renderAdhkar();
        });
    });

    root().querySelectorAll('[data-dhikr]').forEach((button) => {
        button.addEventListener('click', () => {
            const state = store.get('adhkar', { day: '', left: {} });
            const base = state.day === todayKey ? { ...state.left } : fullProgress();
            const item = section.items.find((entry) => entry.id === button.dataset.dhikr);
            base[item.id] = Math.max(0, (typeof base[item.id] === 'number' ? base[item.id] : item.count) - 1);
            store.set('adhkar', { day: todayKey, left: base });
            renderAdhkar();
        });
    });

    root().querySelector('[data-act="reset"]').addEventListener('click', () => {
        const state = store.get('adhkar', { day: '', left: {} });
        const base = state.day === todayKey ? { ...state.left } : fullProgress();
        section.items.forEach((item) => { base[item.id] = item.count; });
        store.set('adhkar', { day: todayKey, left: base });
        renderAdhkar();
    });
}

/* ---------- adhan ---------- */

const ADHAN_SOUNDS = {
    makkah: { name: 'مكة', src: 'https://www.islamcan.com/audio/adhan/azan1.mp3' },
    egypt: { name: 'مصري', src: 'https://www.islamcan.com/audio/adhan/azan4.mp3' },
    silent: { name: 'بدون صوت', src: '' },
};
const ALERT_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

const adhanAudio = new Audio();
adhanAudio.preload = 'none';

const PUSH_URL = 'https://salahi-push.hassmal536.workers.dev';
const VAPID_PUBLIC = 'BOeU_1Vn4OOc8ykivUIsabXJWtsQnMl2Is-Wl9xQ6QNHntXePDkJ0U91r1wUC2rNuyxWu8zvB0UJWqxum4CBckA';

const urlBase64ToUint8Array = (base64) => {
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

async function syncPushSubscription() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, reason: 'no-push' };
    try {
        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
            });
        }
        const current = city();
        const response = await fetch(PUSH_URL + '/subscribe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                subscription: subscription.toJSON(),
                lat: current.lat,
                lng: current.lng,
                city: current.name,
                prayers: ALERT_KEYS,
                sound: adhanState().sound,
            }),
        });
        return { ok: response.ok, endpoint: subscription.endpoint };
    } catch (error) {
        return { ok: false, reason: String(error).slice(0, 80) };
    }
}

const SALAWAT = {
    src: 'https://audio.opendua.org/hisn/v0.0.3/OD-098.mp3',
    seconds: 9,
    text: 'اللهم صل وسلم على نبينا محمد',
};
const salawatAudio = new Audio();
salawatAudio.preload = 'none';
let salawatTimer = null;

const salawatOn = () => store.get('salawat', true) !== false;

function playSalawat() {
    salawatAudio.src = SALAWAT.src;
    const started = salawatAudio.play();
    if (started) started.catch(() => undefined);
    const bar = document.getElementById('adhan-bar');
    if (bar) {
        bar.querySelector('[data-adhan-label]').textContent = 'صلّ على النبي ﷺ';
        bar.hidden = false;
        delete bar.dataset.needsTap;
    }
    showAdhanNotification('صلّ على النبي ﷺ', SALAWAT.text);
}

// a spoken salawat once an hour, on the hour, while the app is open
function scheduleSalawat() {
    if (salawatTimer) { clearTimeout(salawatTimer); salawatTimer = null; }
    if (!salawatOn()) return;
    const now = Date.now();
    const nextHour = Math.ceil((now + 60000) / 3600000) * 3600000;
    salawatTimer = setTimeout(() => {
        playSalawat();
        scheduleSalawat();
    }, nextHour - now);
}

async function dropPushSubscription() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) return;
        await fetch(PUSH_URL + '/unsubscribe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
    } catch { /* nothing to clean up */ }
}

const adhanState = () => ({ on: false, sound: 'makkah', last: '', ...store.get('adhan', {}) });
const saveAdhan = (next) => store.set('adhan', { ...adhanState(), ...next });

function notificationApi() {
    return typeof Notification === 'undefined' ? 'none' : Notification.permission;
}

function adhanNote() {
    const state = adhanState();
    const permission = notificationApi();
    if (permission === 'none') {
        return 'التنبيهات على الآيفون بتشتغل بس بعد ما تضيف التطبيق على الشاشة الرئيسية وتفتحه من هناك. على أندرويد بتشتغل عادي.';
    }
    if (permission === 'denied') {
        return 'المتصفح رافض التنبيهات للتطبيق ده. تفتحها من إعدادات الموقع في المتصفح، وبعدها شغّل التنبيه تاني.';
    }
    if (state.on && state.push) {
        return 'التنبيه شغال حتى لو التطبيق مقفول: هيوصلك إشعار وقت كل صلاة. دوس على الإشعار يفتح التطبيق ويشغّل الأذان بصوته.';
    }
    if (state.on) {
        return 'التنبيه شغال والتطبيق مفتوح: هيوصلك صوت الأذان ورسالة وقت كل صلاة. (الإرسال والتطبيق مقفول مش متفعّل على الجهاز ده.)';
    }
    return 'شغّل التنبيه عشان يوصلك الأذان وقت كل صلاة والتطبيق مفتوح. دوس «جرّب الأذان» مرة كمان عشان ملف الصوت يتحفظ ويشتغل من غير نت.';
}

async function showAdhanNotification(title, body) {
    if (!('serviceWorker' in navigator) || notificationApi() !== 'granted') return;
    try {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
            body,
            tag: 'salahi-adhan',
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-192.png',
            vibrate: [300, 150, 300, 150, 300],
            requireInteraction: true,
            data: { url: './#/' },
        });
    } catch { /* the browser may refuse outside an installed app */ }
}

function playAdhan(label) {
    const state = adhanState();
    const sound = ADHAN_SOUNDS[state.sound] ?? ADHAN_SOUNDS.makkah;
    const bar = document.getElementById('adhan-bar');
    if (bar) {
        bar.querySelector('[data-adhan-label]').textContent = label;
        bar.hidden = false;
        delete bar.dataset.needsTap;
    }
    if (!sound.src) return;
    adhanAudio.src = sound.src;
    const started = adhanAudio.play();
    if (started) {
        started.catch(() => {
            if (!bar) return;
            bar.dataset.needsTap = '1';
            bar.querySelector('[data-adhan-label]').textContent = 'دوس عشان تسمع الأذان';
        });
    }
}

function stopAdhan() {
    adhanAudio.pause();
    adhanAudio.removeAttribute('src');
    salawatAudio.pause();
    salawatAudio.removeAttribute('src');
    const bar = document.getElementById('adhan-bar');
    if (bar) bar.hidden = true;
}

async function fireAdhan(key, at, test = false) {
    if (!test) saveAdhan({ last: `${dayKey(new Date())}:${key}` });
    playAdhan(test ? 'تجربة صوت الأذان' : `الأذان — ${PRAYER_LABELS[key]}`);
    await showAdhanNotification(
        test ? 'صلاتي — تجربة التنبيه' : `حان وقت صلاة ${PRAYER_LABELS[key]}`,
        test ? 'كده هيوصلك التنبيه وقت كل صلاة والتطبيق مفتوح.' : `${clockIn(at)} · ${city().name}`,
    );
}

async function toggleAdhan() {
    const state = adhanState();
    if (state.on) {
        saveAdhan({ on: false, push: false });
        stopAdhan();
        await dropPushSubscription();
        return;
    }
    if (typeof Notification === 'undefined') {
        saveAdhan({ on: false });
        return;
    }
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission().catch(() => 'denied');
    if (permission !== 'granted') {
        saveAdhan({ on: false, push: false });
        return;
    }
    saveAdhan({ on: true });
    const result = await syncPushSubscription();
    saveAdhan({ push: !!result.ok });
    playAdhan('تجربة صوت الأذان');
}

function bindAdhan() {
    document.getElementById('adhan-toggle')?.addEventListener('click', async () => {
        await toggleAdhan();
        renderTimes();
    });
    root().querySelectorAll('[data-adhan-sound]').forEach((button) => {
        button.addEventListener('click', () => {
            saveAdhan({ sound: button.dataset.adhanSound });
            renderTimes();
        });
    });
    document.getElementById('salawat-toggle')?.addEventListener('click', () => {
        store.set('salawat', !salawatOn());
        scheduleSalawat();
        renderTimes();
    });
    document.getElementById('adhan-test')?.addEventListener('click', async () => {
        if (notificationApi() === 'default') await Notification.requestPermission().catch(() => 'denied');
        await fireAdhan('dhuhr', new Date(), true);
    });
}

// while the app is open, catch the moment a prayer enters
setInterval(() => {
    const state = adhanState();
    if (!state.on) return;
    const now = new Date();
    const times = timesFor(now, city());
    for (const key of ALERT_KEYS) {
        const at = times[key];
        if (!at) continue;
        const passed = now.getTime() - at.getTime();
        if (passed >= 0 && passed < 120000 && state.last !== `${dayKey(now)}:${key}`) {
            fireAdhan(key, at);
            break;
        }
    }
}, 15000);

/* ---------- أحباب رحلوا ---------- */

const MEMORIALS_URL = PUSH_URL + '/memorials';
const NAME_MODE = new URLSearchParams(location.search).get('name') || '';
let memorials = store.get('memorials', []);
let memorialNote = '';

function memorialName(item) {
    const latin = item.nameLatin || '';
    if (NAME_MODE === 'latin') return latin || item.name;
    if (NAME_MODE === 'ar') return item.name;
    if (item.display === 'latin' && latin) return latin;
    return item.name;
}

async function loadMemorials() {
    try {
        const response = await fetch(MEMORIALS_URL, { cache: 'no-store' });
        if (!response.ok) return false;
        const data = await response.json();
        if (!Array.isArray(data.memorials)) return false;
        const before = JSON.stringify(memorials);
        memorials = data.memorials;
        store.set('memorials', memorials);
        return JSON.stringify(memorials) !== before;
    } catch { return false; }
}

async function prayFor(id) {
    const item = memorials.find((entry) => entry.id === id);
    if (!item) return;
    const last = store.get('memorial.prayed', {});
    const now = Date.now();
    if (last[id] && now - last[id] < 3600000) {
        memorialNote = 'دعوتك محسوبة. تقبّل الله.';
        paintMemorials();
        return;
    }
    try {
        const response = await fetch(`${MEMORIALS_URL}/${encodeURIComponent(id)}/pray`, { method: 'POST' });
        const data = await response.json().catch(() => ({}));
        if (data && typeof data.count === 'number') item.count = data.count;
        else item.count = (item.count || 0) + 1;
        store.set('memorials', memorials);
        store.set('memorial.prayed', { ...last, [id]: now });
        memorialNote = 'تقبّل الله.';
    } catch {
        memorialNote = 'مش قادر أوصل للنت دلوقتي، جرّب تاني.';
    }
    paintMemorials();
}

function paintMemorials() {
    const nameNode = document.getElementById('memorial-count-line');
    if (nameNode) {
        const first = memorials[0];
        nameNode.textContent = first ? `${(first.count || 0).toLocaleString('ar-EG')} دعوة` : '';
    }
    const note = document.getElementById('memorial-note');
    if (note) {
        note.textContent = memorialNote;
        note.hidden = !memorialNote;
    }
    document.querySelectorAll('[data-pray-count]').forEach((node) => {
        const item = memorials.find((entry) => entry.id === node.dataset.prayCount);
        if (item) node.textContent = `${(item.count || 0).toLocaleString('ar-EG')} دعوة`;
    });
}

function renderAhbab() {
    const cards = memorials.length
        ? memorials.map((item) => `<div class="memorial-card">
                <h3 class="memorial-name">${memorialName(item)}</h3>
                <p class="memorial-warm">كل دعوة منك بتوصلها.</p>
                <p class="memorial-dua">${item.dua}</p>
                <div class="memorial-actions">
                    <button type="button" class="btn memorial-pray" data-pray="${item.id}">ادعي لها</button>
                    <span class="memorial-count" data-pray-count="${item.id}">${(item.count || 0).toLocaleString('ar-EG')} دعوة</span>
                </div>
            </div>`).join('')
        : '<p class="body">لسه محدش مضاف. من تحت تقدر تضيف اسم حد عزيز عليك.</p>';

    setView(`
        <p class="body">الدعاء الصادق بيوصل. لو ما كنتش تعرفها، دعوتك ليها من قلبك بتبقى أحلى حاجة توصله.</p>
        <p class="caption" id="memorial-note" hidden></p>
        ${cards}
        <div class="pray-actions"><button type="button" class="btn ghost" id="memorial-edit">إضافة أو تعديل</button></div>
        <div class="memorial-form" id="memorial-form" hidden>
            <label class="memorial-label">كلمة السر
                <input type="password" id="memorial-key" autocomplete="off">
            </label>
            <label class="memorial-label">الاسم بالعربي
                <input type="text" id="memorial-name" value="${memorials[0] ? memorials[0].name : ''}">
            </label>
            <label class="memorial-label">الاسم بالحروف اللاتينية (اختياري)
                <input type="text" id="memorial-latin" value="${memorials[0] ? memorials[0].nameLatin || '' : ''}">
            </label>
            <label class="memorial-label">الدعاء
                <textarea id="memorial-dua" rows="3">${memorials[0] ? memorials[0].dua : ''}</textarea>
            </label>
            <div class="pray-actions"><button type="button" class="btn" id="memorial-save">حفظ</button></div>
        </div>
    `);

    root().querySelectorAll('[data-pray]').forEach((button) => {
        button.addEventListener('click', () => prayFor(button.dataset.pray));
    });
    document.getElementById('memorial-edit').addEventListener('click', () => {
        const form = document.getElementById('memorial-form');
        form.hidden = !form.hidden;
    });
    document.getElementById('memorial-save').addEventListener('click', async () => {
        const key = document.getElementById('memorial-key').value.trim();
        const name = document.getElementById('memorial-name').value.trim();
        const latin = document.getElementById('memorial-latin').value.trim();
        const dua = document.getElementById('memorial-dua').value.trim();
        if (!name) { memorialNote = 'اكتب الاسم الأول.'; paintMemorials(); return; }
        try {
            const response = await fetch(MEMORIALS_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-admin-key': key },
                body: JSON.stringify({ id: memorials[0] ? memorials[0].id : undefined, name, nameLatin: latin, dua }),
            });
            if (response.status === 403) { memorialNote = 'كلمة السر مش صح.'; paintMemorials(); return; }
            await loadMemorials();
            memorialNote = 'اتحفظ.';
            renderAhbab();
        } catch {
            memorialNote = 'مش قادر أوصل للنت دلوقتي.';
            paintMemorials();
        }
    });
    paintMemorials();
}

/* ---------- duas ---------- */

const duaAudio = new Audio();
duaAudio.preload = 'none';
let duaPlayingId = null;

function stopDuaAudio() {
    if (!duaPlayingId) return;
    duaAudio.pause();
    duaAudio.removeAttribute('src');
    paintDua(duaPlayingId, false, 0);
    duaPlayingId = null;
}

function paintDua(id, playing, ratio) {
    const card = document.querySelector(`[data-dua="${id}"]`);
    if (!card) return;
    card.classList.toggle('is-playing', playing);
    const button = card.querySelector('[data-play]');
    if (button) {
        button.setAttribute('aria-label', playing ? 'إيقاف' : 'تشغيل');
        button.innerHTML = playing
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="6" width="3.4" height="12" rx="1"/><rect x="13.6" y="6" width="3.4" height="12" rx="1"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8l10-6.4z"/></svg>';
    }
    const bar = card.querySelector('.dua-progress span');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
}

function playDua(dua) {
    if (duaPlayingId === dua.id) {
        stopDuaAudio();
        return;
    }
    stopDuaAudio();
    duaPlayingId = dua.id;
    duaAudio.src = dua.audio.src;
    duaAudio.play().then(() => paintDua(dua.id, true, 0)).catch(() => {
        duaPlayingId = null;
        paintDua(dua.id, false, 0);
        const note = document.getElementById('dua-note');
        if (note) { note.hidden = false; note.textContent = 'الصوت مش راضي يشتغل. اتأكد من النت وجرّب تاني.'; }
    });
}

duaAudio.addEventListener('timeupdate', () => {
    if (!duaPlayingId) return;
    const ratio = duaAudio.duration ? duaAudio.currentTime / duaAudio.duration : 0;
    paintDua(duaPlayingId, true, ratio);
});

duaAudio.addEventListener('ended', () => {
    if (!duaPlayingId) return;
    paintDua(duaPlayingId, false, 0);
    duaPlayingId = null;
});

function renderDuas() {
    setView(`
        <p class="body">كل دعاء مكتوب وجنبه صوته، تسمعه وتقراه في نفس الوقت.</p>
        <p class="caption" id="dua-note" hidden></p>
        <div class="pray-dua-list">
            ${DUAS.map((dua) => `<div class="pray-dua" data-dua="${dua.id}">
                <div class="dua-head">
                    <h3 class="pray-dua-title">${dua.title}</h3>
                    <button type="button" class="dua-play" data-play aria-label="تشغيل">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8l10-6.4z"/></svg>
                    </button>
                </div>
                <p class="pray-dua-text">${dua.text}</p>
                <div class="dua-progress"><span></span></div>
                <div class="dua-meta">
                    <span class="pray-dua-source">${dua.source}</span>
                    <span class="dua-reciter">${dua.audio.reciter} · ${mmss(dua.audio.seconds)}</span>
                </div>
            </div>`).join('')}
        </div>
        <p class="caption">${DUAS_CREDIT}</p>
    `);

    root().querySelectorAll('[data-dua]').forEach((card) => {
        const dua = DUAS.find((entry) => entry.id === card.dataset.dua);
        card.querySelector('[data-play]').addEventListener('click', () => playDua(dua));
    });
}

/* ---------- router ---------- */

const ROUTES = {
    '': renderTimes,
    '/prayers': renderPrayers,
    '/adhkar': renderAdhkar,
    '/duas': renderDuas,
    '/quran': renderQuran,
    '/ahbab': renderAhbab,
};

function route() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    stopAudio();
    stopDuaAudio();
    const path = location.hash.replace(/^#/, '') || '';
    const render = ROUTES[path] ?? renderTimes;
    document.querySelectorAll('.tabs a').forEach((link) => {
        const href = link.getAttribute('href').replace(/^#/, '');
        if (href === path || (path === '' && href === '')) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    render();
    if (path === '') ticker = setInterval(paintTimes, 1000);
    window.scrollTo(0, 0);
    loadMemorials().then((updated) => { if (updated) render(); });
}

headerLine();
route();
window.addEventListener('hashchange', route);

/* ---------- install + updates ---------- */

let installEvent = null;
const installBar = document.getElementById('install-bar');

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    installBar.hidden = false;
});

document.getElementById('install-btn')?.addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => undefined);
    installEvent = null;
    installBar.hidden = true;
});

document.getElementById('install-close')?.addEventListener('click', () => { installBar.hidden = true; });
document.getElementById('adhan-stop')?.addEventListener('click', stopAdhan);
document.getElementById('adhan-bar')?.addEventListener('click', (event) => {
    const bar = event.currentTarget;
    if (event.target.closest('#adhan-stop')) return;
    if (bar.dataset.needsTap !== '1') return;
    delete bar.dataset.needsTap;
    adhanAudio.play().catch(() => undefined);
    bar.querySelector('[data-adhan-label]').textContent = 'الأذان شغال';
});

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'ADHAN_PUSH') playAdhan('الأذان — حان وقت الصلاة');
    });
}

if (new URLSearchParams(location.search).get('adhan') === '1') {
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => playAdhan('الأذان — حان وقت الصلاة'), 500);
}

window.addEventListener('appinstalled', () => {
    installEvent = null;
    installBar.hidden = true;
    store.set('hint', 'hidden');
});

if ('serviceWorker' in navigator) {
    const updateBar = document.getElementById('update-bar');
    navigator.serviceWorker.register('sw.js').then((registration) => {
        registration.addEventListener('updatefound', () => {
            const next = registration.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
                if (next.state === 'installed' && navigator.serviceWorker.controller) updateBar.hidden = false;
            });
        });
        document.getElementById('update-btn')?.addEventListener('click', () => {
            registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
        });
        registration.update().catch(() => undefined);
    }).catch(() => undefined);

    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
    });
}


/* ---------- theme switch ---------- */

const THEMES = ['night', 'islamic', 'modern', 'auto'];
const THEME_COLOR = { night: '#0d1524', islamic: '#17352c', modern: '#ffe6cf' };

function resolvedTheme(name) {
    if (name !== 'auto') return name;
    const now = new Date();
    const times = timesFor(now, city());
    const maghrib = times.maghrib ? times.maghrib.getTime() : Infinity;
    const fajr = times.fajr ? times.fajr.getTime() : 0;
    const nightNow = now.getTime() >= maghrib || now.getTime() < fajr;
    return nightNow ? 'night' : 'islamic';
}

function applyTheme(name) {
    const choice = THEMES.includes(name) ? name : 'night';
    const theme = resolvedTheme(choice);
    document.documentElement.dataset.theme = theme;
    store.set('theme', choice);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[theme] ?? '#0d1524');
    document.querySelectorAll('[data-theme-set]').forEach((button) => {
        button.classList.toggle('is-on', button.dataset.themeSet === choice);
    });
}

scheduleSalawat();

applyTheme(store.get('theme', 'night'));
document.getElementById('theme-switch').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-set]');
    if (button) applyTheme(button.dataset.themeSet);
});
setInterval(() => {
    if (store.get('theme', 'night') === 'auto') applyTheme('auto');
}, 60000);

window.mmss = mmss;

import { PRAYERS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS, dayKey, shiftDays, logged, streakOf, ADHKAR, fullProgress } from './lib/content.js';
import { DUAS, DUAS_CREDIT } from './lib/duas.js';
import { PRAYER_KEYS, PRAYER_LABELS, clockIn, nextPrayer, timesFor } from './lib/prayer-times.js';
import { renderQuran, stopAudio } from './player.js';

const CITIES = [
    { id: 'cairo', name: 'القاهرة', lat: 30.0444, lng: 31.2357 },
    { id: 'giza', name: 'الجيزة', lat: 30.0131, lng: 31.2089 },
    { id: 'alexandria', name: 'الإسكندرية', lat: 31.2001, lng: 29.9187 },
    { id: 'mansoura', name: 'المنصورة', lat: 31.0409, lng: 31.3785 },
    { id: 'tanta', name: 'طنطا', lat: 30.7865, lng: 31.0004 },
    { id: 'damanhour', name: 'دمنهور', lat: 31.0341, lng: 30.4682 },
    { id: 'edku', name: 'إدكو', lat: 31.3057, lng: 30.2986 },
    { id: 'kafrelsheikh', name: 'كفر الشيخ', lat: 31.11, lng: 30.94 },
    { id: 'damietta', name: 'دمياط', lat: 31.4165, lng: 31.8133 },
    { id: 'zagazig', name: 'الزقازيق', lat: 30.5877, lng: 31.502 },
    { id: 'banha', name: 'بنها', lat: 30.466, lng: 31.1848 },
    { id: 'asyut', name: 'أسيوط', lat: 27.1809, lng: 31.1837 },
];

const store = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem('salahi.' + key);
            return raw ? JSON.parse(raw) : fallback;
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem('salahi.' + key, JSON.stringify(value)); } catch { /* private mode */ }
    },
};

const ar2 = (value) => new Intl.NumberFormat('ar-EG', { minimumIntegerDigits: 2, useGrouping: false }).format(value);
const pad2 = (value) => String(value).padStart(2, '0');
const mmss = (value) => {
    const total = Math.max(0, Math.round(value || 0));
    return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
};
const root = () => document.getElementById('view');
let ticker = null;

const city = () => CITIES.find((entry) => entry.id === store.get('city', 'cairo')) ?? CITIES[0];

function setView(html) {
    root().innerHTML = html;
}

function headerLine() {
    const today = new Date();
    document.getElementById('today-line').textContent = `${WEEKDAYS[today.getDay()]} ${today.getDate()} ${MONTHS[today.getMonth()]}`;
}

/* ---------- prayer times ---------- */

function renderTimes() {
    const current = city();
    const hint = store.get('hint', 'show');
    const adhan = adhanState();
    const options = CITIES.map((entry) => `<option value="${entry.id}"${entry.id === current.id ? ' selected' : ''}>${entry.name}</option>`).join('');
    setView(`
        ${hint === 'show' ? `<div class="pray-hint" id="hint">
            <p class="pray-hint-text">عايز التطبيق على الشاشة الرئيسية؟ من قائمة المتصفح اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»، وهيشتغل زي أي تطبيق.</p>
            <button class="btn ghost" data-act="dismiss-hint">تمام</button>
        </div>` : ''}
        <div class="city-row">
            <label for="city">المدينة</label>
            <select id="city">${options}</select>
        </div>
        <div class="pray-next">
            <span class="pray-next-label" id="next-label">باقي على</span>
            <span class="pray-next-time" id="countdown">--:--:--</span>
            <span class="pray-next-at" id="next-at"></span>
        </div>
        <h2 class="group">مواقيت النهاردة</h2>
        <div class="pray-times" id="times-list"></div>
        <p class="caption">المواقيت محسوبة على طريقة الهيئة المصرية العامة للمساحة، بتوقيت القاهرة.</p>
        <a class="memorial-mini" href="#/ahbab">
            <span class="memorial-mini-label">أحباب رحلوا</span>
            <span class="memorial-mini-name">${memorials.length ? memorialName(memorials[0]) : 'ادعُ لمن تحب'}</span>
            <span class="memorial-mini-count" id="memorial-count-line">${memorials.length ? (memorials[0].count || 0).toLocaleString('ar-EG') + ' دعوة' : ''}</span>
        </a>
        <h2 class="group">تنبيه الأذان</h2>
        <div class="adhan-card">
            <div class="adhan-row">
                <span class="adhan-title">التنبيه</span>
                <button type="button" class="chip${adhan.on ? ' is-on' : ''}" id="adhan-toggle">${adhan.on ? 'مفعّل' : 'مقفول'}</button>
            </div>
            <div class="adhan-row adhan-sounds">
                <span class="adhan-title">صوت الأذان</span>
                <div class="pray-chips">
                    ${Object.entries(ADHAN_SOUNDS).map(([id, sound]) => `<button type="button" class="chip${adhan.sound === id ? ' is-on' : ''}" data-adhan-sound="${id}">${sound.name}</button>`).join('')}
                </div>
            </div>
            <div class="adhan-row">
                <span class="adhan-title">تذكير كل ساعة</span>
                <button type="button" class="chip${salawatOn() ? ' is-on' : ''}" id="salawat-toggle">${salawatOn() ? 'مفعّل' : 'مقفول'}</button>
            </div>
            <p class="caption salawat-caption">بيقولهالك بصوت مسجّل: «${SALAWAT.text}» مرة كل ساعة، والتطبيق مفتوح.</p>
            <div class="pray-actions"><button type="button" class="btn ghost" id="adhan-test">جرّب الأذان</button></div>
            <p class="caption" id="adhan-note">${adhanNote()}</p>
        </div>
    `);
    bindAdhan();
    root().querySelectorAll('[data-pray]').forEach((button) => {
        button.addEventListener('click', () => prayFor(button.dataset.pray));
    });
    document.getElementById('city').addEventListener('change', async (event) => {
        store.set('city', event.target.value);
        renderTimes();
        if (adhanState().push) await syncPushSubscription();
    });
    document.addEventListener('click', onTimesClick);
    paintTimes();
}

function onTimesClick(event) {
    const action = event.target.closest('[data-act]')?.dataset.act;
    if (action === 'dismiss-hint') {
        store.set('hint', 'hidden');
        document.getElementById('hint')?.remove();
    }
}

function paintTimes() {
    const current = city();
    const now = new Date();
    const today = timesFor(now, current);
    const next = nextPrayer(now, current);
    const left = Math.max(0, next.at.getTime() - now.getTime());
    const hours = Math.floor(left / 3600000);
    const minutes = Math.floor((left % 3600000) / 60000);
    const seconds = Math.floor((left % 60000) / 1000);

    const label = document.getElementById('next-label');
    if (!label) return;
    label.textContent = next.tomorrow ? 'باقي على فجر بكرة' : `باقي على ${PRAYER_LABELS[next.key]}`;
    document.getElementById('countdown').textContent = `${ar2(hours)}:${ar2(minutes)}:${ar2(seconds)}`;
    document.getElementById('next-at').textContent = `${PRAYER_LABELS[next.key]} ${clockIn(next.at)} · ${current.name}`;

    const list = document.getElementById('times-list');
    const signature = `${current.id}-${dayKey(now)}-${next.key}`;
    if (list.dataset.signature !== signature) {
        list.dataset.signature = signature;
        list.innerHTML = PRAYER_KEYS.map((key) => {
            const at = today[key];
            const passed = at ? at.getTime() < now.getTime() : false;
            const isNext = key === next.key && !next.tomorrow;
            const memorial = passed && memorials.length ? memorials[0] : null;
            return `<div class="pray-time${isNext ? ' is-next' : ''}${passed ? ' is-past' : ''}">
                <span class="pray-time-name">${PRAYER_LABELS[key]}</span>
                <span class="pray-time-clock">${clockIn(at)}</span>
                ${memorial ? `<button type="button" class="pray-memorial" data-pray="${memorial.id}">دعوة لـ ${memorialName(memorial)}</button>` : ''}
            </div>`;
        }).join('');
    }
}

/* ---------- daily prayers ---------- */

function renderPrayers() {
    const today = new Date();
    const log = store.get('prayers', {});
    const done = logged(log, today);
    const week = Array.from({ length: 7 }, (_, index) => shiftDays(today, index - 6));
    const weekTotal = week.reduce((total, date) => total + logged(log, date).length, 0);
    const streak = streakOf(log, today);

    setView(`
        <div class="pray-hero"><span class="pray-big">${done.length}</span><span class="pray-outof">من 5</span></div>
        <div class="pray-segments">${PRAYERS.map((prayer) => `<span class="pray-seg${done.includes(prayer.id) ? ' is-on' : ''}"></span>`).join('')}</div>
        <p class="body">${done.length === 5 ? 'صلّيت الخمسة النهاردة. تقبّل الله.' : done.length === 0 ? 'لسه مفيش حاجة متعلّمة النهاردة. ابدأ بالفجر.' : 'كمّل اللي فاضل.'}</p>
        <div class="pray-list">
            ${PRAYERS.map((prayer) => `<button type="button" class="pray-card${done.includes(prayer.id) ? ' is-done' : ''}" data-prayer="${prayer.id}">
                <span class="pray-name">${prayer.name}</span><span class="pray-check">✓</span>
            </button>`).join('')}
        </div>
        <div class="pray-stats">
            <div class="pray-stat"><b>${weekTotal} من 35</b><span>صلاة الأسبوع</span></div>
            <div class="pray-stat"><b>${streak} ${streak === 1 ? 'يوم' : 'أيام'}</b><span>متواصلة</span></div>
        </div>
        <div class="pray-week">
            ${week.map((date) => `<div class="pray-day${dayKey(date) === dayKey(today) ? ' is-today' : ''}"><em>${WEEKDAYS_SHORT[date.getDay()]}</em><b>${logged(log, date).length}</b></div>`).join('')}
        </div>
        <p class="caption">اليوم بيتحسب في السلسلة لو علّمت فيه صلاة واحدة على الأقل.</p>
    `);

    root().querySelectorAll('[data-prayer]').forEach((button) => {
        button.addEventListener('click', () => {
            const key = dayKey(new Date());
            const current = logged(store.get('prayers', {}), new Date());
            const id = button.dataset.prayer;
            const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id];
            const all = store.get('prayers', {});
            all[key] = next;
            store.set('prayers', all);
            renderPrayers();
        });
    });
}

/* ---------- adhkar ---------- */

function renderAdhkar() {
    const todayKey = dayKey(new Date());
    const saved = store.get('adhkar', { day: '', left: {} });
    const active = store.get('adhkar.section', ADHKAR[0].id);
    const section = ADHKAR.find((entry) => entry.id === active) ?? ADHKAR[0];
    const left = saved.day === todayKey ? saved.left : {};
    const remaining = (item) => (typeof left[item.id] === 'number' ? left[item.id] : item.count);
    const finished = section.items.filter((item) => remaining(item) === 0).length;

    setView(`
        <div class="pray-chips">${ADHKAR.map((entry) => `<button type="button" class="chip${entry.id === section.id ? ' is-on' : ''}" data-section="${entry.id}">${entry.name}</button>`).join('')}</div>
        <p class="body">${section.note}</p>
        <div class="pray-progress">
            <span class="pray-progress-label">${finished} من ${section.items.length} خلصوا</span>
            <span class="pray-progress-track"><span class="pray-progress-fill" style="width:${(finished / section.items.length) * 100}%"></span></span>
        </div>
        <div class="pray-dhikr-list">
            ${section.items.map((item) => {
                const count = remaining(item);
                return `<button type="button" class="pray-dhikr${count === 0 ? ' is-done' : ''}" data-dhikr="${item.id}">
                    <span class="pray-dhikr-text">${item.text}</span>
                    <span class="pray-dhikr-count">${count === 0 ? '✓' : count}</span>
                </button>`;
            }).join('')}
        </div>
        <div class="pray-actions"><button type="button" class="btn ghost" data-act="reset">ابدأ القسم من جديد</button></div>
        <p class="caption">اضغط على الذكر عشان ينقص واحد. لما يوصل صفر يبان إنه خلص.</p>
    `);

    root().querySelectorAll('[data-section]').forEach((button) => {
        button.addEventListener('click', () => {
            store.set('adhkar.section', button.dataset.section);
            renderAdhkar();
        });
    });

    root().querySelectorAll('[data-dhikr]').forEach((button) => {
        button.addEventListener('click', () => {
            const state = store.get('adhkar', { day: '', left: {} });
            const base = state.day === todayKey ? { ...state.left } : fullProgress();
            const item = section.items.find((entry) => entry.id === button.dataset.dhikr);
            base[item.id] = Math.max(0, (typeof base[item.id] === 'number' ? base[item.id] : item.count) - 1);
            store.set('adhkar', { day: todayKey, left: base });
            renderAdhkar();
        });
    });

    root().querySelector('[data-act="reset"]').addEventListener('click', () => {
        const state = store.get('adhkar', { day: '', left: {} });
        const base = state.day === todayKey ? { ...state.left } : fullProgress();
        section.items.forEach((item) => { base[item.id] = item.count; });
        store.set('adhkar', { day: todayKey, left: base });
        renderAdhkar();
    });
}

/* ---------- adhan ---------- */

const ADHAN_SOUNDS = {
    makkah: { name: 'مكة', src: 'https://www.islamcan.com/audio/adhan/azan1.mp3' },
    egypt: { name: 'مصري', src: 'https://www.islamcan.com/audio/adhan/azan4.mp3' },
    silent: { name: 'بدون صوت', src: '' },
};
const ALERT_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

const adhanAudio = new Audio();
adhanAudio.preload = 'none';

const PUSH_URL = 'https://salahi-push.hassmal536.workers.dev';
const VAPID_PUBLIC = 'BOeU_1Vn4OOc8ykivUIsabXJWtsQnMl2Is-Wl9xQ6QNHntXePDkJ0U91r1wUC2rNuyxWu8zvB0UJWqxum4CBckA';

const urlBase64ToUint8Array = (base64) => {
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

async function syncPushSubscription() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, reason: 'no-push' };
    try {
        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
            });
        }
        const current = city();
        const response = await fetch(PUSH_URL + '/subscribe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                subscription: subscription.toJSON(),
                lat: current.lat,
                lng: current.lng,
                city: current.name,
                prayers: ALERT_KEYS,
                sound: adhanState().sound,
            }),
        });
        return { ok: response.ok, endpoint: subscription.endpoint };
    } catch (error) {
        return { ok: false, reason: String(error).slice(0, 80) };
    }
}

const SALAWAT = {
    src: 'https://audio.opendua.org/hisn/v0.0.3/OD-098.mp3',
    seconds: 9,
    text: 'اللهم صل وسلم على نبينا محمد',
};
const salawatAudio = new Audio();
salawatAudio.preload = 'none';
let salawatTimer = null;

const salawatOn = () => store.get('salawat', true) !== false;

function playSalawat() {
    salawatAudio.src = SALAWAT.src;
    const started = salawatAudio.play();
    if (started) started.catch(() => undefined);
    const bar = document.getElementById('adhan-bar');
    if (bar) {
        bar.querySelector('[data-adhan-label]').textContent = 'صلّ على النبي ﷺ';
        bar.hidden = false;
        delete bar.dataset.needsTap;
    }
    showAdhanNotification('صلّ على النبي ﷺ', SALAWAT.text);
}

// a spoken salawat once an hour, on the hour, while the app is open
function scheduleSalawat() {
    if (salawatTimer) { clearTimeout(salawatTimer); salawatTimer = null; }
    if (!salawatOn()) return;
    const now = Date.now();
    const nextHour = Math.ceil((now + 60000) / 3600000) * 3600000;
    salawatTimer = setTimeout(() => {
        playSalawat();
        scheduleSalawat();
    }, nextHour - now);
}

async function dropPushSubscription() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) return;
        await fetch(PUSH_URL + '/unsubscribe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
    } catch { /* nothing to clean up */ }
}

const adhanState = () => ({ on: false, sound: 'makkah', last: '', ...store.get('adhan', {}) });
const saveAdhan = (next) => store.set('adhan', { ...adhanState(), ...next });

function notificationApi() {
    return typeof Notification === 'undefined' ? 'none' : Notification.permission;
}

function adhanNote() {
    const state = adhanState();
    const permission = notificationApi();
    if (permission === 'none') {
        return 'التنبيهات على الآيفون بتشتغل بس بعد ما تضيف التطبيق على الشاشة الرئيسية وتفتحه من هناك. على أندرويد بتشتغل عادي.';
    }
    if (permission === 'denied') {
        return 'المتصفح رافض التنبيهات للتطبيق ده. تفتحها من إعدادات الموقع في المتصفح، وبعدها شغّل التنبيه تاني.';
    }
    if (state.on && state.push) {
        return 'التنبيه شغال حتى لو التطبيق مقفول: هيوصلك إشعار وقت كل صلاة. دوس على الإشعار يفتح التطبيق ويشغّل الأذان بصوته.';
    }
    if (state.on) {
        return 'التنبيه شغال والتطبيق مفتوح: هيوصلك صوت الأذان ورسالة وقت كل صلاة. (الإرسال والتطبيق مقفول مش متفعّل على الجهاز ده.)';
    }
    return 'شغّل التنبيه عشان يوصلك الأذان وقت كل صلاة والتطبيق مفتوح. دوس «جرّب الأذان» مرة كمان عشان ملف الصوت يتحفظ ويشتغل من غير نت.';
}

async function showAdhanNotification(title, body) {
    if (!('serviceWorker' in navigator) || notificationApi() !== 'granted') return;
    try {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
            body,
            tag: 'salahi-adhan',
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-192.png',
            vibrate: [300, 150, 300, 150, 300],
            requireInteraction: true,
            data: { url: './#/' },
        });
    } catch { /* the browser may refuse outside an installed app */ }
}

function playAdhan(label) {
    const state = adhanState();
    const sound = ADHAN_SOUNDS[state.sound] ?? ADHAN_SOUNDS.makkah;
    const bar = document.getElementById('adhan-bar');
    if (bar) {
        bar.querySelector('[data-adhan-label]').textContent = label;
        bar.hidden = false;
        delete bar.dataset.needsTap;
    }
    if (!sound.src) return;
    adhanAudio.src = sound.src;
    const started = adhanAudio.play();
    if (started) {
        started.catch(() => {
            if (!bar) return;
            bar.dataset.needsTap = '1';
            bar.querySelector('[data-adhan-label]').textContent = 'دوس عشان تسمع الأذان';
        });
    }
}

function stopAdhan() {
    adhanAudio.pause();
    adhanAudio.removeAttribute('src');
    salawatAudio.pause();
    salawatAudio.removeAttribute('src');
    const bar = document.getElementById('adhan-bar');
    if (bar) bar.hidden = true;
}

async function fireAdhan(key, at, test = false) {
    if (!test) saveAdhan({ last: `${dayKey(new Date())}:${key}` });
    playAdhan(test ? 'تجربة صوت الأذان' : `الأذان — ${PRAYER_LABELS[key]}`);
    await showAdhanNotification(
        test ? 'صلاتي — تجربة التنبيه' : `حان وقت صلاة ${PRAYER_LABELS[key]}`,
        test ? 'كده هيوصلك التنبيه وقت كل صلاة والتطبيق مفتوح.' : `${clockIn(at)} · ${city().name}`,
    );
}

async function toggleAdhan() {
    const state = adhanState();
    if (state.on) {
        saveAdhan({ on: false, push: false });
        stopAdhan();
        await dropPushSubscription();
        return;
    }
    if (typeof Notification === 'undefined') {
        saveAdhan({ on: false });
        return;
    }
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission().catch(() => 'denied');
    if (permission !== 'granted') {
        saveAdhan({ on: false, push: false });
        return;
    }
    saveAdhan({ on: true });
    const result = await syncPushSubscription();
    saveAdhan({ push: !!result.ok });
    playAdhan('تجربة صوت الأذان');
}

function bindAdhan() {
    document.getElementById('adhan-toggle')?.addEventListener('click', async () => {
        await toggleAdhan();
        renderTimes();
    });
    root().querySelectorAll('[data-adhan-sound]').forEach((button) => {
        button.addEventListener('click', () => {
            saveAdhan({ sound: button.dataset.adhanSound });
            renderTimes();
        });
    });
    document.getElementById('salawat-toggle')?.addEventListener('click', () => {
        store.set('salawat', !salawatOn());
        scheduleSalawat();
        renderTimes();
    });
    document.getElementById('adhan-test')?.addEventListener('click', async () => {
        if (notificationApi() === 'default') await Notification.requestPermission().catch(() => 'denied');
        await fireAdhan('dhuhr', new Date(), true);
    });
}

// while the app is open, catch the moment a prayer enters
setInterval(() => {
    const state = adhanState();
    if (!state.on) return;
    const now = new Date();
    const times = timesFor(now, city());
    for (const key of ALERT_KEYS) {
        const at = times[key];
        if (!at) continue;
        const passed = now.getTime() - at.getTime();
        if (passed >= 0 && passed < 120000 && state.last !== `${dayKey(now)}:${key}`) {
            fireAdhan(key, at);
            break;
        }
    }
}, 15000);

/* ---------- أحباب رحلوا ---------- */

const MEMORIALS_URL = PUSH_URL + '/memorials';
const NAME_MODE = new URLSearchParams(location.search).get('name') || '';
let memorials = store.get('memorials', []);
let memorialNote = '';

function memorialName(item) {
    const latin = item.nameLatin || '';
    if (NAME_MODE === 'latin') return latin || item.name;
    if (NAME_MODE === 'ar') return item.name;
    if (item.display === 'latin' && latin) return latin;
    return item.name;
}

async function loadMemorials() {
    try {
        const response = await fetch(MEMORIALS_URL, { cache: 'no-store' });
        if (!response.ok) return false;
        const data = await response.json();
        if (!Array.isArray(data.memorials)) return false;
        const before = JSON.stringify(memorials);
        memorials = data.memorials;
        store.set('memorials', memorials);
        return JSON.stringify(memorials) !== before;
    } catch { return false; }
}

async function prayFor(id) {
    const item = memorials.find((entry) => entry.id === id);
    if (!item) return;
    const last = store.get('memorial.prayed', {});
    const now = Date.now();
    if (last[id] && now - last[id] < 3600000) {
        memorialNote = 'دعوتك محسوبة. تقبّل الله.';
        paintMemorials();
        return;
    }
    try {
        const response = await fetch(`${MEMORIALS_URL}/${encodeURIComponent(id)}/pray`, { method: 'POST' });
        const data = await response.json().catch(() => ({}));
        if (data && typeof data.count === 'number') item.count = data.count;
        else item.count = (item.count || 0) + 1;
        store.set('memorials', memorials);
        store.set('memorial.prayed', { ...last, [id]: now });
        memorialNote = 'تقبّل الله.';
    } catch {
        memorialNote = 'مش قادر أوصل للنت دلوقتي، جرّب تاني.';
    }
    paintMemorials();
}

function paintMemorials() {
    const nameNode = document.getElementById('memorial-count-line');
    if (nameNode) {
        const first = memorials[0];
        nameNode.textContent = first ? `${(first.count || 0).toLocaleString('ar-EG')} دعوة` : '';
    }
    const note = document.getElementById('memorial-note');
    if (note) {
        note.textContent = memorialNote;
        note.hidden = !memorialNote;
    }
    document.querySelectorAll('[data-pray-count]').forEach((node) => {
        const item = memorials.find((entry) => entry.id === node.dataset.prayCount);
        if (item) node.textContent = `${(item.count || 0).toLocaleString('ar-EG')} دعوة`;
    });
}

function renderAhbab() {
    const cards = memorials.length
        ? memorials.map((item) => `<div class="memorial-card">
                <h3 class="memorial-name">${memorialName(item)}</h3>
                <p class="memorial-warm">كل دعوة منك بتوصلها.</p>
                <p class="memorial-dua">${item.dua}</p>
                <div class="memorial-actions">
                    <button type="button" class="btn memorial-pray" data-pray="${item.id}">ادعي لها</button>
                    <span class="memorial-count" data-pray-count="${item.id}">${(item.count || 0).toLocaleString('ar-EG')} دعوة</span>
                </div>
            </div>`).join('')
        : '<p class="body">لسه محدش مضاف. من تحت تقدر تضيف اسم حد عزيز عليك.</p>';

    setView(`
        <p class="body">الدعاء الصادق بيوصل. لو ما كنتش تعرفها، دعوتك ليها من قلبك بتبقى أحلى حاجة توصله.</p>
        <p class="caption" id="memorial-note" hidden></p>
        ${cards}
        <div class="pray-actions"><button type="button" class="btn ghost" id="memorial-edit">إضافة أو تعديل</button></div>
        <div class="memorial-form" id="memorial-form" hidden>
            <label class="memorial-label">كلمة السر
                <input type="password" id="memorial-key" autocomplete="off">
            </label>
            <label class="memorial-label">الاسم بالعربي
                <input type="text" id="memorial-name" value="${memorials[0] ? memorials[0].name : ''}">
            </label>
            <label class="memorial-label">الاسم بالحروف اللاتينية (اختياري)
                <input type="text" id="memorial-latin" value="${memorials[0] ? memorials[0].nameLatin || '' : ''}">
            </label>
            <label class="memorial-label">الدعاء
                <textarea id="memorial-dua" rows="3">${memorials[0] ? memorials[0].dua : ''}</textarea>
            </label>
            <div class="pray-actions"><button type="button" class="btn" id="memorial-save">حفظ</button></div>
        </div>
    `);

    root().querySelectorAll('[data-pray]').forEach((button) => {
        button.addEventListener('click', () => prayFor(button.dataset.pray));
    });
    document.getElementById('memorial-edit').addEventListener('click', () => {
        const form = document.getElementById('memorial-form');
        form.hidden = !form.hidden;
    });
    document.getElementById('memorial-save').addEventListener('click', async () => {
        const key = document.getElementById('memorial-key').value.trim();
        const name = document.getElementById('memorial-name').value.trim();
        const latin = document.getElementById('memorial-latin').value.trim();
        const dua = document.getElementById('memorial-dua').value.trim();
        if (!name) { memorialNote = 'اكتب الاسم الأول.'; paintMemorials(); return; }
        try {
            const response = await fetch(MEMORIALS_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-admin-key': key },
                body: JSON.stringify({ id: memorials[0] ? memorials[0].id : undefined, name, nameLatin: latin, dua }),
            });
            if (response.status === 403) { memorialNote = 'كلمة السر مش صح.'; paintMemorials(); return; }
            await loadMemorials();
            memorialNote = 'اتحفظ.';
            renderAhbab();
        } catch {
            memorialNote = 'مش قادر أوصل للنت دلوقتي.';
            paintMemorials();
        }
    });
    paintMemorials();
}

/* ---------- duas ---------- */

const duaAudio = new Audio();
duaAudio.preload = 'none';
let duaPlayingId = null;

function stopDuaAudio() {
    if (!duaPlayingId) return;
    duaAudio.pause();
    duaAudio.removeAttribute('src');
    paintDua(duaPlayingId, false, 0);
    duaPlayingId = null;
}

function paintDua(id, playing, ratio) {
    const card = document.querySelector(`[data-dua="${id}"]`);
    if (!card) return;
    card.classList.toggle('is-playing', playing);
    const button = card.querySelector('[data-play]');
    if (button) {
        button.setAttribute('aria-label', playing ? 'إيقاف' : 'تشغيل');
        button.innerHTML = playing
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="6" width="3.4" height="12" rx="1"/><rect x="13.6" y="6" width="3.4" height="12" rx="1"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8l10-6.4z"/></svg>';
    }
    const bar = card.querySelector('.dua-progress span');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
}

function playDua(dua) {
    if (duaPlayingId === dua.id) {
        stopDuaAudio();
        return;
    }
    stopDuaAudio();
    duaPlayingId = dua.id;
    duaAudio.src = dua.audio.src;
    duaAudio.play().then(() => paintDua(dua.id, true, 0)).catch(() => {
        duaPlayingId = null;
        paintDua(dua.id, false, 0);
        const note = document.getElementById('dua-note');
        if (note) { note.hidden = false; note.textContent = 'الصوت مش راضي يشتغل. اتأكد من النت وجرّب تاني.'; }
    });
}

duaAudio.addEventListener('timeupdate', () => {
    if (!duaPlayingId) return;
    const ratio = duaAudio.duration ? duaAudio.currentTime / duaAudio.duration : 0;
    paintDua(duaPlayingId, true, ratio);
});

duaAudio.addEventListener('ended', () => {
    if (!duaPlayingId) return;
    paintDua(duaPlayingId, false, 0);
    duaPlayingId = null;
});

function renderDuas() {
    setView(`
        <p class="body">كل دعاء مكتوب وجنبه صوته، تسمعه وتقراه في نفس الوقت.</p>
        <p class="caption" id="dua-note" hidden></p>
        <div class="pray-dua-list">
            ${DUAS.map((dua) => `<div class="pray-dua" data-dua="${dua.id}">
                <div class="dua-head">
                    <h3 class="pray-dua-title">${dua.title}</h3>
                    <button type="button" class="dua-play" data-play aria-label="تشغيل">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8l10-6.4z"/></svg>
                    </button>
                </div>
                <p class="pray-dua-text">${dua.text}</p>
                <div class="dua-progress"><span></span></div>
                <div class="dua-meta">
                    <span class="pray-dua-source">${dua.source}</span>
                    <span class="dua-reciter">${dua.audio.reciter} · ${mmss(dua.audio.seconds)}</span>
                </div>
            </div>`).join('')}
        </div>
        <p class="caption">${DUAS_CREDIT}</p>
    `);

    root().querySelectorAll('[data-dua]').forEach((card) => {
        const dua = DUAS.find((entry) => entry.id === card.dataset.dua);
        card.querySelector('[data-play]').addEventListener('click', () => playDua(dua));
    });
}

/* ---------- router ---------- */

const ROUTES = {
    '': renderTimes,
    '/prayers': renderPrayers,
    '/adhkar': renderAdhkar,
    '/duas': renderDuas,
    '/quran': renderQuran,
    '/ahbab': renderAhbab,
};

function route() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    stopAudio();
    stopDuaAudio();
    const path = location.hash.replace(/^#/, '') || '';
    const render = ROUTES[path] ?? renderTimes;
    document.querySelectorAll('.tabs a').forEach((link) => {
        const href = link.getAttribute('href').replace(/^#/, '');
        if (href === path || (path === '' && href === '')) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    render();
    if (path === '') ticker = setInterval(paintTimes, 1000);
    window.scrollTo(0, 0);
    loadMemorials().then((updated) => { if (updated) render(); });
}

headerLine();
route();
window.addEventListener('hashchange', route);

/* ---------- install + updates ---------- */

let installEvent = null;
const installBar = document.getElementById('install-bar');

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    installBar.hidden = false;
});

document.getElementById('install-btn')?.addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => undefined);
    installEvent = null;
    installBar.hidden = true;
});

document.getElementById('install-close')?.addEventListener('click', () => { installBar.hidden = true; });
document.getElementById('adhan-stop')?.addEventListener('click', stopAdhan);
document.getElementById('adhan-bar')?.addEventListener('click', (event) => {
    const bar = event.currentTarget;
    if (event.target.closest('#adhan-stop')) return;
    if (bar.dataset.needsTap !== '1') return;
    delete bar.dataset.needsTap;
    adhanAudio.play().catch(() => undefined);
    bar.querySelector('[data-adhan-label]').textContent = 'الأذان شغال';
});

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'ADHAN_PUSH') playAdhan('الأذان — حان وقت الصلاة');
    });
}

if (new URLSearchParams(location.search).get('adhan') === '1') {
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => playAdhan('الأذان — حان وقت الصلاة'), 500);
}

window.addEventListener('appinstalled', () => {
    installEvent = null;
    installBar.hidden = true;
    store.set('hint', 'hidden');
});

if ('serviceWorker' in navigator) {
    const updateBar = document.getElementById('update-bar');
    navigator.serviceWorker.register('sw.js').then((registration) => {
        registration.addEventListener('updatefound', () => {
            const next = registration.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
                if (next.state === 'installed' && navigator.serviceWorker.controller) updateBar.hidden = false;
            });
        });
        document.getElementById('update-btn')?.addEventListener('click', () => {
            registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
        });
        registration.update().catch(() => undefined);
    }).catch(() => undefined);

    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
    });
}


/* ---------- theme switch ---------- */

const THEMES = ['night', 'islamic', 'modern', 'auto'];
const THEME_COLOR = { night: '#0d1524', islamic: '#17352c', modern: '#ffe6cf' };

function resolvedTheme(name) {
    if (name !== 'auto') return name;
    const now = new Date();
    const times = timesFor(now, city());
    const maghrib = times.maghrib ? times.maghrib.getTime() : Infinity;
    const fajr = times.fajr ? times.fajr.getTime() : 0;
    const nightNow = now.getTime() >= maghrib || now.getTime() < fajr;
    return nightNow ? 'night' : 'islamic';
}

function applyTheme(name) {
    const choice = THEMES.includes(name) ? name : 'night';
    const theme = resolvedTheme(choice);
    document.documentElement.dataset.theme = theme;
    store.set('theme', choice);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[theme] ?? '#0d1524');
    document.querySelectorAll('[data-theme-set]').forEach((button) => {
        button.classList.toggle('is-on', button.dataset.themeSet === choice);
    });
}

scheduleSalawat();

applyTheme(store.get('theme', 'night'));
document.getElementById('theme-switch').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-set]');
    if (button) applyTheme(button.dataset.themeSet);
});
setInterval(() => {
    if (store.get('theme', 'night') === 'auto') applyTheme('auto');
}, 60000);

window.mmss = mmss;

