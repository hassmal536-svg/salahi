import { SURAHS, AYAH_COUNTS } from './lib/surahs.js';
import { RECITERS, SHORT_SURAHS, available } from './lib/quran.js';

const pad3 = (value) => String(value).padStart(3, '0');
const pad2 = (value) => String(value).padStart(2, '0');
const mmss = (value) => {
    const total = Math.max(0, Math.round(value || 0));
    return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
};

const store = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem('salahi.' + key);
            return raw ? JSON.parse(raw) : fallback;
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem('salahi.' + key, JSON.stringify(value)); } catch { /* ignore */ }
    },
};

const offlineUrl = (reciterId, surah) => `audio/${reciterId}-${pad3(surah)}.mp3`;

const audio = new Audio();
audio.preload = 'none';

const state = {
    reciterId: store.get('reciter', 'afasy'),
    surahN: store.get('surah', 1),
    ayahIndex: 0,
    status: 'idle',
    note: '',
    source: '',
    elapsed: 0,
    duration: 0,
    listened: 0,
};

let token = 0;
let intent = 'pause';
let fullIndex = 0;
let blobUrl = null;
const cache = new Map();

const reciter = () => RECITERS.find((entry) => entry.id === state.reciterId) ?? RECITERS[0];
const surah = () => SURAHS.find((entry) => entry.n === state.surahN) ?? SURAHS[0];
const isOffline = () => SHORT_SURAHS.includes(state.surahN);
const ayahMode = () => !isOffline() && reciter().ayah.length > 0;
const total = () => AYAH_COUNTS[state.surahN - 1] ?? 0;

function label() {
    if (state.status === 'loading') return ayahMode() ? `بيحمّل الآية ${state.ayahIndex + 1}…` : 'بيحمّل السورة…';
    if (state.status === 'playing') return ayahMode() ? `بيتشغّل — آية ${state.ayahIndex + 1} من ${total()}` : 'بيتشغّل دلوقتي';
    if (state.status === 'paused') return 'واقف — دوس تشغيل تكمّل';
    if (state.status === 'error') return 'التحميل اتقطع';
    return 'جاهز للتشغيل';
}

function paint() {
    const statusNode = document.getElementById('quran-status');
    if (!statusNode) return;
    statusNode.textContent = label();
    document.getElementById('quran-source').textContent = `المصدر: ${state.source || '—'}${state.listened > 0 ? ` · اتسمع ${mmss(state.listened)}` : ''}`;
    const timeNode = document.getElementById('quran-time');
    timeNode.textContent = `${mmss(Math.min(state.elapsed, state.duration || state.elapsed))} / ${mmss(state.duration)}`;
    const percent = state.duration > 0 ? Math.min(100, (state.elapsed / state.duration) * 100) : 0;
    document.getElementById('quran-bar').style.width = `${percent}%`;
    document.getElementById('quran-ayah').textContent = ayahMode() ? `آية ${state.ayahIndex + 1} من ${total()}` : 'السورة كاملة';
    document.getElementById('quran-play').textContent = state.status === 'playing' ? 'إيقاف' : 'تشغيل';
    const note = document.getElementById('quran-note');
    note.textContent = state.note;
    note.hidden = !state.note;
    const retry = document.getElementById('quran-retry');
    if (retry) retry.hidden = !(state.note && state.status === 'error');
}

function reset(keepListened = false) {
    token += 1;
    intent = 'pause';
    audio.pause();
    state.status = 'idle';
    state.note = '';
    state.source = '';
    state.ayahIndex = 0;
    state.elapsed = 0;
    state.duration = 0;
    if (!keepListened) state.listened = 0;
}

async function fetchAyah(index, mine) {
    const key = `${reciter().id}-${state.surahN}-${index}`;
    if (cache.has(key)) return cache.get(key);
    for (const source of reciter().ayah) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 25000);
            const response = await fetch(source.url(state.surahN, index), { signal: controller.signal });
            clearTimeout(timer);
            if (mine !== token) return null;
            if (!response.ok) continue;
            const blob = await response.blob();
            if (!blob.size) continue;
            if (cache.size > 6) cache.clear();
            cache.set(key, blob);
            state.source = source.label;
            return blob;
        } catch {
            if (mine !== token) return null;
        }
    }
    return null;
}

