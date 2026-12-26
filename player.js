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
    document.getElementById('quran-time').textContent = `${mmss(Math.min(state.elapsed, state.duration || state.elapsed))} / ${mmss(state.duration)}`;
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

/* ---------- fetching ---------- */

const blobCache = new Map();
let token = 0;

async function fetchBlob(index, mine) {
    const key = `${reciter().id}-${state.surahN}-${index}`;
    if (blobCache.has(key)) return blobCache.get(key);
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
            if (blobCache.size > 8) blobCache.clear();
            blobCache.set(key, blob);
            state.source = source.label;
            return blob;
        } catch {
            if (mine !== token) return null;
        }
    }
    return null;
}

/* ---------- web audio: sample-exact ayah chaining ---------- */

const SILENCE = 0.008;      // amplitude below this counts as silence
const KEEP_TAIL = 0.04;     // keep 40ms of a natural tail
const KEEP_LEAD = 0.02;

let intent = 'pause';
let ctx = null;
let gain = null;
let chainTimer = null;
let schedule = [];
let scheduledEnd = 0;
let pausedAt = null;
const decoded = new Map();
const failed = new Set();

const decodeKey = (index) => `${reciter().id}-${state.surahN}-${index}`;

function ensureContext() {
    if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        ctx = new AudioCtx();
        gain = ctx.createGain();
        gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    return ctx;
}

// Find how much silence sits at each end of a decoded ayah, so it can be trimmed.
function trim(buffer) {
    let lead = 0;
    let tail = 0;
    const data = buffer.getChannelData(0);
    const step = 32;
    for (let i = 0; i < data.length; i += step) {
        if (Math.abs(data[i]) > SILENCE) { lead = i / buffer.sampleRate; break; }
    }
    for (let i = data.length - 1; i >= 0; i -= step) {
        if (Math.abs(data[i]) > SILENCE) { tail = (data.length - 1 - i) / buffer.sampleRate; break; }
    }
    return {
        offset: Math.max(0, lead - KEEP_LEAD),
        trimEnd: Math.max(0, tail - KEEP_TAIL),
    };
}

async function decodeAyah(index, mine) {
    const key = decodeKey(index);
    if (decoded.has(key)) return decoded.get(key);
    const blob = await fetchBlob(index, mine);
    if (!blob || mine !== token) return null;
    try {
        const arrayBuffer = await blob.arrayBuffer();
        const buffer = await ctx.decodeAudioData(arrayBuffer);
        if (decoded.size > 6) decoded.clear();
        decoded.set(key, buffer);
        return buffer;
    } catch {
        return null;
    }
}

function scheduleAyah(index, offset) {
    const buffer = decoded.get(decodeKey(index));
    if (!buffer) return false;
    const cut = trim(buffer);
    const skip = Math.min(buffer.duration - 0.01, cut.offset + Math.max(0, offset ?? 0));
    const playLength = Math.max(0.05, buffer.duration - skip - cut.trimEnd);
    const startAt = Math.max(ctx.currentTime + 0.03, scheduledEnd);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    try {
        source.start(startAt, skip, playLength);
    } catch {
        return false;
    }
    schedule.push({ index, start: startAt, end: startAt + playLength, source });
    scheduledEnd = startAt + playLength;
    return true;
}

function pumpChain(mine) {
    if (mine !== token) return;
    let nextIndex = schedule.length ? schedule[schedule.length - 1].index + 1 : state.ayahIndex;
    while (failed.has(nextIndex) && nextIndex < total()) nextIndex += 1;
    if (nextIndex >= total()) {
        const last = schedule[schedule.length - 1];
        const wait = Math.max(0, (last ? last.end : ctx.currentTime) - ctx.currentTime) * 1000 + 120;
        chainTimer = setTimeout(() => {
            if (mine !== token) return;
            if (!schedule.length) return;
            state.listened += schedule[schedule.length - 1].end - schedule[0].start;
            schedule = [];
            state.status = 'idle';
            state.note = 'خلصت السورة.';
            paint();
        }, wait);
        return;
    }
    if (scheduleAyah(nextIndex)) {
        if (nextIndex === 0) state.ayahIndex = 0;
        // keep two ayahs ready ahead of what is scheduled
        void decodeAyah(nextIndex + 1, mine);
        void decodeAyah(nextIndex + 2, mine);
        const last = schedule[schedule.length - 1];
        const delay = Math.max(0, (last.end - ctx.currentTime - 1.5) * 1000);
        chainTimer = setTimeout(() => pumpChain(mine), delay);
        return;
    }
    // not decoded yet: fetch it, then try again shortly
    void decodeAyah(nextIndex, mine).then((buffer) => {
        if (mine !== token) return;
        if (buffer) {
            scheduleAyah(nextIndex, null);
            void decodeAyah(nextIndex + 1, mine);
            void decodeAyah(nextIndex + 2, mine);
            const last = schedule[schedule.length - 1];
            chainTimer = setTimeout(() => pumpChain(mine), Math.max(0, (last.end - ctx.currentTime - 1.5) * 1000));
        } else {
            // a broken ayah must not stop the surah
            failed.add(nextIndex);
            state.ayahIndex = nextIndex + 1;
            state.note = 'آية مش راضية تتحمّل، بنكمل اللي بعدها.';
            paint();
            chainTimer = setTimeout(() => pumpChain(mine), 200);
        }
    });
}

