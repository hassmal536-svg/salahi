import { SURAHS, AYAH_COUNTS } from './lib/surahs.js';
import { RECITERS, SHORT_SURAHS, available } from './lib/quran.js';

const prefixes = new Map([
    ['mishary-alafasy', 'afasy'],
    ['muhammad-minshawi', 'minshawi'],
    ['maher-muaiqly', 'muaiqly'],
    ['yasser-dosari', 'dosari'],
    ['islam-sobhi', 'sobhi'],
]);
function read(key) {
    try { return JSON.parse(localStorage.getItem('salahi.' + key)); }
    catch { return null; }
}
function save(key, value) {
    try { localStorage.setItem('salahi.' + key, JSON.stringify(value)); }
    catch { /* Private browsing */ }
}
const saved = read('reciter') || 'afasy';
let reader = RECITERS.find(r => r.id === saved || prefixes.get(r.id) === saved) || RECITERS[0];
let number = Number(read('surah'));
if (!SURAHS.some(s => s.n === number)) number = 1;
const count = () => AYAH_COUNTS[number - 1];
const byId = id => document.getElementById('quran-' + id);
const audio = new Audio();
audio.preload = 'none';
const cache = new Map();
let ctx, active, paused;
let status = 'idle', note = '', source = '', verse = null;
let elapsed = 0, duration = 0, listened = 0;
let scrubbing = false;

function choices() {
    const list = [];
    const prefix = prefixes.get(reader.id);
    if (prefix && [1, 108, 112, 113, 114].includes(number)) {
        list.push({ label: 'محفوظة جوه التطبيق',
            url: () => 'audio/' + prefix + '-' + String(number).padStart(3, '0') + '.mp3' });
    }
    for (const item of reader.ayah) {
        // Only EveryAyah permits cross-origin fetch for decoding.
        if (item.id.startsWith('everyayah-')) list.push({ ...item, chain: true });
    }
    return list.concat(reader.full);
}

function time(seconds) {
    const t = Math.floor(seconds);
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
function paint() {
    if (!byId('status')) return;
    const part = verse === null ? 'السورة كاملة' : `آية ${verse + 1} من ${count()}`;
    byId('status').textContent = {
        idle: 'جاهز للتشغيل', paused: 'واقف — دوس تشغيل تكمّل',
        loading: verse === null ? 'بيحمّل السورة…' : `بيحمّل الآية ${verse + 1}…`,
        playing: verse === null ? 'بيتشغّل دلوقتي' : 'بيتشغّل — ' + part,
        error: 'التحميل اتقطع',
    }[status];
    byId('source').textContent = 'المصدر: ' + (source || '—') +
        (listened ? ' · اتسمع ' + time(listened) : '');
    byId('time').textContent = time(elapsed) + ' / ' + (duration ? time(duration) : '—');
    const bar = byId('bar');
    if (bar) bar.style.width = (duration ? Math.min(100, elapsed / duration * 100) : 0) + '%';
    const seek = byId('seek');
    if (seek) {
        const ratio = duration ? Math.min(1, elapsed / duration) : 0;
        if (!scrubbing) seek.value = String(Math.round(ratio * 1000));
        seek.style.setProperty('--p', (ratio * 100).toFixed(2) + '%');
        const chain = verse !== null;
        seek.disabled = !duration || chain;
        for (const id of ['back10', 'fwd10']) {
            const button = byId(id);
            if (button) button.disabled = !duration || chain;
        }
    }
    byId('ayah').textContent = part;
    byId('play').textContent = active ? 'إيقاف' : 'تشغيل';
    byId('note').textContent = note;
    byId('note').hidden = !note;
    byId('retry').hidden = status !== 'error';
}

// Prime the same media element for asynchronous fallback on Safari.
// 100 ms of unsigned 8-bit PCM silence, mono, 8000 Hz.
function primeMedia() {
    const wav = new Uint8Array(844).fill(128);
    wav.set([82,73,70,70,68,3,0,0,87,65,86,69,102,109,116,32,
        16,0,0,0,1,0,1,0,64,31,0,0,64,31,0,0,1,0,8,0,
        100,97,116,97,32,3,0,0]);
    audio.src = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...wav));
    audio.play()?.catch(() => {});
}
function unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
        if (!ctx || ctx.state === 'closed') ctx = new Context();
        ctx.resume()?.catch(() => {});
        const silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        silent.connect(ctx.destination);
        silent.start();
    } catch { ctx = null; }
}

