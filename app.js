import { PRAYERS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS, dayKey, shiftDays, logged, streakOf, ADHKAR, fullProgress } from './lib/content.js';
import { DUAS, DUAS_CREDIT } from './lib/duas.js';
import { PRAYER_KEYS, PRAYER_LABELS, METHOD, clockIn, nextPrayer, timesFor } from './lib/prayer-times.js';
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

// shown at the bottom of the settings card so people can tell which build they are on
const APP_VERSION = '1.9.10';

/* ---------- عدّاد رمضان ---------- */
// تواريخ تقديرية بتقويم أم القرى (رمضان ١٤٤٨). الحساب فلكي، والبداية الفعلية بتتأكد برؤية الهلال
// فبتفرق يوم قبل أو بعد. مفيش أي طلب نت هنا: العدّاد كله بيتحسب من ساعة الجهاز.
// حدّث التواريخ دي مع كل سنة جديدة.
const RAMADAN = {
    label: 'رمضان ١٤٤٨ هـ',
    startText: 'الاثنين ٨ فبراير ٢٠٢٧',
    eidText: 'الثلاثاء ٩ مارس ٢٠٢٧',
    start: new Date('2027-02-08T00:00:00+02:00'),
    eid: new Date('2027-03-09T00:00:00+02:00'),
};

// inside the Android wrapper (SalahiApp) the app is already installed, so install prompts are noise
const WRAPPED_APP = /SalahiApp/i.test(navigator.userAgent);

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

// المدينة الافتراضية: الإسكندرية (فارس بيقيم هناك) — واختياره هو اللي بيفضل.
const DEFAULT_CITY = 'alexandria';
const city = () => CITIES.find((entry) => entry.id === store.get('city', DEFAULT_CITY))
    ?? CITIES.find((entry) => entry.id === DEFAULT_CITY)
    ?? CITIES[0];
