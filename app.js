import { PRAYERS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS, dayKey, shiftDays, logged, streakOf, ADHKAR, fullProgress, DUAS } from './lib/content.js';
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
    `);
    document.getElementById('city').addEventListener('change', (event) => {
        store.set('city', event.target.value);
        renderTimes();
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
            return `<div class="pray-time${isNext ? ' is-next' : ''}${passed ? ' is-past' : ''}">
                <span class="pray-time-name">${PRAYER_LABELS[key]}</span>
                <span class="pray-time-clock">${clockIn(at)}</span>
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

/* ---------- duas ---------- */

function renderDuas() {
    setView(`
        <p class="body">أدعية مكتوبة كاملة، من غير صوت ولا فيديو. كل دعاء وجنبه مصدره.</p>
        <div class="pray-dua-list">
            ${DUAS.map((dua) => `<div class="pray-dua">
                <h3 class="pray-dua-title">${dua.title}</h3>
                <p class="pray-dua-text">${dua.text}</p>
                <span class="pray-dua-source">${dua.source}</span>
            </div>`).join('')}
        </div>
    `);
}

/* ---------- router ---------- */

const ROUTES = {
    '': renderTimes,
    '/prayers': renderPrayers,
    '/adhkar': renderAdhkar,
    '/duas': renderDuas,
    '/quran': renderQuran,
};

function route() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    stopAudio();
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

applyTheme(store.get('theme', 'night'));
document.getElementById('theme-switch').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-set]');
    if (button) applyTheme(button.dataset.themeSet);
});
setInterval(() => {
    if (store.get('theme', 'night') === 'auto') applyTheme('auto');
}, 60000);

window.mmss = mmss;
