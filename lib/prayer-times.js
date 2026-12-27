const DEG = Math.PI / 180;
const dsin = (d) => Math.sin(d * DEG);
const dcos = (d) => Math.cos(d * DEG);
const dtan = (d) => Math.tan(d * DEG);
const darcsin = (x) => Math.asin(x) / DEG;
const darccos = (x) => Math.acos(x) / DEG;
const darctan2 = (y, x) => Math.atan2(y, x) / DEG;
const darccot = (x) => Math.atan(1 / x) / DEG;
const fixAngle = (a) => ((a % 360) + 360) % 360;
const fixHour = (a) => ((a % 24) + 24) % 24;
const julian = (year, month, day) => {
    if (month <= 2) {
        year -= 1;
        month += 12;
    }
    const A = Math.floor(year / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
};
const sunPosition = (jd) => {
    const D = jd - 2451545.0;
    const g = fixAngle(357.529 + 0.98560028 * D);
    const q = fixAngle(280.459 + 0.98564736 * D);
    const L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
    const e = 23.439 - 0.00000036 * D;
    const RA = fixHour(darctan2(dcos(e) * dsin(L), dcos(L)) / 15);
    return { decl: darcsin(dsin(e) * dsin(L)), eqt: q / 15 - RA };
};
// Egyptian General Authority of Survey: Fajr 19.5 degrees, Isha 17.5 degrees.
const FAJR_ANGLE = 19.5;
const ISHA_ANGLE = 17.5;
/** طريقة الحساب المعتمدة في التطبيق — بتظهر في الشاشة عشان تفضل واضحة. */
export const METHOD = {
    name: 'الهيئة المصرية العامة للمساحة',
    fajrAngle: FAJR_ANGLE,
    ishaAngle: ISHA_ANGLE,
    asr: 'الشافعي',
};
const prayerHours = (year, month, day, lat, lng) => {
    const jd = julian(year, month, day) - lng / (15 * 24);
    const midDay = (t) => fixHour(12 - sunPosition(jd + t).eqt);
    const angleTime = (angle, t, beforeNoon) => {
        const { decl } = sunPosition(jd + t);
        const ratio = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
        if (ratio > 1 || ratio < -1)
            return NaN;
        const span = darccos(ratio) / 15;
        return midDay(t) + (beforeNoon ? -span : span);
    };
    const asrTime = (t) => {
        const { decl } = sunPosition(jd + t);
        return angleTime(-darccot(1 + dtan(Math.abs(lat - decl))), t, false);
    };
    const raw = {
        fajr: angleTime(FAJR_ANGLE, 5 / 24, true),
        sunrise: angleTime(0.833, 6 / 24, true),
        dhuhr: midDay(12 / 24),
        asr: asrTime(13 / 24),
        maghrib: angleTime(0.833, 18 / 24, false),
        isha: angleTime(ISHA_ANGLE, 18 / 24, false),
    };
    const out = {};
    for (const key of Object.keys(raw))
        out[key] = fixHour(raw[key] - lng / 15);
    return out;
};
export const PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_LABELS = {
    fajr: 'الفجر',
    sunrise: 'الشروق',
    dhuhr: 'الظهر',
    asr: 'العصر',
    maghrib: 'المغرب',
    isha: 'العشاء',
};
/** Local calendar date (year, month 1-12, day) in the given IANA timezone. */
export const localParts = (date, timeZone = 'Africa/Cairo') => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const get = (type) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return { year: get('year'), month: get('month'), day: get('day') };
};
/** Prayer times as absolute instants for the given calendar date and place. */
export const prayerTimes = (year, month, day, lat, lng) => {
    const hours = prayerHours(year, month, day, lat, lng);
    const out = {};
    for (const key of PRAYER_KEYS) {
        const value = hours[key];
        if (!Number.isFinite(value)) {
            out[key] = null;
            continue;
        }
        out[key] = new Date(Date.UTC(year, month - 1, day, 0, Math.round(value * 60), 0));
    }
    return out;
};
export const timesFor = (date, city) => {
    const { year, month, day } = localParts(date);
    return prayerTimes(year, month, day, city.lat, city.lng);
};
// أوقات الصلاة بأرقام لاتينية (5:05 م) عن قصد: الأرقام العربية-الهندية ٥ و٠ بيتشابهوا
// في الحجم الصغير والناس بتقرا المغرب ٠:٠٠. باقي أرقام التطبيق فضلت عربية-هندية.
export const clockIn = (date, timeZone = 'Africa/Cairo') => date ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(date) : '—';
/** The prayer that comes next: today's remaining times, else tomorrow's fajr. */
export const nextPrayer = (now, city) => {
    const today = timesFor(now, city);
    for (const key of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
        const at = today[key];
        if (at && at.getTime() > now.getTime())
            return { key, at, tomorrow: false };
    }
    const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000);
    const next = timesFor(tomorrow, city);
    return { key: 'fajr', at: next.fajr, tomorrow: true };
};