function release(keepMedia = false) {
    const run = active;
    active = null;
    if (run) {
        clearInterval(run.timer);
        run.controller.abort();
        for (const [event, handler] of run.events) audio.removeEventListener(event, handler);
        for (const entry of run.queue) {
            try { entry.node.stop(); } catch { /* Already ended */ }
            entry.node.disconnect();
        }
    }
    audio.pause();
    if (!keepMedia) {
        audio.removeAttribute('src');
        audio.load();
    }
}
export function stopAudio() {
    release();
    paused = null;
    status = 'idle';
    source = note = '';
    verse = null;
    elapsed = duration = 0;
    cache.clear();
    paint();
}
function finish(run) {
    if (active !== run) return;
    release();
    status = 'idle';
    note = 'خلصت السورة.';
    paint();
}
function fail(run, reason = 'المصدر ده مش شغّال.') {
    if (active !== run) return;
    const restart = run.position > 0;
    release();
    if (run.index + 1 < run.list.length) {
        begin(run.list, run.index + 1, reason + ' بنجرّب مصدر تاني' +
            (restart ? ' من أول السورة عشان التوقيت بيختلف.' : '…'));
    } else {
        status = 'error';
        note = reason + ' مفيش مصدر تاني متاح. جرّب تاني أو اختار قارئ تاني.';
        paint();
    }
}

function progress(run, position) {
    if (position > run.position) {
        listened += position - run.position;
        run.position = position;
        run.last = performance.now();
        status = 'playing';
    }
}
function tick(run) {
    if (active !== run) return;
    if (run.item.chain) {
        const now = ctx.currentTime;
        while (run.queue.length && run.queue[0].end <= now) {
            const done = run.queue.shift();
            done.node.disconnect();
            run.completed += done.end - done.start;
            progress(run, run.completed);
            elapsed = duration = done.end - done.start;
            verse = done.index;
            if (done.index + 1 === count()) return finish(run);
        }
        const current = run.queue[0];
        if (current && now >= current.start) {
            verse = current.index;
            elapsed = current.offset + now - current.start;
            duration = current.offset + current.end - current.start;
            progress(run, run.completed + now - current.start);
        } else {
            status = 'loading';
            verse = current?.index ?? run.next;
            elapsed = current?.offset ?? run.offset;
            duration = 0;
        }
        fill(run);
    } else {
        elapsed = audio.currentTime || 0;
        duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        progress(run, elapsed);
        if (audio.ended) return finish(run);
    }
    if (performance.now() - run.last >= 6000) return fail(run, 'الصوت وقف ٦ ثواني.');
    paint();
}

function begin(list, index, message, resume = null, gesture = false) {
    const item = list[index];
    const run = {
        list, index, item, controller: new AbortController(), events: [], queue: [],
        next: resume?.verse ?? 0, offset: resume?.offset ?? 0,
        completed: 0, position: resume && !item.chain ? audio.currentTime : 0,
        last: performance.now(),
    };
    active = run;
    status = 'loading';
    source = item.label;
    note = message;
    verse = item.chain ? run.next : null;
    if (!resume) elapsed = duration = 0;
    paint();
    run.timer = setInterval(() => tick(run), 200);
    try {
        if (item.chain) {
            if (!ctx) return fail(run, 'تشغيل الآيات مش متاح هنا.');
            if (gesture) primeMedia();
            fill(run);
            return;
        }
        if (!resume) audio.src = item.url(number);
        function on(event, callback) {
            const handler = () => { if (active === run) callback(); };
            run.events.push([event, handler]);
            audio.addEventListener(event, handler);
        }
        on('error', () => { if (audio.error) fail(run); });
        // 'stalled' بيحصل كتير وقت القفز وإعادة التحميل، فمنقطعش عليه —
        // مراقب الـ٦ ثواني هو اللي بيحكم لو الصوت وقف فعلاً.
        on('stalled', () => { status = 'loading'; paint(); });
        on('waiting', () => { status = 'loading'; paint(); });
        on('ended', () => tick(run));
        on('loadedmetadata', () => tick(run));
        audio.play()?.catch(error => {
            fail(run, error.name === 'NotAllowedError'
                ? 'المتصفح منع التشغيل. دوس تشغيل تاني.' : 'الصوت مش راضي يشتغل.');
        });
    } catch { fail(run); }
}