function prefetch(index) {
    if (index >= total()) return;
    fetchAyah(index, token).catch(() => undefined);
}

async function playBlob(blob) {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(blob);
    audio.src = blobUrl;
    await audio.play();
}

async function startAyah(index) {
    const mine = ++token;
    intent = 'play';
    state.ayahIndex = index;
    state.status = 'loading';
    state.note = '';
    state.elapsed = 0;
    state.duration = 0;
    paint();
    const blob = await fetchAyah(index, mine);
    if (mine !== token) return;
    if (!blob) {
        state.status = 'error';
        state.note = 'الشبكة مش جايبة الصوت دلوقتي. جرّب تاني، أو اختار قارئ تاني.';
        paint();
        return;
    }
    try {
        await playBlob(blob);
        if (mine !== token) return;
        state.status = 'playing';
        paint();
        prefetch(index + 1);
        prefetch(index + 2);
    } catch {
        if (mine !== token) return;
        state.status = 'error';
        state.note = 'المتصفح منع التشغيل. دوس «تشغيل» تاني.';
        paint();
    }
}

async function startFull(index = 0) {
    const mine = ++token;
    intent = 'play';
    state.status = 'loading';
    state.note = '';
    state.elapsed = 0;
    state.duration = 0;
    paint();
    const sources = reciter().full;
    if (index >= sources.length) {
        state.status = 'error';
        state.note = 'مصادر الصوت مش راضية تشتغل. جرّب تاني بعد شوية.';
        paint();
        return;
    }
    fullIndex = index;
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
    audio.src = sources[index].url(state.surahN);
    state.source = sources[index].label;
    paint();
    try {
        await audio.play();
        if (mine !== token) return;
        state.status = 'playing';
        paint();
    } catch {
        if (mine !== token) return;
        startFull(index + 1);
    }
}

async function startOffline() {
    token += 1;
    intent = 'play';
    state.status = 'loading';
    state.note = '';
    state.elapsed = 0;
    state.duration = 0;
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
    audio.src = offlineUrl(reciter().id, state.surahN);
    state.source = 'محفوظة جوه التطبيق';
    paint();
    try {
        await audio.play();
        state.status = 'playing';
        paint();
    } catch {
        state.status = 'error';
        state.note = 'المتصفح منع التشغيل. دوس «تشغيل» تاني.';
        paint();
    }
}

function toggle() {
    if (!available(reciter(), state.surahN)) return;
    if (state.status === 'playing') {
        intent = 'pause';
        audio.pause();
        state.status = 'paused';
        paint();
        return;
    }
    if (state.status === 'paused' && audio.src) {
        intent = 'play';
        audio.play().then(() => { state.status = 'playing'; paint(); }).catch(() => { state.status = 'error'; paint(); });
        return;
    }
    if (isOffline()) { startOffline(); return; }
    if (ayahMode()) { startAyah(state.ayahIndex); return; }
    startFull(0);
}

audio.addEventListener('timeupdate', () => {
    state.elapsed = audio.currentTime;
    if (Number.isFinite(audio.duration)) state.duration = audio.duration;
    paint();
});

audio.addEventListener('loadedmetadata', () => {
    state.elapsed = 0;
    if (Number.isFinite(audio.duration)) state.duration = audio.duration;
    paint();
});

audio.addEventListener('play', () => { state.status = 'playing'; paint(); });

audio.addEventListener('pause', () => {
    if (intent === 'pause') {
        state.status = 'paused';
        paint();
    }
});

audio.addEventListener('ended', () => {
    state.listened += Number.isFinite(state.duration) ? state.duration : 0;
    if (ayahMode() && state.ayahIndex + 1 < total()) { startAyah(state.ayahIndex + 1); return; }
    intent = 'pause';
    state.status = 'idle';
    state.note = 'خلصت السورة.';
    paint();
});