function startChain(index, offset) {
    const mine = ++token;
    ensureContext();
    schedule = [];
    pausedAt = null;
    scheduledEnd = ctx.currentTime + 0.05;
    state.ayahIndex = index;
    state.status = 'playing';
    state.note = '';
    paint();
    if (!decoded.has(decodeKey(index))) {
        state.status = 'loading';
        paint();
        void decodeAyah(index, mine).then((buffer) => {
            if (mine !== token) return;
            if (!buffer) {
                state.status = 'error';
                state.note = 'الشبكة مش جايبة الصوت دلوقتي. جرّب تاني، أو اختار قارئ تاني.';
                paint();
                return;
            }
            state.status = 'playing';
            scheduledEnd = ctx.currentTime + 0.05;
            scheduleAyah(index, offset);
            pumpChain(mine);
            paint();
        });
        return;
    }
    scheduleAyah(index, offset);
    pumpChain(mine);
}

function pauseChain() {
    if (!ctx || !schedule.length) return;
    const now = ctx.currentTime;
    const current = schedule.find((entry) => now >= entry.start && now < entry.end) ?? schedule[0];
    pausedAt = { index: current.index, offset: Math.max(0, now - current.start) };
    schedule.forEach((entry) => { try { entry.source.stop(); } catch { /* already stopped */ } });
    schedule = [];
    clearTimeout(chainTimer);
}

function stopAll() {
    token += 1;
    intent = 'pause';
    clearTimeout(chainTimer);
    schedule.forEach((entry) => { try { entry.source.stop(); } catch { /* ignore */ } });
    schedule = [];
    pausedAt = null;
    audio.pause();
    state.status = 'idle';
}

/* ---------- single-file streaming (full surah / no per-ayah source) ---------- */

const audio = new Audio();
audio.preload = 'none';
let fullIndex = 0;
let blobUrl = null;

audio.addEventListener('timeupdate', () => {
    if (schedule.length) return;
    state.elapsed = audio.currentTime;
    if (Number.isFinite(audio.duration)) state.duration = audio.duration;
    paint();
});
audio.addEventListener('loadedmetadata', () => {
    state.elapsed = 0;
    if (Number.isFinite(audio.duration)) state.duration = audio.duration;
    paint();
});
audio.addEventListener('play', () => { if (!schedule.length) { state.status = 'playing'; paint(); } });
audio.addEventListener('pause', () => { if (intent === 'pause' && !schedule.length) { state.status = 'paused'; paint(); } });
audio.addEventListener('ended', () => {
    state.listened += Number.isFinite(state.duration) ? state.duration : 0;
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
    const mine = ++token;
    intent = 'play';
    state.status = 'loading';
    state.note = '';
    state.elapsed = 0;
    state.duration = 0;
    paint();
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

/* ---------- controls ---------- */

function toggle() {
    if (!available(reciter(), state.surahN)) return;
    if (state.status === 'playing') {
        if (schedule.length) { pauseChain(); } else { intent = 'pause'; audio.pause(); }
        state.status = 'paused';
        paint();
        return;
    }
    if (state.status === 'paused') {
        if (pausedAt) { startChain(pausedAt.index, pausedAt.offset); return; }
        intent = 'play';
        audio.play().then(() => { state.status = 'playing'; paint(); }).catch(() => { state.status = 'error'; paint(); });
        return;
    }
    if (isOffline()) { startOffline(); return; }
    if (ayahMode()) { startChain(state.ayahIndex, 0); return; }
    startFull(0);
}

// keep the displayed ayah and time in step with what is actually sounding
setInterval(() => {
    if (!schedule.length || !ctx) return;
    const now = ctx.currentTime;
    const current = schedule.find((entry) => now >= entry.start && now < entry.end) ?? schedule[schedule.length - 1];
    if (!current) return;
    state.ayahIndex = current.index;
    state.elapsed = Math.max(0, Math.min(now - current.start, current.end - current.start));
    state.duration = current.end - current.start;
    paint();
}, 250);

// small read-only diagnostic surface: lets the player's timing be checked from the console
window.__salahi = {
    schedule: () => schedule.map((entry) => ({ index: entry.index, start: +entry.start.toFixed(3), end: +entry.end.toFixed(3) })),
    now: () => (ctx ? +ctx.currentTime.toFixed(3) : 0),
    ayahTrim: (index) => {
        const buffer = decoded.get(decodeKey(index));
        return buffer ? { duration: +buffer.duration.toFixed(3), ...trim(buffer) } : null;
    },
};

export function stopAudio() {
    if (!document.getElementById('quran-status')) stopAll();
}

/* ---------- view ---------- */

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
        <p class="caption">${ayahMode() ? 'بتتشغّل آية آية متواصلة من غير فراغ، وبتتحمّل قبلها عشان تبدأ بسرعة على الشبكة الضعيفة.' : isOffline() ? 'السورة دي محفوظة جوه التطبيق وبتشتغل من غير نت.' : 'السورة دي بتتشغّل كاملة من النت، فمحتاجة شبكة أحسن شوية.'}</p>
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
            stopAll();
            state.reciterId = button.dataset.reciter;
            store.set('reciter', state.reciterId);
            decoded.clear();
            blobCache.clear();
            state.ayahIndex = 0;
            renderQuran();
        });
    });

    view.querySelectorAll('[data-surah]').forEach((button) => {
        button.addEventListener('click', () => {
            stopAll();
            state.surahN = Number(button.dataset.surah);
            store.set('surah', state.surahN);
            decoded.clear();
            blobCache.clear();
            state.ayahIndex = 0;
            renderQuran();
        });
    });

    paint();
}
