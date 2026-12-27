# صلاتي · Salahi

مواقيت الصلاة والأذكار والأدعية والقرآن في مكان واحد. تطبيق أندرويد وموقع، والاتنين شغالين من غير نت.

**تحميل التطبيق** — من صفحة [Releases](../../releases/latest) نزّل ملف التطبيق اللي آخره `.apk` وثبّته. أول مرة أندرويد هيطلب منك تسمح بتثبيت التطبيقات من مصدر غير معروف.

**الموقع:** https://hassmal536-svg.github.io/salahi/

## اللي جواه

- مواقيت الصلاة بطريقة الهيئة المصرية العامة للمساحة، مع عدّاد للصلاة الجاية
- عدّاد تنازلي لرمضان (أيام وساعات ودقايق)، وبيتحوّل لعدّاد للعيد أول ما رمضان يبدأ
- تتبّع الصلوات اليومية والسلسلة، وتنبيه قبل الأذان
- أذكار الصباح والمساء بعدّاد، وأدعية مكتوبة بدون فيديو
- القرآن: ١١٤ سورة، خمسة قرّاء، والسور القصيرة محفوظة على الجهاز
- القبلة، وأقرب المساجد
- قصص الصحابة
- أربعة أشكال للتطبيق: هادئ، ليلي، حديث، وتلقائي

## Android

The APK is a thin WebView shell around the same site. The web files, the short-surah audio, the adhan and the stories are bundled inside the app, so everything except the full Quran recitation stream works with no connection. Full recitations stream from mp3quran.net and everyayah.com, exactly as on the site.

- Package: `app.salahi`, minSdk 24, targetSdk 34
- The shell is one activity (`MainActivity.java`) that serves the bundled files to a WebView from `https://appassets.androidplatform.net/`, with range requests so audio seeking works
- Releases are signed with the project's release key; a new build installs over the old one

## بنية المشروع

| ملف | وظيفته |
| --- | --- |
| `index.html`, `styles.css`, `gold.css` | الهيكل والشكل |
| `app.js` | الشاشات والراوتر والتخزين المحلي |
| `player.js`, `lib/quran.js`, `reciters31.js` | مشغّل القرآن والقرّاء |
| `lib/prayer-times.js` | حساب المواقيت |
| `lib/content.js`, `lib/duas.js` | الأذكار والأدعية |
| `salahi-stories.js` | قصص الصحابة |
| `sw.js`, `manifest.webmanifest` | عمل الموقع أوفلاين وتثبيته كـPWA |
| `audio/` | الأذان والأدعية والسور القصيرة والقصص |

## المصادر

التلاوات والأدعية والأذكار ومصادرها وتراخيصها في [CREDITS.md](CREDITS.md).