audio.addEventListener('error', () => {
    if (isOffline()) {
        state.status = 'error';
        state.note = 'الملف المحفوظ مش راضي يتشغّل. جرّب سورة تانية.';
        paint();
        return;
    }
    if (!ayahMode()) startFull(fullIndex + 1);
});

export function stopAudio() {
    if (!document.getElementById('quran-status')) {
        token += 1;
        intent = 'pause';
        audio.pause();
    }
}

export function renderQuran() {
    const current = reciter();
    const chosen = surah();
    const playable = available(current, chosen.n);
    const view = document.getElementById('view');
    view.innerHTML = `
        <h2 class="group">القارئ</h2>
        <div class="pray-chips">
            ${RECITERS.map((entry) => `<button type="button" class="chip${entry.id === current.id ? ' is-on' : ''}" data-reciter="${entry.id}">${entry.name}</button>`).join('')}
        </div>
        <div class="pray-player-block">
            <div class="pray-now">
                <div class="pray-now-text">
                    <span class="pray-now-label" id="quran-status">${label()}</span>
                    <span class="pray-now-name">${chosen.name} — ${current.name}</span>
                    <span class="pray-now-source" id="quran-source">المصدر: ${state.source || '—'}</span>
                </div>
                <button type="button" class="btn" id="quran-play">${state.status === 'playing' ? 'إيقاف' : 'تشغيل'}</button>
            </div>
            <div class="pray-bar"><span id="quran-bar" style="width:0%"></span></div>
            <div class="pray-bar-meta">
                <span id="quran-time" dir="ltr">0:00 / 0:00</span>
                <span id="quran-ayah">${ayahMode() ? `آية 1 من ${total()}` : 'السورة كاملة'}</span>
            </div>
            <p class="caption" id="quran-note" hidden></p>
            <div class="pray-actions"><button type="button" class="btn ghost" id="quran-retry" hidden>جرّب تاني</button></div>
        </div>
        ${playable ? '' : `<p class="caption">السورة دي مش متاحة بصوت ${current.name} لحد دلوقتي. اختار سورة تانية أو قارئ تاني.</p>`}
        <p class="caption">${ayahMode() ? 'بتتشغّل آية آية عشان تبدأ بسرعة على الشبكة الضعيفة.' : isOffline() ? 'السورة دي محفوظة جوه التطبيق وبتشتغل من غير نت.' : 'السورة دي بتتشغّل كاملة من النت، فمحتاجة شبكة أحسن شوية.'}</p>
        <div class="pray-chips">
            ${SHORT_SURAHS.map((entry) => `<button type="button" class="chip${entry === chosen.n ? ' is-on' : ''}" data-surah="${entry}">${SURAHS[entry - 1].name}</button>`).join('')}
        </div>
        <h2 class="group">كل السور</h2>
        <p class="body">دوس على أي سورة تسمعها. السور القصيرة محفوظة، والباقي بيتشغّل من النت وقت السماع بس.</p>
        <div class="pray-surah-grid">
            ${SURAHS.map((entry) => `<button type="button" class="pray-surah-cell${entry.n === chosen.n ? ' is-picked' : ''}" data-surah="${entry.n}"${available(current, entry.n) ? '' : ' disabled'}>
                <span class="pray-cell-num">${entry.n}</span><span class="pray-cell-name">${entry.name}</span>
            </button>`).join('')}
        </div>
        <p class="caption">التسجيلات من mp3quran وeveryayah وalquran.cloud.</p>
    `;

    document.getElementById('quran-play').addEventListener('click', toggle);
    document.getElementById('quran-retry').addEventListener('click', () => { state.note = ''; toggle(); });

    view.querySelectorAll('[data-reciter]').forEach((button) => {
        button.addEventListener('click', () => {
            reset();
            state.reciterId = button.dataset.reciter;
            store.set('reciter', state.reciterId);
            renderQuran();
        });
    });

    view.querySelectorAll('[data-surah]').forEach((button) => {
        button.addEventListener('click', () => {
            reset();
            state.surahN = Number(button.dataset.surah);
            store.set('surah', state.surahN);
            renderQuran();
        });
    });

    paint();
}
