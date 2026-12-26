import { FIRST_AYAH } from './surahs.js';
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
import { RECITER_CATALOG } from '../reciters31.js';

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
export const RECITERS = RECITER_CATALOG.map(function (entry) {
    return {
        id: entry.id,
        name: entry.name,
        ayah: AYAH_SOURCES[entry.id] || [],
        full: [
            { id: 'mp3quran-' + entry.id, label: 'mp3quran', url: function (surah) { return entry.server + pad3(surah) + '.mp3'; } },
        ].concat(EXTRA_FULL[entry.id] || []),
        missing: [],
    };
});

const LEGACY_RECITERS = [
    {
        id: 'afasy',
        name: 'مشاري العفاسي',
        ayah: [everyayah('Alafasy_64kbps'), islamicAyah(64, 'ar.alafasy')],
        full: [mp3quran('mishary-alafasy'), islamicSurah('ar.misharyrashidalafasy')],
        missing: [],
    },
    {
        id: 'minshawi',
        name: 'المنشاوي',
        ayah: [everyayah('Minshawy_Murattal_128kbps'), islamicAyah(128, 'ar.minshawi')],
        full: [mp3quran('muhammad-minshawi'), islamicSurah('ar.muhammadsiddiqalminshawimujawwad')],
        missing: [],
    },
    {
        id: 'muaiqly',
        name: 'ماهر المعيقلي',
        ayah: [everyayah('Maher_AlMuaiqly_64kbps'), islamicAyah(64, 'ar.mahermuaiqly')],
        full: [mp3quran('maher-muaiqly')],
        missing: [],
    },
    {
        id: 'dosari',
        name: 'ياسر الدوسري',
        ayah: [everyayah('Yasser_Ad-Dussary_128kbps')],
        full: [mp3quran('yasser-dosari'), islamicSurah('ar.yasseraldossari')],
        missing: [],
    },
    {
        id: 'sobhi',
        name: 'إسلام صبحي',
        ayah: [],
        full: [mp3quran('islam-sobhi')],
        missing: [37, 39, 40, 45, 65],
    },
];
export const SHORT_SURAHS = [1, 108, 112, 113, 114];
export const available = (reciter, surah) => !reciter.missing.includes(surah);