const arNum = (value, digits = 0) => new Intl.NumberFormat('ar-EG', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
const degText = (value, suffix) => `${arNum(Math.abs(value), 2)} ${suffix}`;
const cityMetaLine = (place) => `إحداثيات ${place.name}: ${degText(place.lat, 'شمال')} · ${degText(place.lng, 'شرق')}`;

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
    const hint = WRAPPED_APP ? 'hidden' : store.get('hint', 'show');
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
        <div class="city-meta">
            <span class="city-method">طريقة الحساب: ${METHOD.name}</span>
            <span class="city-coords" id="city-coords">${cityMetaLine(current)}</span>
        </div>
        <div class="next-card">
            <div class="next-card-top">
                <span class="next-eyebrow">الصلاة الجاية</span>
                <span class="next-at" id="next-at"></span>
            </div>
            <div class="next-card-main">
                <div class="next-name-wrap">
                    <span class="next-name" id="next-label">باقي على</span>
                </div>
                <div class="ring">
                    <svg viewBox="0 0 120 120" aria-hidden="true">
                        <circle class="ring-track" cx="60" cy="60" r="52"></circle>
                        <circle class="ring-fill" id="ring-fill" cx="60" cy="60" r="52"></circle>
                    </svg>
                    <span class="ring-time" id="countdown">--:--:--</span>
                </div>
            </div>
            <div class="hero-prayers" id="hero-prayers"></div>
        </div>
        <section class="ramadan-card" id="ramadan-card" aria-label="عدّاد رمضان">
            <div class="rm-head">
                <span class="rm-moon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none">
                        <path d="M15.6 2.9a9.1 9.1 0 1 0 5.4 13.2A10.4 10.4 0 0 1 15.6 2.9z" fill="currentColor"/>
                        <path d="M19.9 3.1l.55 1.35 1.35.55-1.35.55-.55 1.35-.55-1.35-1.35-.55 1.35-.55z" fill="currentColor"/>
                    </svg>
                </span>
                <div class="rm-titles">
                    <span class="rm-title" id="rm-title">باقي على رمضان</span>
                    <span class="rm-sub" id="rm-sub">${RAMADAN.label}</span>
                </div>
            </div>
            <div class="rm-count">
                <div class="rm-unit"><span class="rm-num" id="rm-days">--</span><span class="rm-lbl">يوم</span></div>
                <div class="rm-unit"><span class="rm-num" id="rm-hours">--</span><span class="rm-lbl">ساعة</span></div>
                <div class="rm-unit"><span class="rm-num" id="rm-mins">--</span><span class="rm-lbl">دقيقة</span></div>
            </div>
            <div class="rm-foot">
                <span class="rm-line" id="rm-line">يبدأ ${RAMADAN.startText}</span>
                <span class="rm-line rm-line-2" id="rm-line2">والعيد ${RAMADAN.eidText}</span>
                <span class="rm-src">التواريخ تقديرية (تقويم أم القرى) وبتتأكد برؤية الهلال</span>
            </div>
        </section>
        <h2 class="group">مواقيت النهاردة</h2>
        <div class="pray-times" id="times-list"></div>
        <p class="caption" id="times-caption">المواقيت محسوبة على طريقة ${METHOD.name}: الفجر عند ${arNum(METHOD.fajrAngle, 1)} درجة، العشاء عند ${arNum(METHOD.ishaAngle, 1)} درجة، والعصر على مذهب ${METHOD.asr}، لإحداثيات ${current.name}، وبتوقيت القاهرة.</p>
        <h2 class="group">أقسام التطبيق</h2>
        <div class="section-grid">
            <a class="section-card" href="#/adhkar"><span class="sc-ico">۞</span><span class="sc-name">الأذكار</span><span class="sc-sub">أذكار الصباح والمساء</span></a>
            <a class="section-card" href="#/duas"><span class="sc-ico">﷽</span><span class="sc-name">الأدعية</span><span class="sc-sub">أدعية مأثورة</span></a>
            <a class="section-card" href="#/sahaba"><span class="sc-ico">✦</span><span class="sc-name">قصص الصحابة</span><span class="sc-sub">العشرة المبشرون</span></a>
            <a class="section-card" href="#/ahbab"><span class="sc-ico">♡</span><span class="sc-name">أحباب رحلوا</span><span class="sc-sub">دعاء لمن رحل</span></a>
        </div>
        <div class="salawat-card">
            <div class="salawat-text">
                <span class="salawat-title">صلّ على النبي ﷺ</span>
                <span class="salawat-sub">عدّادك اليوم</span>
                <span class="salawat-saved" id="salawat-saved" aria-live="polite"></span>
            </div>
            <button type="button" class="salawat-btn" id="salawat-count" aria-label="عدّد الصلاة على النبي"><span id="salawat-num">0</span></button>
        </div>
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
                <span class="adhan-title">تذكير كل نص ساعة</span>
                <button type="button" class="chip${salawatOn() ? ' is-on' : ''}" id="salawat-toggle">${salawatOn() ? 'مفعّل' : 'مقفول'}</button>
            </div>
            <p class="caption salawat-caption">بيقولهالك بصوت مسجّل: «${SALAWAT.text}» مرة كل نص ساعة، والتطبيق مفتوح.</p>
            <div class="pray-actions"><button type="button" class="btn ghost" id="adhan-test">جرّب الأذان</button></div>
            <p class="caption" id="adhan-note">${adhanNote()}</p>
        </div>
        <h2 class="group">نسخة احتياطية</h2>
        <div class="adhan-card">
            <p class="caption">إعداداتك وأسماء أحبابك محفوظة على الموبايل نفسه. لو غيّرت اللينك أو المتصفح أو مسحت بيانات الموقع، صدّر نسخة هنا واحتفظ بالملف، وبعدها استوردها في التطبيق الجديد.</p>
            <div class="backup-actions">
                <button type="button" class="btn" id="backup-export">تصدير نسخة</button>
                <button type="button" class="btn ghost" id="backup-import">استيراد نسخة</button>
                <input type="file" id="backup-file" accept="application/json,.json" hidden>
            </div>
            <p class="caption" id="backup-note" hidden></p>
        </div>
        <p class="caption app-version" id="app-version">الإصدار ${APP_VERSION}</p>
    `);
    bindAdhan();
    bindExtras();
    root().querySelectorAll('[data-pray]').forEach((button) => {
        button.addEventListener('click', () => prayFor(button.dataset.pray));
    });
    document.getElementById('city').addEventListener('change', async (event) => {
        store.set('city', event.target.value);
        renderTimes();
        if (adhanState().push) await syncPushSubscription();
    });
    bindBackup();
    paintTimes();
}

function onTimesClick(event) {
    const action = event.target.closest('[data-act]')?.dataset.act;
    if (action === 'dismiss-hint') {
        store.set('hint', 'hidden');
        document.getElementById('hint')?.remove();
    }
}

function paintRamadan() {
    const card = document.getElementById('ramadan-card');
    if (!card) return;
    const now = new Date();
    if (now >= RAMADAN.eid) { card.hidden = true; return; }
    const during = now >= RAMADAN.start;
    const target = during ? RAMADAN.eid : RAMADAN.start;
    const left = Math.max(0, target.getTime() - now.getTime());
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el && el.textContent !== value) el.textContent = value;
    };
    card.hidden = false;
    setText('rm-days', arNum(Math.floor(left / 86400000)));
    setText('rm-hours', ar2(Math.floor((left % 86400000) / 3600000)));
    setText('rm-mins', ar2(Math.floor((left % 3600000) / 60000)));
    const line2 = document.getElementById('rm-line2');
    if (during) {
        const day = Math.floor((now.getTime() - RAMADAN.start.getTime()) / 86400000) + 1;
        setText('rm-title', 'باقي على عيد الفطر');
        setText('rm-sub', `اليوم ${arNum(day)} من رمضان`);
        setText('rm-line', `العيد ${RAMADAN.eidText}`);
        if (line2) line2.hidden = true;
    } else {
        setText('rm-title', 'باقي على رمضان');
        setText('rm-sub', RAMADAN.label);
        setText('rm-line', `يبدأ ${RAMADAN.startText}`);
        if (line2) line2.hidden = false;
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
    paintRamadan();
    label.textContent = next.tomorrow ? 'باقي على فجر بكرة' : `باقي على ${PRAYER_LABELS[next.key]}`;
    // العدّاد كمان بأرقام لاتينية عشان مايتقريش ٠٠:٠٠ بالغلط
    document.getElementById('countdown').textContent = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
    document.getElementById('next-at').textContent = `${PRAYER_LABELS[next.key]} ${clockIn(next.at)} · ${current.name}`;

    const ring = document.getElementById('ring-fill');
    if (ring) {
        const idx = PRAYER_KEYS.indexOf(next.key);
        let prevAt = null;
        if (next.tomorrow) prevAt = today.isha || null;
        else if (idx > 0) prevAt = today[PRAYER_KEYS[idx - 1]] || null;
        else prevAt = today.fajr ? new Date(today.fajr.getTime() - 6 * 3600000) : null;
        const span = prevAt ? Math.max(60000, next.at.getTime() - prevAt.getTime()) : 3 * 3600000;
        const done = Math.min(1, Math.max(0, 1 - left / span));
        const C = 2 * Math.PI * 52;
        ring.setAttribute('stroke-dasharray', String(C));
        ring.setAttribute('stroke-dashoffset', String(C * (1 - done)));
    }

    const hero = document.getElementById('hero-prayers');
    if (hero) {
        const signature2 = current.id + '-' + dayKey(now) + '-' + next.key;
        if (hero.dataset.signature !== signature2 && typeof PRAYER_ICONS !== 'undefined') {
            hero.dataset.signature = signature2;
            hero.innerHTML = PRAYER_KEYS.filter(function (k) { return k !== 'sunrise'; }).map(function (key) {
                const at = today[key];
                const isNext = key === next.key && !next.tomorrow;
                const passed = at ? at.getTime() < now.getTime() : false;
                return '<div class="hp' + (isNext ? ' is-next' : '') + (passed ? ' is-past' : '') + '">'
                    + '<span class="hp-ico">' + ((typeof PRAYER_ICONS !== 'undefined' && PRAYER_ICONS[key]) || '') + '</span>'
                    + '<span class="hp-name">' + PRAYER_LABELS[key] + '</span>'
                    + '<span class="hp-clock">' + clockIn(at) + '</span></div>';
            }).join('');
        }
    }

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
    adhan: { name: 'الأذان', src: 'audio/adhan.mp3' },
    silent: { name: 'بدون صوت', src: '' },
};
const ALERT_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

const adhanAudio = new Audio();
adhanAudio.preload = 'none';

// Phones (and the Android wrapper) block audio that a timer starts unless the
// page has played something after a real touch. The first touch primes both
// elements with a silent clip, so the adhan and the salawat can sound later.
const SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA';
let audioPrimed = false;
function primeAudio() {
    if (audioPrimed) return;
    audioPrimed = true;
    for (const element of [adhanAudio, salawatAudio]) {
        try {
            element.src = SILENT_WAV;
            const started = element.play();
            if (started) {
                started.then(() => { element.pause(); element.removeAttribute('src'); })
                    .catch(() => { element.removeAttribute('src'); });
            } else {
                element.removeAttribute('src');
            }
        } catch { /* nothing else to do */ }
    }
}
['pointerdown', 'touchstart', 'click'].forEach((event) => {
    document.addEventListener(event, primeAudio, { capture: true, passive: true });
});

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
    src: 'audio/salawat.mp3',
    seconds: 9,
    text: 'اللهم صل وسلم على نبينا محمد',
};
const salawatAudio = new Audio();
salawatAudio.preload = 'none';
let salawatTimer = null;

const salawatOn = () => store.get('salawat', true) !== false;

function playSalawat() {
    store.set('salawat.last', Date.now());
    salawatAudio.src = SALAWAT.src;
    const bar = document.getElementById('adhan-bar');
    if (bar) {
        bar.querySelector('[data-adhan-label]').textContent = 'صلّ على النبي ﷺ';
        bar.hidden = false;
        delete bar.dataset.needsTap;
    }
    const started = salawatAudio.play();
    if (started) {
        started.catch(() => {
            if (!bar) return;
            bar.dataset.needsTap = '1';
            bar.dataset.needsTapSound = 'salawat';
            bar.querySelector('[data-adhan-label]').textContent = 'دوس عشان تسمع الصلاة على النبي';
        });
    }
    showAdhanNotification('صلّ على النبي ﷺ', SALAWAT.text);
}

// a spoken salawat every half hour, on the hour and on the half hour, while the app is open
function scheduleSalawat() {
    if (salawatTimer) { clearTimeout(salawatTimer); salawatTimer = null; }
    if (!salawatOn()) return;
    const now = Date.now();
    const HALF_HOUR = 30 * 60 * 1000;
    const nextSlot = Math.ceil((now + 60000) / HALF_HOUR) * HALF_HOUR;
    salawatTimer = setTimeout(() => {
        playSalawat();
        scheduleSalawat();
    }, nextSlot - now);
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

const adhanState = () => ({ on: false, sound: 'adhan', last: '', ...store.get('adhan', {}) });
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
        return 'التنبيه شغال والتطبيق مفتوح: هيوصلك صوت الأذان ورسالة وقت كل صلاة. الصوت مش بيشتغل والتطبيق مقفول — لو عايز إشعار والتطبيق مقفول لازم تسمح بالإشعارات من المتصفح.';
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
    const sound = ADHAN_SOUNDS[state.sound] ?? ADHAN_SOUNDS.adhan;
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
            bar.dataset.needsTapSound = 'adhan';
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
    // The Android wrapper (and some browsers) has no Notification API at all.
    // The in-app adhan still works there, so only ask for permission when the
    // API exists; never refuse to turn the alert on because of it.
    if (typeof Notification !== 'undefined') {
        let permission = Notification.permission;
        if (permission === 'default') permission = await Notification.requestPermission().catch(() => 'denied');
        if (permission !== 'granted') saveAdhan({ push: false });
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
function checkPrayerAlarm() {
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
}

setInterval(checkPrayerAlarm, 15000);
// phones pause timers in the background: check the moment the app comes back
// so a prayer that came in while the screen was off is not missed.
document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    checkPrayerAlarm();
    // phones freeze timers in the background: if a half-hour slot went by while
    // the screen was off, say the salawat once as soon as we are back.
    const last = Number(store.get('salawat.last', 0)) || 0;
    if (salawatOn() && last && Date.now() - last >= 30 * 60 * 1000) playSalawat();
    scheduleSalawat();
});

/* ---------- أحباب رحلوا ---------- */

const MEMORIALS_URL = PUSH_URL + '/memorials';
let memorials = store.get('memorials', []);
let memorialNote = '';

function memorialName(item) {
    // الاسم بالعربي دايمًا هو اللي بيظهر؛ الاسم اللاتيني متخزن للتعديل بس.
    return item.name;
}

let memorialsStale = false;

async function loadMemorials() {
    try {
        const response = await fetch(MEMORIALS_URL, { cache: 'no-store' });
        if (!response.ok) { memorialsStale = memorials.length > 0; return false; }
        const data = await response.json();
        if (!Array.isArray(data.memorials)) { memorialsStale = memorials.length > 0; return false; }
        // A blocked or half-broken response can come back as an empty list. Keep
        // the names we already have on the device instead of wiping them.
        if (!data.memorials.length && memorials.length) {
            memorialsStale = true;
            return false;
        }
        memorialsStale = false;
        const before = JSON.stringify(memorials);
        memorials = data.memorials;
        store.set('memorials', memorials);
        return JSON.stringify(memorials) !== before;
    } catch {
        memorialsStale = memorials.length > 0;
        return false;
    }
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
        // offline: still count the prayer on the device so the tap is not lost
        item.count = (item.count || 0) + 1;
        store.set('memorials', memorials);
        store.set('memorial.prayed', { ...last, [id]: now });
        memorialNote = 'مفيش نت دلوقتي — الدعوة اتحسبت عندك وهتظهر على السيرفر أول ما النت يرجع.';
    }
    paintMemorials();
}

function paintMemorials() {
    if (memorialsStale && !memorialNote) memorialNote = 'مش قادر أوصل للسيرفر دلوقتي — دي آخر نسخة محفوظة على الموبايل.';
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

const MAYIT_DUAS = [
    { t: 'اللَّهُمَّ اغْفِرْ لَهَا وَارْحَمْهَا، وَعَافِهَا وَاعْفُ عَنْهَا، وَأَكْرِمْ نُزُلَهَا، وَوَسِّعْ مُدْخَلَهَا، وَاغْسِلْهَا بِالْمَاءِ وَالثَّلْجِ وَالْبَرَدِ، وَنَقِّهَا مِنَ الْخَطَايَا كَمَا يُنَقَّى الثَّوْبُ الْأَبْيَضُ مِنَ الدَّنَسِ، وَأَبْدِلْهَا دَارًا خَيْرًا مِنْ دَارِهَا، وَأَهْلًا خَيْرًا مِنْ أَهْلِهَا، وَأَدْخِلْهَا الْجَنَّةَ، وَأَعِذْهَا مِنْ عَذَابِ الْقَبْرِ وَمِنْ عَذَابِ النَّارِ', s: 'رواه مسلم (٩٦٣)' },
    { t: 'اللَّهُمَّ اغْفِرْ لَهَا وَارْفَعْ دَرَجَتَهَا فِي الْمَهْدِيِّينَ، وَاخْلُفْهَا فِي عَقِبِهَا فِي الْغَابِرِينَ، وَاغْفِرْ لَنَا وَلَهَا يَا رَبَّ الْعَالَمِينَ، وَافْسَحْ لَهَا فِي قَبْرِهَا، وَنَوِّرْ لَهَا فِيهِ', s: 'رواه أبو داود (٣٢٠٠)' },
    { t: 'اللَّهُمَّ إِنَّهَا فِي ذِمَّتِكَ وَحَبْلِ جِوَارِكَ، فَقِهَا مِنْ فِتْنَةِ الْقَبْرِ وَعَذَابِ النَّارِ، وَأَنْتَ أَهْلُ الْوَفَاءِ وَالْحَقِّ، فَاغْفِرْ لَهَا وَارْحَمْهَا، إِنَّكَ أَنْتَ الْغَفُورُ الرَّحِيمُ', s: 'رواه أبو داود (٣٢٠٢)' },
    { t: 'اللَّهُمَّ أَمَتُكَ وَابْنَةُ عَبْدِكَ وَابْنَةُ أَمَتِكَ، كَانَتْ تَشْهَدُ أَنْ لَا إِلَهَ إِلَّا أَنْتَ، وَأَنَّ مُحَمَّدًا عَبْدُكَ وَرَسُولُكَ، وَأَنْتَ أَعْلَمُ بِهَا، إِنْ كَانَتْ مُحْسِنَةً فَزِدْ فِي إِحْسَانِهَا، وَإِنْ كَانَتْ مُسِيئَةً فَاغْفِرْ لَهَا', s: 'رواه ابن حبان (٣٠٧٨)' },
    { t: 'اللَّهُمَّ اغْفِرْ لِحَيِّنَا وَمَيِّتِنَا، وَشَاهِدِنَا وَغَائِبِنَا، وَصَغِيرِنَا وَكَبِيرِنَا، وَذَكَرِنَا وَأُنْثَانَا، اللَّهُمَّ مَنْ أَحْيَيْتَهُ مِنَّا فَأَحْيِهِ عَلَى الْإِسْلَامِ، وَمَنْ تَوَفَّيْتَهُ مِنَّا فَتَوَفَّهُ عَلَى الْإِيمَانِ', s: 'رواه أبو داود والترمذي' },
    { t: 'السَّلَامُ عَلَيْكُمْ أَهْلَ الدِّيَارِ مِنَ الْمُؤْمِنِينَ وَالْمُسْلِمِينَ، وَإِنَّا إِنْ شَاءَ اللَّهُ بِكُمْ لَاحِقُونَ، نَسْأَلُ اللَّهَ لَنَا وَلَكُمُ الْعَافِيَةَ', s: 'رواه مسلم (٩٧٥)' },
    { t: 'اللَّهُمَّ لَا تَحْرِمْنَا أَجْرَهَا وَلَا تَفْتِنَّا بَعْدَهَا', s: 'رواه الترمذي' },
    { t: 'رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا الَّذِينَ سَبَقُونَا بِالْإِيمَانِ، وَلَا تَجْعَلْ فِي قُلُوبِنَا غِلًّا لِلَّذِينَ آمَنُوا، رَبَّنَا إِنَّكَ رَءُوفٌ رَحِيمٌ', s: 'سورة الحشر، الآية ١٠' },
    { t: 'رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ وَلِمَنْ دَخَلَ بَيْتِيَ مُؤْمِنًا وَلِلْمُؤْمِنِينَ وَالْمُؤْمِنَاتِ', s: 'سورة نوح، الآية ٢٨' },
    { t: 'رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ', s: 'سورة إبراهيم، الآية ٤١' },
    { t: 'رَبَّنَا آمَنَّا فَاغْفِرْ لَنَا وَارْحَمْنَا وَأَنْتَ خَيْرُ الرَّاحِمِينَ', s: 'سورة المؤمنون، الآية ١١٨' },
    { t: 'رَبَّنَا إِنَّنَا آمَنَّا فَاغْفِرْ لَنَا ذُنُوبَنَا وَقِنَا عَذَابَ النَّارِ', s: 'سورة آل عمران، الآية ١٦' },
    { t: 'رَبَّنَا إِنَّنَا آمَنَّا فَاغْفِرْ لَنَا ذُنُوبَنَا وَكَفِّرْ عَنَّا سَيِّئَاتِنَا وَتَوَفَّنَا مَعَ الْأَبْرَارِ', s: 'سورة آل عمران، الآية ١٩٣' },
    { t: 'رَبَّنَا وَآتِنَا مَا وَعَدْتَنَا عَلَى رُسُلِكَ وَلَا تُخْزِنَا يَوْمَ الْقِيَامَةِ، إِنَّكَ لَا تُخْلِفُ الْمِيعَادَ', s: 'سورة آل عمران، الآية ١٩٤' },
    { t: 'رَبَّنَا لَا تُؤَاخِذْنَا إِنْ نَسِينَا أَوْ أَخْطَأْنَا، رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِنْ قَبْلِنَا، رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ، وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا', s: 'سورة البقرة، الآية ٢٨٦' },
    { t: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', s: 'سورة البقرة، الآية ٢٠١' },
    { t: 'رَبَّنَا هَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً وَهَيِّئْ لَنَا مِنْ أَمْرِنَا رَشَدًا', s: 'سورة الكهف، الآية ١٠' },
    { t: 'رَبَّنَا ظَلَمْنَا أَنْفُسَنَا وَإِنْ لَمْ تَغْفِرْ لَنَا وَتَرْحَمْنَا لَنَكُونَنَّ مِنَ الْخَاسِرِينَ', s: 'سورة الأعراف، الآية ٢٣' },
    { t: 'رَبَّنَا أَتْمِمْ لَنَا نُورَنَا وَاغْفِرْ لَنَا، إِنَّكَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', s: 'سورة التحريم، الآية ٨' },
    { t: 'رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا', s: 'سورة الإسراء، الآية ٢٤' },
    { t: 'رَبَّنَا تَقَبَّلْ مِنَّا إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ', s: 'سورة البقرة، الآية ١٢٧' },
    { t: 'لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ', s: 'سورة الأنبياء، الآية ٨٧' },
    { t: 'رَبِّ إِنِّي مَسَّنِيَ الضُّرُّ وَأَنْتَ أَرْحَمُ الرَّاحِمِينَ', s: 'سورة الأنبياء، الآية ٨٣' },
    { t: 'رَبِّ اغْفِرْ لِي وَلِأَخِي وَأَدْخِلْنَا فِي رَحْمَتِكَ وَأَنْتَ أَرْحَمُ الرَّاحِمِينَ', s: 'سورة الأعراف، الآية ١٥١' },
    { t: 'رَبِّ إِنِّي ظَلَمْتُ نَفْسِي فَاغْفِرْ لِي', s: 'سورة القصص، الآية ١٦' },
    { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْجَنَّةَ وَأَعُوذُ بِكَ مِنَ النَّارِ', s: 'رواه أبو داود' },
    { t: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ كَرِيمٌ تُحِبُّ الْعَفْوَ فَاعْفُ عَنَّا', s: 'رواه الترمذي' },
    { t: 'اللَّهُمَّ آتِ نَفْسِي تَقْوَاهَا، وَزَكِّهَا أَنْتَ خَيْرُ مَنْ زَكَّاهَا، أَنْتَ وَلِيُّهَا وَمَوْلَاهَا', s: 'رواه مسلم' },
    { t: 'اللَّهُمَّ اغْفِرْ لِي ذَنْبِي كُلَّهُ، دِقَّهُ وَجِلَّهُ، وَأَوَّلَهُ وَآخِرَهُ، وَعَلَانِيَتَهُ وَسِرَّهُ', s: 'رواه مسلم (٤٨٣)' },
    { t: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنْ عَذَابِ الْقَبْرِ، وَمِنْ عَذَابِ جَهَنَّمَ، وَمِنْ فِتْنَةِ الْمَحْيَا وَالْمَمَاتِ، وَمِنْ شَرِّ فِتْنَةِ الْمَسِيحِ الدَّجَّالِ', s: 'رواه مسلم (٥٨٨)' },
    { t: 'اللَّهُمَّ أَصْلِحْ لِي دِينِي الَّذِي هُوَ عِصْمَةُ أَمْرِي، وَأَصْلِحْ لِي دُنْيَايَ الَّتِي فِيهَا مَعَاشِي، وَأَصْلِحْ لِي آخِرَتِي الَّتِي فِيهَا مَعَادِي', s: 'رواه مسلم (٢٧٢٠)' },
    { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى', s: 'رواه مسلم (٢٧٢١)' },
    { t: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ', s: 'رواه أبو داود والنسائي' },
    { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', s: 'رواه ابن ماجه' },
    { t: 'اللَّهُمَّ لَا مَانِعَ لِمَا أَعْطَيْتَ، وَلَا مُعْطِيَ لِمَا مَنَعْتَ، وَلَا يَنْفَعُ ذَا الْجَدِّ مِنْكَ الْجَدُّ', s: 'رواه البخاري' }
];

const MAYIT_FAMOUS = [
    { t: 'اللَّهُمَّ آنِسْ وَحْشَتَهَا، وَارْحَمْ غُرْبَتَهَا، وَأَسْكِنْهَا فِي رَحْمَتِكَ', s: 'دعاء مشهور متداول، مش حديث ثابت الإسناد' },
    { t: 'اللَّهُمَّ اجْعَلْ قَبْرَهَا رَوْضَةً مِنْ رِيَاضِ الْجَنَّةِ، وَلَا تَجْعَلْهُ حُفْرَةً مِنْ حُفَرِ النَّارِ', s: 'دعاء مشهور متداول، مش حديث ثابت الإسناد' }
];

function renderAhbab() {
    const cards = memorials.length
        ? memorials.map((item) => `<div class="memorial-card">
                <p class="memorial-warm">كل دعوة منك بتوصلها.</p>
                <p class="memorial-dua">${item.dua}</p>
                <div class="memorial-actions">
                    <button type="button" class="btn memorial-pray" data-pray="${item.id}">ادعي لها</button>
                    <span class="memorial-count" data-pray-count="${item.id}">${(item.count || 0).toLocaleString('ar-EG')} دعوة</span>
                </div>
            </div>`).join('')
        : '<p class="body">لسه محدش مضاف. من تحت تقدر تضيف اسم حد عزيز عليك.</p>';
    const mayitCards = memorials.length
        ? `<h2 class="group">أدعية نقولها لها</h2>` + MAYIT_DUAS.map((d) => `<div class="dua-card">
                <p class="dua-card-text">${d.t}</p>
                <div class="dua-card-foot">
                    <span class="dua-src">${d.s}</span>
                    <button type="button" class="btn ghost dua-card-btn" data-pray="${memorials[0].id}">ادعي لها</button>
                </div>
            </div>`).join("")
          + `<h2 class="group">أدعية مشهورة</h2>
             <p class="caption">أدعية متداولة بين الناس، بس مش واردة بحديث ثابت الإسناد.</p>`
          + MAYIT_FAMOUS.map((d) => `<div class="dua-card">
                <p class="dua-card-text">${d.t}</p>
                <div class="dua-card-foot">
                    <span class="dua-src">${d.s}</span>
                    <button type="button" class="btn ghost dua-card-btn" data-pray="${memorials[0].id}">ادعي لها</button>
                </div>
            </div>`).join("")
          + `<h2 class="group">دعاء من قلبك</h2>
             <div class="dua-card">
                <textarea id="own-dua" class="own-dua" rows="3" placeholder="اكتب اللي في قلبك...">${String(store.get('ownDua', '')).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
                <div class="dua-card-foot"><span class="dua-src" id="own-dua-note">بيتحفظ على جهازك</span><button type="button" class="btn ghost dua-card-btn" id="own-dua-save">حفظ</button></div>
            </div>`
        : '';;

    setView(`
        <h2 class="group memorial-title">أحباب رحلوا<span class="memorial-title-name">${memorials.length ? memorialName(memorials[0]) : ''}</span></h2>
        <p class="body">الدعاء الصادق بيوصل. لو ما كنتش تعرفها، دعوتك ليها من قلبك بتبقى أحلى حاجة توصله.</p>
        <p class="caption" id="memorial-note" hidden></p>
        ${cards}
        ${mayitCards}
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

    const ownBox = root().querySelector('#own-dua');
    const ownSave = root().querySelector('#own-dua-save');
    if (ownBox && ownSave) {
        ownSave.addEventListener('click', () => {
            store.set('ownDua', ownBox.value.trim());
            const note = root().querySelector('#own-dua-note');
            if (note) note.textContent = 'اتحفظ على جهازك';
        });
    }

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

const SAHABA = [];
const SAHABA_IMAGES = {'abu-bakr':'abu-bakr.webp','umar':'umar.webp','uthman':'uthman.webp','ali':'ali.webp','talha':'talha.webp','zubayr':'zubayr.webp','abd-al-rahman':'abd-al-rahman.webp','saad':'saad.webp','said':'said.webp','abu-ubaydah':'abu-ubaydah.webp'};

function sahabaArt(index, id) {
    if (id && SAHABA_IMAGES[id]) return "url('" + SAHABA_IMAGES[id] + "')";
    const hue = 12 + (index % 6) * 5;
    const sunX = 300 - (index % 5) * 22;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220">'
        + '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">'
        + '<stop offset="0" stop-color="hsl(' + hue + ',42%,20%)"/>'
        + '<stop offset="0.55" stop-color="hsl(' + (hue + 10) + ',55%,38%)"/>'
        + '<stop offset="1" stop-color="hsl(' + (hue + 22) + ',70%,58%)"/>'
        + '</linearGradient></defs>'
        + '<rect width="400" height="220" fill="url(#sky)"/>'
        + '<circle cx="' + sunX + '" cy="148" r="24" fill="hsl(' + (hue + 30) + ',90%,74%)" opacity="0.92"/>'
        + '<path d="M0 168 Q 95 128 185 162 T 400 150 L400 220 L0 220Z" fill="hsl(' + hue + ',34%,17%)" opacity="0.88"/>'
        + '<path d="M0 192 Q 125 160 245 188 T 400 182 L400 220 L0 220Z" fill="hsl(' + hue + ',30%,11%)" opacity="0.96"/>'
        + '</svg>';
        return "url('data:image/svg+xml," + encodeURIComponent(svg) + "')";
}

function renderSahabaList() {
    setView(`
        <h2 class="group">قصص الصحابة</h2>
        <p class="caption">عشر قصص من سيرة العشرة المبشَّرين بالجنة، والمصادر مكتوبة مع كل قصة.</p>
        <div class="sahaba-list">
            ${SAHABA.map((s, i) => `<a class="sahaba-item" href="#/sahaba/${s.id}" style="background-image:${sahabaArt(i, s.id)}">
                <span class="sahaba-shade"></span>
                <span class="sahaba-name">${s.name}</span>
                <span class="sahaba-brief">${s.epithet} · ${s.story_title}</span>
            </a>`).join('')}
        </div>
    `);
}

let sahabaSpeech = null;

function stopSahabaSpeech() {
    if (sahabaSpeech && typeof sahabaSpeech.pause === 'function') {
        try { sahabaSpeech.pause(); } catch { /* already stopped */ }
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    sahabaSpeech = null;
}

function renderSahabaStory(id) {
    const item = SAHABA.find((s) => s.id === id);
    if (!item) { renderSahabaList(); return; }
    const index = Math.max(0, SAHABA.indexOf(item));
    const correct = item.quiz ? item.quiz.correct_index : -1;
    setView(`
        <a class="back-link" href="#/sahaba">رجوع للقصص</a>
        <div class="sahaba-hero" style="background-image:${sahabaArt(index, item.id)}">
            <h2 class="sahaba-hero-name">${item.name}</h2>
        </div>
        <p class="caption sahaba-meta">${item.epithet} · ${item.story_title}</p>
        <p class="body">${item.biography}</p>
        ${item.story.map((p) => `<p class="body">${p}</p>`).join('')}
        <div class="lesson-card"><span class="lesson-label">الدرس</span><p class="body">${item.lesson}</p></div>
        <div class="lesson-card"><span class="lesson-label">طبّقها</span><p class="body">${item.practice}</p></div>
        <div class="pray-actions"><button type="button" class="btn" id="sahaba-listen">اسمع الحكاية</button></div>
        <h2 class="group">المصادر</h2>
        <ul class="sahaba-sources">${item.sources.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${s.reference}</a></li>`).join('')}</ul>
        <h2 class="group">اختبار قصير</h2>
        <div class="quiz-card">
            <p class="body">${item.quiz.question}</p>
            <div class="quiz-options">${item.quiz.options.map((o, i) => `<button type="button" class="quiz-option" data-opt="${i}">${o}</button>`).join('')}</div>
            <p class="caption quiz-note" id="quiz-note" hidden></p>
        </div>
    `);

    const listen = root().querySelector('#sahaba-listen');
    if (listen) listen.addEventListener('click', () => {
        if (sahabaSpeech) { stopSahabaSpeech(); listen.textContent = 'اسمع الحكاية'; return; }
        const sayFallback = () => {
            if (!('speechSynthesis' in window)) { listen.textContent = 'الصوت مش متاح على الجهاز ده'; return; }
            const text = item.name + '. ' + item.story.join(' ');
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(text);
            utter.lang = 'ar-EG';
            utter.rate = 0.95;
            utter.onend = () => { sahabaSpeech = null; listen.textContent = 'اسمع الحكاية'; };
            sahabaSpeech = utter;
            window.speechSynthesis.speak(utter);
            listen.textContent = 'وقف القراءة';
        };
        const audio = new Audio();
        audio.preload = 'none';
        audio.onended = () => { sahabaSpeech = null; listen.textContent = 'اسمع الحكاية'; };
        audio.onerror = () => { sahabaSpeech = null; sayFallback(); };
        sahabaSpeech = audio;
        listen.textContent = 'وقف القراءة';
        storyAudioSource(item.id).then((src) => {
            if (sahabaSpeech !== audio) return;
            audio.src = src;
            const started = audio.play();
            if (started) started.catch(() => { sahabaSpeech = null; sayFallback(); });
        });
    });

    root().querySelectorAll('[data-opt]').forEach((button) => {
        button.addEventListener('click', () => {
            const picked = Number(button.dataset.opt);
            const note = root().querySelector('#quiz-note');
            root().querySelectorAll('[data-opt]').forEach((b) => {
                const idx = Number(b.dataset.opt);
                if (idx === correct) b.classList.add('is-correct');
                else if (idx === picked) b.classList.add('is-wrong');
            });
            if (note) {
                note.hidden = false;
                note.textContent = (picked === correct ? 'صح. ' : 'الإجابة الصح هي: ' + item.quiz.options[correct] + '. ') + (item.quiz.explanation || '');
            }
        });
    });
}



/* ---------- stories: lazy text + audio cached on first play ---------- */

const STORY_AUDIO_BASE = location.protocol === 'file:' ? 'https://hassmal536-svg.github.io/salahi/' : '';

// story audio is not shipped inside the app: the first play downloads it and keeps a copy for offline
async function storyAudioSource(id) {
    const path = 'audio/stories/' + id + '.mp3';
    const absolute = STORY_AUDIO_BASE + path;
    if (!('caches' in window)) return absolute;
    try {
        const cache = await caches.open('salahi-story-audio');
        let response = await cache.match(absolute);
        if (!response) {
            response = await fetch(absolute, { cache: 'no-cache' });
            if (!response || !response.ok) return absolute;
            cache.put(absolute, response.clone()).catch(() => undefined);
        }
        return URL.createObjectURL(await response.blob());
    } catch (error) {
        return absolute;
    }
}

let storiesLoad = null;

function ensureStories() {
    if (window.SAHABA_STORIES) return Promise.resolve();
    if (!storiesLoad) {
        storiesLoad = new Promise((resolve) => {
            const tag = document.createElement('script');
            tag.src = 'salahi-stories.js';
            tag.onload = tag.onerror = () => resolve();
            document.head.appendChild(tag);
        });
    }
    return storiesLoad;
}

function applyStories() {
    if (!window.SAHABA_STORIES) return;
    SAHABA.forEach((item) => { if (window.SAHABA_STORIES[item.id]) item.story = window.SAHABA_STORIES[item.id]; });
}

/* ---------- router ---------- */

const ROUTES = {
    '': renderTimes,
    '/prayers': renderPrayers,
    '/adhkar': renderAdhkar,
    '/duas': renderDuas,
    '/quran': renderQuran,
    '/ahbab': renderAhbab,
    '/sahaba': renderSahabaList,
    '/qibla': renderQibla,
    '/mosques': renderMosques,
};

function route() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    stopAudio();
    stopDuaAudio();
    const path = location.hash.replace(/^#/, '') || '';
    const sahabaId = path.indexOf('/sahaba/') === 0 ? path.slice('/sahaba/'.length) : '';
    const render = sahabaId ? () => renderSahabaStory(sahabaId) : (ROUTES[path] ?? renderTimes);
    document.querySelectorAll('.tabs a').forEach((link) => {
        const href = link.getAttribute('href').replace(/^#/, '');
        if (href === path || (path === '' && href === '') || (sahabaId && href === '/sahaba')) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    if (sahabaId || path === '/sahaba') ensureStories().then(applyStories).then(render);
    else render();
    if (path === '') ticker = setInterval(paintTimes, 1000);
    window.scrollTo(0, 0);
    loadMemorials().then((updated) => { if (updated) render(); });
}

headerLine();
route();
window.addEventListener('hashchange', route);
document.addEventListener('click', onTimesClick);

/* ---------- offline notice ---------- */

const netStrip = document.getElementById('net-strip');
function paintNetwork() {
    if (!netStrip) return;
    netStrip.hidden = navigator.onLine !== false;
}
window.addEventListener('online', paintNetwork);
window.addEventListener('offline', paintNetwork);
paintNetwork();

/* ---------- install + updates ---------- */

let installEvent = null;
const installBar = document.getElementById('install-bar');

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    if (WRAPPED_APP) return;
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
    const which = bar.dataset.needsTapSound || 'adhan';
    delete bar.dataset.needsTap;
    delete bar.dataset.needsTapSound;
    const player = which === 'salawat' ? salawatAudio : adhanAudio;
    player.play().catch(() => undefined);
    bar.querySelector('[data-adhan-label]').textContent = which === 'salawat' ? 'صلّ على النبي ﷺ' : 'الأذان شغال';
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

SAHABA.push({"id": "abu-bakr", "name": "أبو بكر الصديق رضي الله عنه", "epithet": "الصديق", "story_title": "صاحب الغار", "biography": "من أوائل من آمنوا برسول الله ﷺ، وصاحبه في الهجرة إلى المدينة، وأول الخلفاء الراشدين.", "story": ["حين هاجر رسول الله ﷺ من مكة إلى المدينة، كان أبو بكر الصديق رضي الله عنه رفيقه. وفي أثناء الهجرة لجآ إلى الغار، وكان المطاردون قريبين منهما. لم يكن الطريق سهلًا، لكن الإيمان بالله كان حاضرًا في ذلك الموقف.", "روى أبو بكر أنه أخبر النبي ﷺ بأن القوم لو نظر أحدهم إلى موضع قدميه لرآهما. فأجابه رسول الله ﷺ: «ما ظنك يا أبا بكر باثنين الله ثالثهما؟» وجاء في القرآن الكريم قول النبي لصاحبه في الغار: «لا تحزن إن الله معنا» (التوبة: 40).", "لقد جمع هذا الموقف بين الأخذ بالأسباب والتوكل على الله. فالصاحب الصادق يثبت مع صاحبه وقت الشدة، والمؤمن لا يترك الحذر والعمل، لكنه يستعين بالله ويرجو نصره. وهكذا بقي موقف أبي بكر في الغار شاهدًا على صحبته للنبي ﷺ وفضله."], "lesson": "التوكل على الله لا ينافي التخطيط والأخذ بالأسباب؛ والوفاء يظهر عند الشدة.", "practice": "إذا واجهتك مشكلة، فافعل ما تستطيع من أسباب الحل وادع الله بالطمأنينة.", "illustration": "غار صخري في جبال مكة، ضوء فجر هادئ، بلا أشخاص.", "quiz": {"question": "من كان صاحب النبي ﷺ في الغار أثناء الهجرة؟", "options": ["عمر بن الخطاب", "أبو بكر الصديق", "عثمان بن عفان"], "correct_index": 1, "explanation": "كان أبو بكر رفيق النبي ﷺ في الهجرة، كما ثبت في القرآن والحديث."}, "sources": [{"reference": "القرآن الكريم، سورة التوبة، الآية 40", "url": "https://quran.com/9/40"}, {"reference": "صحيح البخاري، 3653", "url": "https://dorar.net/h/HkzhkjjW/osoul"}]},
{"id": "umar", "name": "عمر بن الخطاب رضي الله عنه", "epithet": "الفاروق", "story_title": "صدقة تبقى بعد صاحبها", "biography": "من كبار الصحابة وثاني الخلفاء الراشدين، واشتهر بالعدل والحرص على مصالح المسلمين.", "story": ["رزق الله عمر بن الخطاب رضي الله عنه أرضًا في خيبر، وكانت من أحب أمواله إليه. وكان يستطيع الانتفاع بها لنفسه، لكنه سأل النبي ﷺ عن أفضل ما يصنع بها.", "أرشده رسول الله ﷺ إلى أن يبقي أصل الأرض ويجعل ثمرتها ونفعها صدقة. فعمل عمر بهذه المشورة، وجعل ريع الأرض للفقراء والأقارب وابن السبيل وغيرهم ممن نص عليهم الحديث، دون بيع أصلها أو هبته أو توريثه.", "هذا الموقف من أشهر أمثلة الوقف في الإسلام. فالوقف يتيح للخير أن يستمر مع مرور الزمن؛ إذ ينتفع الناس بثمرة المال مع بقاء أصله. وتعلمنا قصة عمر أن قيمة ما نملك لا تتوقف على ما نستمتع به، بل تمتد إلى ما ننفع به الآخرين."], "lesson": "من أفضل صور العطاء أن تصنع خيرًا يستمر نفعه للناس.", "practice": "فكّر في وسيلة مستدامة لمساعدة من حولك، مثل دعم تعليم محتاج أو المساهمة في مشروع خيري موثوق.", "illustration": "بستان نخيل وأرض زراعية وخط ماء صغير بإضاءة صباحية، بلا أشخاص.", "quiz": {"question": "ماذا فعل عمر رضي الله عنه بالأرض التي حصل عليها في خيبر؟", "options": ["باعها واشترى تجارة", "أوقف أصلها وجعل نفعها صدقة", "وهبها كلها لأحد التجار"], "correct_index": 1, "explanation": "استجاب لتوجيه النبي ﷺ فحبس أصل الأرض وتصدق بريعها."}, "sources": [{"reference": "صحيح البخاري، 2737", "url": "https://dorar.net/h/prlk7ahn/osoul"}]},
{"id": "uthman", "name": "عثمان بن عفان رضي الله عنه", "epithet": "ذو النورين", "story_title": "بئر رومة", "biography": "ثالث الخلفاء الراشدين، عُرف بالحياء والكرم، وسمي ذا النورين لزواجه من رقية ثم أم كلثوم ابنتي رسول الله ﷺ.", "story": ["كان للماء العذب أهمية عظيمة في حياة أهل المدينة، وورد في الحديث أن بئر رومة كانت موردًا للماء المستعذب. فدعا النبي ﷺ إلى شراء البئر وإتاحة الانتفاع بمائها للمسلمين، ورغّب في ثواب ذلك عند الله.", "استجاب عثمان بن عفان رضي الله عنه، واشترى البئر من ماله. ولم يكن الغرض أن يحتكر الماء أو ينتظر من الناس المقابل، بل أن ينتفعوا بهذا المورد شأنهم شأنه.", "إن شراء بئر قد يبدو عملًا بسيطًا إذا نظرنا إلى الماء وحده، لكنه يمس حاجة يومية أساسية للناس. ومن هنا نتعلم أن الكرم ليس مجرد مقدار المال الذي نعطيه، وإنما حسن اختيار ما يسد حاجة الآخرين. وكان عمل عثمان مثالًا على توظيف المال في الخير."], "lesson": "المال أمانة، وإتاحته لخدمة حاجة حقيقية للناس من وجوه البر.", "practice": "ساهم بما تستطيع في توفير الماء أو دعم خدمة عامة موثوقة يحتاجها الناس.", "illustration": "بئر حجرية قديمة وسط نخيل المدينة، مع دلو وحبل وماء صافٍ، بلا أشخاص.", "quiz": {"question": "ما المورد الذي اشتراه عثمان رضي الله عنه لينتفع به المسلمون؟", "options": ["بئر رومة", "سوق المدينة", "بستان خيبر"], "correct_index": 0, "explanation": "اشترى بئر رومة من ماله كما جاء في الرواية."}, "sources": [{"reference": "جامع الترمذي، 3703", "url": "https://dorar.net/h/AAlWbWjI/osoul"}, {"reference": "صحيح البخاري، كتاب الوصايا، أثر عثمان في بئر رومة", "url": "https://dorar.net/h/IncBZfFf?osoul=1"}]},
{"id": "ali", "name": "علي بن أبي طالب رضي الله عنه", "epithet": "أبو الحسن", "story_title": "ذكر قبل النوم", "biography": "ابن عم رسول الله ﷺ وزوج ابنته فاطمة رضي الله عنها، ورابع الخلفاء الراشدين.", "story": ["كانت فاطمة رضي الله عنها تعاني من مشقة الأعمال المنزلية، فذهبت إلى أبيها رسول الله ﷺ تطلب خادمًا يعينها. ولما علم النبي بمجيئها، أتى إلى بيتها وبيت علي رضي الله عنهما.", "علّمهما رسول الله ﷺ ذكرًا يقولانه عند النوم، وأخبرهما بأنه خير لهما من خادم: التسبيح ثلاثًا وثلاثين مرة، والتحميد ثلاثًا وثلاثين مرة، والتكبير أربعًا وثلاثين مرة.", "روى علي رضي الله عنه هذا التعليم، وذكر أنه حافظ عليه بعد ذلك. فلم يكن الموقف مجرد نصيحة عابرة، بل عبادة يومية ارتبطت بحياته. وتعلمنا القصة منزلة الذكر والاستعانة بالله، مع بذل الجهد في أمور الحياة وطلب المساعدة عند الحاجة."], "lesson": "المداومة على ذكر الله من الأعمال التي تقوي صلة المؤمن بربه في أيام الراحة والتعب.", "practice": "قبل نومك قل سبحان الله 33 مرة، والحمد لله 33 مرة، والله أكبر 34 مرة.", "illustration": "غرفة عربية بسيطة قديمة، ضوء مصباح دافئ ورحى حجرية، بلا أشخاص.", "quiz": {"question": "كم مرة يكون التكبير في الذكر المذكور قبل النوم؟", "options": ["33 مرة", "10 مرات", "34 مرة"], "correct_index": 2, "explanation": "ثبت في الرواية أن التكبير أربع وثلاثون، والتسبيح والتحميد ثلاث وثلاثون لكل منهما."}, "sources": [{"reference": "صحيح البخاري، 5362؛ صحيح مسلم، 2727", "url": "https://dorar.net/h/xNthcRFB/osoul"}]});
SAHABA.push({"id": "talha", "name": "طلحة بن عبيد الله رضي الله عنه", "epithet": "طلحة", "story_title": "أثر الوفاء", "biography": "صحابي من السابقين إلى الإسلام، ومن العشرة المبشرين بالجنة، عُرف بمواقفه في نصرة النبي ﷺ.", "story": ["في غزوة أحد مر المسلمون بمحنة شديدة. وكان طلحة بن عبيد الله رضي الله عنه من الصحابة الذين نصروا رسول الله ﷺ وحرصوا على حمايته. وقد بقي من ذلك اليوم أثر معروف في يده.", "روى قيس بن أبي حازم أنه رأى يد طلحة وقد أصابها الشلل بسبب موقفه في حماية النبي ﷺ. فكانت هذه الشهادة من التابعي دليلًا محفوظًا على تضحية طلحة، دون احتياج إلى إضافة تفاصيل لا تثبتها الرواية.", "ليس الوفاء كلمة تقال في أوقات الراحة فقط، وإنما خلق يظهر عندما تشتد الظروف. وتدعونا القصة إلى الثبات على الخير ومساندة من يحتاج إلينا بطريقة حكيمة ومسؤولة."], "lesson": "الوفاء والشجاعة يظهران في تحمل المسؤولية والقيام بالواجب.", "practice": "لا تتخلَّ عن صديق أو قريب يمر بضيق؛ ساعده بما يحفظ سلامته وسلامتك.", "illustration": "جبال أحد عند شروق الشمس، ضوء رمزي هادئ، بلا أشخاص أو مشاهد قتال.", "quiz": {"question": "في أي غزوة ورد موقف طلحة رضي الله عنه في حماية النبي ﷺ؟", "options": ["أحد", "حنين", "تبوك"], "correct_index": 0, "explanation": "ثبت في الرواية أنه وقى النبي ﷺ يوم أحد."}, "sources": [{"reference": "صحيح البخاري، 3724", "url": "https://dorar.net/h/RpMUxEhR/osoul"}, {"reference": "شرح الحديث في موسوعة الأحاديث النبوية", "url": "https://hadeethenc.com/ar/browse/hadith/65846"}]},
{"id": "zubayr", "name": "الزبير بن العوام رضي الله عنه", "epithet": "حواري رسول الله ﷺ", "story_title": "الحواري المخلص", "biography": "من أوائل المسلمين، وابن عمة النبي ﷺ صفية بنت عبد المطلب، ومن العشرة المبشرين بالجنة.", "story": ["في إحدى المحن التي واجهت المسلمين في أيام غزوة الأحزاب، دعا رسول الله ﷺ أصحابه إلى القيام بمهمة يحتاجون إليها. فكان الزبير بن العوام رضي الله عنه ممن استجابوا فورًا.", "وروى جابر بن عبد الله رضي الله عنهما أن الزبير بادر كلما تكرر النداء. فشهد له النبي ﷺ بقوله: «إن لكل نبي حواريًّا، وإن حواري الزبير بن العوام». والحواري هو الناصر المخلص.", "إن هذه الشهادة تدل على منزلة الزبير وصدق نصرته. وفي حياتنا اليومية يمكن أن نستلهم من القصة المبادرة إلى الواجب من دون انتظار الآخرين، والإخلاص لمن نعاهدهم، والحرص على أن تكون أعمالنا نافعة."], "lesson": "المبادرة إلى الخير بإخلاص، والوفاء بما تحمّله الإنسان من مسؤوليات.", "practice": "بادر اليوم بعمل نافع تستطيع القيام به ولا تنتظر أن يطلبه منك أحد.", "illustration": "أفق المدينة القديمة صباحًا وسماء واسعة، مشهد رمزي بلا أشخاص.", "quiz": {"question": "بأي وصف شهد النبي ﷺ للزبير بن العوام؟", "options": ["الفاروق", "ذو النورين", "حواريه"], "correct_index": 2, "explanation": "قال النبي ﷺ إن حواريه هو الزبير بن العوام."}, "sources": [{"reference": "صحيح البخاري، 3719؛ صحيح مسلم، 2415", "url": "https://dorar.net/h/NGcTVkhl?osoul=1"}]},
{"id": "abd-al-rahman", "name": "عبد الرحمن بن عوف رضي الله عنه", "epithet": "عبد الرحمن بن عوف", "story_title": "دلوني على السوق", "biography": "من السابقين إلى الإسلام والمهاجرين إلى المدينة، وعُرف بالتجارة والعطاء، وهو راوي حديث العشرة المبشرين الوارد في مقدمة التطبيق.", "story": ["عندما قدم عبد الرحمن بن عوف رضي الله عنه المدينة مهاجرًا، آخى رسول الله ﷺ بينه وبين سعد بن الربيع الأنصاري. وكان سعد صاحب مال، فعرض على أخيه المهاجر أن يقاسمه ماله، في صورة عظيمة من الإيثار.", "شكر عبد الرحمن أخاه ودعا له بالبركة، ثم طلب منه أن يدله على السوق. وبدأ التجارة، مستفيدًا من خبرته وسعيه، حتى حصل على ربح. ولم يكن في اختياره رفض لمودة سعد، بل تقدير لكرمه ورغبة في العمل بما يستطيع.", "تجمع القصة بين خُلُقين متكاملين: سخاء سعد الذي أراد أن يساعد أخاه، واجتهاد عبد الرحمن الذي سعى إلى رزقه. وهي دعوة إلى احترام العمل وطلب الكسب الحلال، ومساندة من يبدأ طريقه من جديد."], "lesson": "السعي للرزق الحلال مع الشكر والتعاون من الأخلاق التي تبني مجتمعًا متراحمًا.", "practice": "حدد مهارة مفيدة تستطيع تعلمها، وابدأ بخطوة صغيرة نحو إتقانها.", "illustration": "سوق عربي قديم، أكياس حبوب وميزان خشبي وواجهات حجرية، بلا أشخاص.", "quiz": {"question": "ماذا طلب عبد الرحمن بن عوف رضي الله عنه حين عرض عليه سعد المساعدة؟", "options": ["أن يدله على السوق", "أن يسافر معه إلى مكة", "أن يبني له منزلًا"], "correct_index": 0, "explanation": "دعا لسعد بالبركة وطلب أن يدلوه على السوق."}, "sources": [{"reference": "صحيح البخاري، 2049", "url": "https://dorar.net/hadith/sharh/445"}]},
{"id": "saad", "name": "سعد بن أبي وقاص رضي الله عنه", "epithet": "أبو إسحاق", "story_title": "الإيمان والبر", "biography": "من السابقين إلى الإسلام، ومن كبار أصحاب رسول الله ﷺ والعشرة المبشرين بالجنة.", "story": ["لما اعتنق سعد بن أبي وقاص رضي الله عنه الإسلام، لم تقبل أمه اختياره، وحاولت الضغط عليه ليرجع عن دينه. وقد روى سعد هذا الابتلاء، وما كان فيه من شدة على الأسرة.", "ثبت سعد على إيمانه. وجاء في القرآن الكريم بيان أن الإنسان لا يطيع والديه إذا دعواه إلى الشرك بالله، مع وجوب مصاحبتهما في الدنيا بالمعروف، كما في سورة لقمان.", "تعلّمنا القصة أن الثبات على المبدأ لا يقتضي الإساءة إلى الوالدين، وأن البر لا يعني طاعة أمر يخالف الدين. ويمكن للمؤمن أن يختلف في أمر عظيم مع من يحبهم، ومع ذلك يحسن إليهم ويعاملهم بأدب ورحمة."], "lesson": "اجمع بين الثبات على الحق والإحسان إلى الوالدين، حتى عند الاختلاف.", "practice": "إذا اختلفت مع والديك، فعبّر عن رأيك بأدب واستمع إليهما واحرص على برهما.", "illustration": "بيت عربي قديم تحيط به نخلة، وضوء يدخل من نافذة مفتوحة، بلا أشخاص.", "quiz": {"question": "ما المبدأ الذي نتعلمه من موقف سعد مع أمه؟", "options": ["ترك البر عند الاختلاف", "الثبات على الحق مع الإحسان للوالدين", "طاعة أي أمر مهما كان"], "correct_index": 1, "explanation": "لا طاعة في الشرك، مع استمرار المصاحبة بالمعروف."}, "sources": [{"reference": "صحيح مسلم، 1748", "url": "https://dorar.net/hadith/sharh/152456"}, {"reference": "القرآن الكريم، سورة لقمان، الآية 15", "url": "https://quran.com/31/15"}]});
SAHABA.push({"id": "said", "name": "سعيد بن زيد رضي الله عنه", "epithet": "أبو الأعور", "story_title": "لا تأخذ حق غيرك", "biography": "صحابي من السابقين إلى الإسلام، وزوج فاطمة بنت الخطاب أخت عمر رضي الله عنهم، ومن العشرة المبشرين بالجنة.", "story": ["وقع خلاف حول حق في أرض بين سعيد بن زيد رضي الله عنه وامرأة تُدعى أروى. فنُقل أمر الخلاف إلى مروان، وذكّر سعيد بحديث سمعه بنفسه من رسول الله ﷺ عن شدة عقوبة من يأخذ شيئًا من أرض غيره ظلمًا.", "كان سعيد يبيّن أن ما تعلمه من النبي ﷺ يمنعه من انتقاص حقوق الناس. ولا يحتاج المرء إلى أن يكون الخلاف متعلقًا بأرض كبيرة أو بمال كثير حتى يحذر من الظلم؛ فالحديث يذكر مقدارًا صغيرًا من الأرض للتنبيه إلى خطورة التعدي على الحقوق مهما قل.", "ومن هذا الموقف نتعلم أن الاحتكام إلى العدل واجب في المعاملات. فإذا وقع بيننا خلاف على مال أو ملك، فعلينا أن نطلب حلًا منصفًا، ونبتعد عن الاتهام بغير دليل والغصب والتعدي."], "lesson": "احترام حقوق الناس واجب، مهما بدت هذه الحقوق صغيرة.", "practice": "إذا استعرت شيئًا من شخص فأعده إليه، وإذا وقع خلاف مالي فاطلب حله بالعدل وبالأدلة.", "illustration": "قطعتا أرض يفصل بينهما سياج حجري، ضوء نهار هادئ، بلا أشخاص.", "quiz": {"question": "ما القضية التي ورد في شأنها حديث رواه سعيد بن زيد في القصة؟", "options": ["الصيام", "حقوق الأرض والتحذير من الظلم", "أذان الفجر"], "correct_index": 1, "explanation": "حذّر الحديث من الاستيلاء على أي جزء من أرض الغير ظلمًا."}, "sources": [{"reference": "صحيح البخاري، 3198", "url": "https://dorar.net/h/ShNeY5FW?osoul=1"}, {"reference": "صحيح مسلم، 1610 (روايات الحديث)", "url": "https://dorar.net/h/F1VzZUvX/osoul"}]},
{"id": "abu-ubaydah", "name": "أبو عبيدة بن الجراح رضي الله عنه", "epithet": "أمين هذه الأمة", "story_title": "رجل حق أمين", "biography": "من السابقين إلى الإسلام ومن العشرة المبشرين بالجنة، وقد عُرف بالأمانة التي شهد له بها رسول الله ﷺ.", "story": ["جاء أهل نجران إلى رسول الله ﷺ وطلبوا منه أن يبعث إليهم رجلًا أمينًا. فأخبرهم النبي ﷺ بأنه سيرسل إليهم رجلًا بالغ الأمانة. وتطلع الصحابة إلى أن يقع الاختيار على أحدهم لما في ذلك من الشرف والثقة.", "اختار النبي ﷺ أبا عبيدة بن الجراح رضي الله عنه لهذه المهمة. وفي حديث آخر قال النبي ﷺ: «لكل أمة أمين، وأمين هذه الأمة أبو عبيدة بن الجراح». فكانت منزلته مرتبطة بخلق عظيم يحتاج إليه الناس في معاملاتهم.", "الأمين هو من يحفظ ما استؤمن عليه ويؤدي الحقوق ولا يستغل الثقة لتحقيق مصلحته الخاصة. وتُعلّمنا قصة أبي عبيدة أن أمانة الإنسان تظهر في عمله ووعوده، وأن احترام الثقة من أعظم ما يجعل الناس يطمئنون إلى التعامل معه."], "lesson": "احفظ الأمانات، وكن جديرًا بثقة الناس في أقوالك وأفعالك.", "practice": "أدِّ المهمة التي أُسندت إليك بإتقان، ولا تفشِ سرًا استؤمنت عليه.", "illustration": "طريق قافلة بين جبال وصحراء، مع حقيبة سفر جلدية قرب الطريق، بلا أشخاص.", "quiz": {"question": "من اختاره النبي ﷺ ليذهب إلى أهل نجران بوصفه رجلًا أمينًا؟", "options": ["سعد بن أبي وقاص", "طلحة بن عبيد الله", "أبو عبيدة بن الجراح"], "correct_index": 2, "explanation": "اختار النبي ﷺ أبا عبيدة، وشهد له بالأمانة."}, "sources": [{"reference": "صحيح البخاري، 4381؛ صحيح مسلم، 2420", "url": "https://dorar.net/h/sdIAUsYd/osoul"}, {"reference": "صحيح البخاري، 4382؛ صحيح مسلم، 2419", "url": "https://dorar.net/h/iAuLAIAG/osoul"}]});

if (window.SAHABA_STORIES) SAHABA.forEach(function (s) { if (window.SAHABA_STORIES[s.id]) s.story = window.SAHABA_STORIES[s.id]; });

if (location.hash.indexOf('sahaba') > -1) route();


/* ---------- prayer icons + qibla + mosques + counter ---------- */

var PRAYER_ICONS = {
    fajr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15.6 3.2a7.4 7.4 0 1 0 4.4 11.3A6 6 0 0 1 15.6 3.2z"/><circle cx="18.6" cy="5.4" r="0.9" fill="currentColor" stroke="none"/></svg>',
    dhuhr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6"/></svg>',
    asr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="13" r="4"/><path d="M12 3.4v2M4.6 13H2.6M21.4 13h-2M6.2 7.2 4.8 5.8M17.8 7.2l1.4-1.4M3 20.4h18"/></svg>',
    maghrib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 17.6h18"/><path d="M6.6 17.6a5.4 5.4 0 0 1 10.8 0"/><path d="M12 6.2v2.6M5.6 9.2 4.4 8M18.4 9.2 19.6 8"/><path d="M8 20.6h8"/></svg>',
    isha: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14.4 4.2a6.8 6.8 0 1 0 5 10.4 5.6 5.6 0 0 1-5-10.4z"/><path d="M5.4 6.6l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7L3 9l1.7-.7z" fill="currentColor" stroke="none"/></svg>'
};

function kaabaCoords() { return { lat: 21.4225, lng: 39.8262 }; }

function qiblaBearing(lat, lng) {
    const rad = (d) => d * Math.PI / 180;
    const deg = (r) => r * 180 / Math.PI;
    const K = kaabaCoords();
    const dLng = rad(K.lng - lng);
    const y = Math.sin(dLng);
    const x = Math.cos(rad(lat)) * Math.tan(rad(K.lat)) - Math.sin(rad(lat)) * Math.cos(dLng);
    return (deg(Math.atan2(y, x)) + 360) % 360;
}

function renderQibla() {
    const current = city();
    const bearing = qiblaBearing(current.lat, current.lng);
    setView(`
        <h2 class="group">اتجاه القبلة</h2>
        <p class="caption">${current.name} · ${Math.round(bearing)}° من الشمال</p>
        <div class="qibla-wrap">
            <div class="qibla-dial">
                <span class="qibla-n">ش</span>
                <span class="qibla-e">ق</span>
                <span class="qibla-s">ج</span>
                <span class="qibla-w">غ</span>
                <div class="qibla-needle" style="transform: rotate(${bearing}deg)">
                    <span class="qibla-arrow"></span>
                </div>
                <div class="qibla-kaaba">🕋</div>
            </div>
        </div>
        <div class="qibla-deg"><span>${Math.round(bearing)}°</span></div>
        <p class="body">حطّ الموبايل أفقي على إيدك، وخلّي أعلى الشاشة ناحية الشمال، وبعدها لف الموبايل لحد ما السهم يبقى في اتجاه القبلة.</p>
        <p class="caption">الحساب من إحداثيات المدينة المختارة إلى الكعبة (${kaabaCoords().lat}, ${kaabaCoords().lng}). البوصلة المغناطيسية في الموبايل بتفرق شوية عن الشمال الحقيقي، فخُد الاتجاه كتقريب.</p>
    `);
}

function distanceKm(a, b) {
    const R = 6371;
    const rad = (d) => d * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
}

async function renderMosques() {
    const current = city();
    setView(`
        <h2 class="group">أقرب المساجد</h2>
        <p class="caption">${current.name} · في حدود ٣ كم</p>
        <div class="mosque-list" id="mosque-list">
            <div class="mosque-skel"></div><div class="mosque-skel"></div><div class="mosque-skel"></div>
        </div>
    `);
    const list = document.getElementById('mosque-list');
    if (!list) return;
    const query = '[out:json][timeout:20];node(around:3000,' + current.lat + ',' + current.lng + ')["amenity"="place_of_worship"]["religion"="muslim"];out body 12;';
    try {
        const response = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: 'data=' + encodeURIComponent(query),
        });
        if (!response.ok) throw new Error('bad status');
        const data = await response.json();
        const rows = (data.elements || [])
            .filter((el) => el.lat && el.lon)
            .map((el) => ({ name: (el.tags && (el.tags.name || el.tags['name:ar'])) || 'مسجد', km: distanceKm(current, { lat: el.lat, lng: el.lon }) }))
            .sort((a, b) => a.km - b.km)
            .slice(0, 8);
        if (!rows.length) {
            list.innerHTML = '<p class="body">مفيش مساجد مسجّلة على الخريطة في النطاق ده. جرّب مدينة تانية أو زوّد النطاق.</p>';
            return;
        }
        list.innerHTML = rows.map((row) => '<div class="mosque-row"><span class="mosque-name">' + row.name + '</span><span class="mosque-km">' + row.km.toFixed(1) + ' كم</span></div>').join('');
    } catch (error) {
        list.innerHTML = '<p class="body">محتاج نت عشان أجيب المساجد القريبة. جرّب تاني والنت شغال.</p>';
    }
}

function salawatToday() {
    const today = dayKey(new Date());
    const saved = store.get('salawat_count', {});
    return saved.day === today ? Number(saved.n || 0) : 0;
}

function bindExtras() {
    const button = document.getElementById('salawat-count');
    const card = document.querySelector('.salawat-card');
    const num = document.getElementById('salawat-num');
    if (!button || !num) return;
    num.textContent = String(salawatToday());
    const add = () => {
        const today = dayKey(new Date());
        const next = salawatToday() + 1;
        store.set('salawat_count', { day: today, n: next });
        num.textContent = String(next);
        button.classList.add('is-pop');
        const hint = document.getElementById('salawat-saved');
        if (hint) hint.textContent = 'اتحسبت ✓';
        setTimeout(() => button.classList.remove('is-pop'), 220);
    };
    button.addEventListener('click', add);
    // tapping anywhere on the card counts too, so a miss on the small circle
    // does not look like the counter is broken
    card?.addEventListener('click', (event) => {
        if (event.target.closest('#salawat-count')) return;
        add();
    });
}

/* ---------- backup: export / import the saved settings and names ---------- */

const BACKUP_PREFIX = 'salahi.';

function backupNote(text) {
    const note = document.getElementById('backup-note');
    if (!note) return;
    note.textContent = text;
    note.hidden = !text;
}

function collectBackup() {
    const keys = {};
    try {
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (!key || !key.startsWith(BACKUP_PREFIX)) continue;
            const value = localStorage.getItem(key);
            if (typeof value === 'string') keys[key] = value;
        }
    } catch { /* private mode */ }
    return { app: 'salahi', version: 1, exportedAt: new Date().toISOString(), keys };
}

function exportBackup() {
    const data = collectBackup();
    const count = Object.keys(data.keys).length;
    if (!count) {
        backupNote('مفيش إعدادات محفوظة تصدّرها لحد دلوقتي.');
        return;
    }
    try {
        const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `salahi-backup-${dayKey(new Date())}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        backupNote(`نزّلنا ملف فيه ${arNum(count)} إعداد. احتفظ بيه في مكان آمن، وبعدها استورده في أي متصفح.`);
    } catch {
        backupNote('المتصفح مش راضي ينزّل الملف. جرّب من متصفح تاني.');
    }
}

async function importBackup(file) {
    if (!file) return;
    try {
        const text = await file.text();
        const data = JSON.parse(text);
        const keys = data && data.keys;
        if (!keys || typeof keys !== 'object') throw new Error('bad shape');
        let restored = 0;
        Object.keys(keys).forEach((key) => {
            if (!key.startsWith(BACKUP_PREFIX)) return;
            const value = keys[key];
            if (typeof value !== 'string') return;
            try {
                localStorage.setItem(key, value);
                restored += 1;
            } catch { /* skip what does not fit */ }
        });
        if (!restored) throw new Error('empty');
        backupNote(`رجّعنا ${arNum(restored)} إعداد. بنعيد تشغيل التطبيق عشان يظهر كل حاجة.`);
        setTimeout(() => location.reload(), 900);
    } catch {
        backupNote('الملف ده مش نسخة صالحة من التطبيق.');
    }
}

function bindBackup() {
    const exportButton = document.getElementById('backup-export');
    const importButton = document.getElementById('backup-import');
    const fileInput = document.getElementById('backup-file');
    if (!exportButton || !importButton || !fileInput) return;
    exportButton.addEventListener('click', exportBackup);
    importButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        void importBackup(file);
    });
}