function trim(buffer) {
    const data = buffer.getChannelData(0);
    let first = 0, last = data.length - 1;
    while (first <= last && Math.abs(data[first]) < 0.008) first++;
    if (first > last) throw new Error('Silent recording');
    while (last > first && Math.abs(data[last]) < 0.008) last--;
    return {
        offset: Math.max(0, first / buffer.sampleRate - 0.02),
        trimEnd: Math.max(0, (data.length - last - 1) / buffer.sampleRate - 0.04),
    };
}

// One request at a time, at most two verses ahead. The watchdog also
// covers a pending response body, decoder or suspended audio clock.
async function fill(run) {
    if (run.busy) return;
    run.busy = true;
    try {
        while (active === run && run.queue.length < 3 && run.next < count()) {
            const index = run.next;
            let clip = cache.get(index);
            if (!clip) {
                const response = await fetch(run.item.url(number, index), {
                    signal: run.controller.signal,
                });
                if (!response.ok) throw new Error(String(response.status));
                const bytes = await response.arrayBuffer();
                if (active !== run) return;
                const buffer = await new Promise((resolve, reject) =>
                    ctx.decodeAudioData(bytes, resolve, reject));
                if (active !== run) return;
                clip = { buffer, ...trim(buffer) };
                cache.set(index, clip);
                if (cache.size > 4) cache.delete(cache.keys().next().value);
            }
            const offset = run.offset;
            const skip = clip.offset + offset;
            const length = clip.buffer.duration - clip.trimEnd - skip;
            if (!(length > 0)) throw new Error('Invalid clip');
            const node = ctx.createBufferSource();
            node.buffer = clip.buffer;
            node.connect(ctx.destination);
            const previous = run.queue[run.queue.length - 1];
            const start = Math.max(ctx.currentTime + 0.015, previous?.end ?? 0);
            node.start(start, skip, length);
            run.queue.push({ index, node, offset, start, end: start + length });
            run.next++;
            run.offset = 0;
        }
    } catch {
        if (active === run) fail(run, 'تحميل الآية مش نافع.');
    } finally { run.busy = false; }
}

/** يقفز لنسبة من السورة — شغّال في وضع «السورة كاملة» بس. */
function seekToRatio(ratio) {
    if (!duration || verse !== null) return;
    const target = Math.max(0, Math.min(duration - 0.25, ratio * duration));
    try { audio.currentTime = target; } catch { /* بعض المصادر مش بتسمح */ }
    elapsed = target;
    // القفز مش تقدّم طبيعي: نظبط عدّاد الوقفة عشان مراقب الـ٦ ثواني ما يقطعش التشغيل،
    // ومنحسبش الثواني المتخطّية ضمن وقت السماع.
    if (active) {
        active.position = target;
        active.last = performance.now();
    }
    paint();
}

/** ±ثواني — نفس مسار الشريط. */
function skip(seconds) {
    if (!duration || verse !== null) return;
    seekToRatio(Math.max(0, Math.min(duration, elapsed + seconds)) / duration);
}

function toggle() {
    if (!available(reader, number)) return;
    if (active) {
        const run = active;
        tick(run);
        if (run !== active) {
            if (active) toggle();
            return;
        }
        paused = { list: run.list, index: run.index, verse, offset: elapsed };
        release(!run.item.chain);
        status = 'paused';
        note = '';
        paint();
        return;
    }
    const resume = paused;
    paused = null;
    const list = resume?.list ?? choices();
    if (list.some(item => item.chain)) unlock();
    begin(list, resume?.index ?? 0, '', resume, true);
}

window.__salahi = {
    schedule: () => (active?.queue ?? []).map(({ index, start, end }) =>
        ({ index, start: +start.toFixed(3), end: +end.toFixed(3) })),
    now: () => ctx ? +ctx.currentTime.toFixed(3) : 0,
    ayahTrim(index) {
        const clip = cache.get(index);
        return clip ? { duration: +clip.buffer.duration.toFixed(3),
            offset: clip.offset, trimEnd: clip.trimEnd } : null;
    },
};

