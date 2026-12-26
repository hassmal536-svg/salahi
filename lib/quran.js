import { FIRST_AYAH } from './surahs.js';
import { RECITER_CATALOG } from './salahi-reciters.js';
const pad3 = (value) => String(value).padStart(3, '0');
const everyayah = (dir) => ({
    id: `everyayah-${dir}`,
    label: 'everyayah',
    url: (surah, ayahIndex) => `https://everyayah.com/data/${dir}/${pad3(surah)}${pad3(ayahIndex + 1)}.mp3`,
});
const islamicAyah = (bitrate, edition) => ({
    id: `islamic-${edition}-${bitrate}`,
    label: 'islamic.network',
    url: (surah, ayahIndex) => `https://cdn.islamic.network/quran/audio/${bitrate}/${edition}/${FIRST_AYAH[surah - 1] + ayahIndex}.mp3`,
});
const mp3quran = (slug) => ({
    id: `mp3quran-${slug}`,
    label: 'mp3quran',
    url: (surah) => `https://cdn.mp3quran.net/audio/${slug}/r1/${pad3(surah)}.mp3`,
});
const islamicSurah = (edition) => ({
    id: `islamic-surah-${edition}`,
    label: 'islamic.network',
    url: (surah) => `https://cdn.islamic.network/quran/audio-surah/128/${edition}/${surah}.mp3`,
});
const AYAH_SOURCES = {
    'mishary-alafasy': [everyayah('Alafasy_64kbps'), islamicAyah(64, 'ar.alafasy')],
    'muhammad-minshawi': [everyayah('Minshawy_Murattal_128kbps'), islamicAyah(128, 'ar.minshawi')],
    'maher-muaiqly': [everyayah('Maher_AlMuaiqly_64kbps'), islamicAyah(64, 'ar.mahermuaiqly')],
    'yasser-dosari': [everyayah('Yasser_Ad-Dussary_128kbps')],
};
const EXTRA_FULL = {
    'mishary-alafasy': [islamicSurah('ar.misharyrashidalafasy')],
    'muhammad-minshawi': [islamicSurah('ar.muhammadsiddiqalminshawimujawwad')],
    'yasser-dosari': [islamicSurah('ar.yasseraldossari')],
};
export const RECITERS = RECITER_CATALOG.map((entry) => ({
    id: entry.id,
    name: entry.name,
    ayah: AYAH_SOURCES[entry.id] || [],
    full: [
        { id: 'mp3quran-' + entry.id, label: 'mp3quran', url: (surah) => entry.server + pad3(surah) + '.mp3' },
        ...(EXTRA_FULL[entry.id] || []),
    ],
    missing: [],
}));
export const SHORT_SURAHS = [1, 108, 112, 113, 114];
export const available = (reciter, surah) => !reciter.missing.includes(surah);