export function renderQuran() {
    const view = document.getElementById('view');
    const chosen = SURAHS.find(s => s.n === number);
    const playable = available(reader, number);
    const first = choices()[0];
    const hint = !playable ? 'السورة دي مش متاحة بصوت القارئ ده. اختار سورة تانية أو قارئ تاني.'
        : first.chain ? 'بنحمّل الآيات ورا بعض، ولو التحميل وقف بنجرّب السورة كاملة.'
        : first === reader.full[0] ? 'السورة دي بتتشغّل كاملة من النت.'
        : 'فيه نسخة جوه التطبيق تشتغل من غير نت لو اتحفظت على جهازك.';
    const disabled = n => available(reader, n) ? '' : ' disabled';
    view.innerHTML = `
        <h2 class="group">القارئ</h2>
        <div class="pray-chips">
            ${RECITERS.map(r => `<button type="button" class="chip${r === reader ? ' is-on' : ''}" data-reciter="${r.id}">${r.name}</button>`).join('')}
        </div>
        <div class="pray-player-block">
            <div class="pray-now">
                <div class="pray-now-text">
                    <span class="pray-now-label" id="quran-status" aria-live="polite"></span>
                    <span class="pray-now-name">${chosen.name} — ${reader.name}</span>
                    <span class="pray-now-source" id="quran-source"></span>
                </div>
                <button type="button" class="btn" id="quran-play"${disabled(number)}>تشغيل</button>
            </div>
            <div class="pray-seek-row">
                <button type="button" class="skip" id="quran-back10" aria-label="ارجع ١٠ ثواني" title="ارجع ١٠ ثواني">−10</button>
                <input type="range" id="quran-seek" class="seek" min="0" max="1000" step="1" value="0" dir="rtl" aria-label="تقديم وتأخير السورة">
                <button type="button" class="skip" id="quran-fwd10" aria-label="قدّم ١٠ ثواني" title="قدّم ١٠ ثواني">+10</button>
            </div>
            <div class="pray-bar-meta">
                <span id="quran-time" dir="ltr"></span>
                <span id="quran-ayah"></span>
            </div>
            <p class="caption" id="quran-note" aria-live="polite" hidden></p>
            <div class="pray-actions"><button type="button" class="btn ghost" id="quran-retry" hidden>جرّب تاني</button></div>
        </div>
        <p class="caption">${hint}</p>
        <div class="pray-chips">
            ${SHORT_SURAHS.map(n => `<button type="button" class="chip${n === number ? ' is-on' : ''}" data-surah="${n}"${disabled(n)}>${SURAHS[n - 1].name}</button>`).join('')}
        </div>
        <h2 class="group">كل السور</h2>
        <p class="body">دوس على أي سورة عشان تسمعها. التشغيل من غير نت حسب القارئ والسورة.</p>
        <div class="pray-surah-grid">
            ${SURAHS.map(s => `<button type="button" class="pray-surah-cell${s.n === number ? ' is-picked' : ''}" data-surah="${s.n}"${disabled(s.n)}>
                <span class="pray-cell-num">${s.n}</span><span class="pray-cell-name">${s.name}</span>
            </button>`).join('')}
        </div>
        <p class="caption">التسجيلات من mp3quran وeveryayah وalquran.cloud.</p>
    `;
    byId('play').onclick = toggle;
    byId('retry').onclick = toggle;
    const seek = byId('seek');
    if (seek) {
        seek.addEventListener('input', () => {
            scrubbing = true;
            seek.style.setProperty('--p', (Number(seek.value) / 10).toFixed(2) + '%');
            if (duration) byId('time').textContent = time(Number(seek.value) / 1000 * duration) + ' / ' + time(duration);
        });
        const commit = () => {
            scrubbing = false;
            seekToRatio(Number(seek.value) / 1000);
        };
        seek.addEventListener('change', commit);
        seek.addEventListener('pointerup', commit);
        seek.addEventListener('touchend', commit);
    }
    if (byId('back10')) byId('back10').onclick = () => skip(-10);
    if (byId('fwd10')) byId('fwd10').onclick = () => skip(10);
    for (const button of view.querySelectorAll('[data-reciter]')) {
        button.onclick = () => {
            stopAudio();
            reader = RECITERS.find(r => r.id === button.dataset.reciter);
            save('reciter', reader.id);
            renderQuran();
        };
    }
    for (const button of view.querySelectorAll('[data-surah]')) {
        button.onclick = () => {
            stopAudio();
            number = Number(button.dataset.surah);
            save('surah', number);
            renderQuran();
            toggle();
        };
    }
    paint();
}
