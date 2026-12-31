const matchListContainer = document.getElementById('match-list');
// وضعیت جستجوی هدر (پایین‌تر: بخش «جستجوی تیم و رقابت»)
let searchRaw = '';        // متن نوشته‌شده
let searchKey = '';        // متن نرمال‌شده
let searchLastSig = '';
const countdownBanner = document.getElementById('countdown-banner');
let allMatches = [];
let countdownInterval = null;
let currentCountdownMatchId = null;
let isHighlighting = false;

// --- توابع کمکی عمومی ---
function pad(n) {
    return String(n).padStart(2, '0');
}

function FA(n) {
    return Number(n).toLocaleString('fa-IR');
}

// تبدیل رشته رقم‌دار به ارقام فارسی با حفظ صفرهای ابتدایی (مثل ۰۱)
function faDigits(s) {
    return String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

function lsGet(key, fallback) {
    try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v;
    } catch (e) { return fallback; }
}

function lsSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
}

// --- توست (پیام کوتاه) ---
let toastTimer;
function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// --- جابه‌جایی بین صفحات (خانه / خبر / تنظیمات) ---
const pages = {
    home: document.getElementById('page-home'),
    news: document.getElementById('page-news'),
    settings: document.getElementById('page-settings')
};

function showTab(tab) {
    for (const k in pages) {
        if (pages[k]) pages[k].hidden = (k !== tab);
    }
    if (window.scrollY !== 0) window.scrollTo(0, 0);
    // تب فعلی روی body ثبت می‌شود (مثلاً خط زیر هدر فقط در صفحه‌ی اصلی پنهان است)
    document.body.dataset.tab = tab;
    saveTabInUrl(tab);
    // نوار روزها وقتی صفحه‌ی اصلی پنهان بوده نتوانسته وسط‌چین شود
    if (tab === 'home') requestAnimationFrame(() => { moveDayIndicator(false); scrollStripToSelected(false); });
    // بقیه‌ی بخش‌ها (مثل news.js) از عوض شدن تب باخبر می‌شوند
    document.dispatchEvent(new CustomEvent('footino:tab', { detail: { tab } }));
}

// --- ماندن در همان صفحه بعد از رفرش ---
// صفحه‌ی فعلی در آدرس نگه داشته می‌شود (مثل index.html#news)؛ صفحه‌ی اصلی بدون # است.
// از replaceState استفاده می‌شود تا دکمه‌ی برگشت مرورگر رفتار قبلی‌اش را حفظ کند.
function saveTabInUrl(tab) {
    const hash = tab === 'home' ? '' : '#' + tab;
    if (location.hash === hash) return;
    try {
        history.replaceState(history.state, '', location.pathname + location.search + hash);
    } catch (e) {}
}

// هنگام باز شدن سایت: اگر آدرس صفحه‌ای را مشخص کرده، همان صفحه نمایش داده می‌شود.
// این کار قبل از ساخته شدن نوبار انجام می‌شود تا نوبار از همان اول روی تب درست باشد.
(function restoreTabFromUrl() {
    const tab = location.hash.slice(1);
    if (!pages[tab] || tab === 'home') return;

    for (const k in pages) {
        if (pages[k]) pages[k].hidden = (k !== tab);
    }
    document.body.dataset.tab = tab;
    document.querySelectorAll('.lg-item').forEach(item => {
        if (item.dataset.tab === tab) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
})();

// --- ۱. توابع مربوط به تاریخ و زمان ---
function getDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function toDateStr(d) {
    return getDateString(d);
}

function getPersianDayName(dateStr) {
    const date = new Date(dateStr);
    const days = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'];
    return days[date.getDay()];
}

function getPersianDateLabel(dateStr) {
    const now = new Date();
    const todayStr = getDateString(now);

    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const tomorrowStr = getDateString(tomorrow);

    if (dateStr === todayStr) return `امروز : ${getPersianDayName(dateStr)}`;
    if (dateStr === tomorrowStr) return `فردا : ${getPersianDayName(dateStr)}`;
    return getPersianDayName(dateStr);
}

function getMatchDateTime(match) {
    return new Date(`${match.date}T${match.time}:00`);
}

function getMatchId(match) {
    return `${match.date}_${match.time}_${match.team1}_${match.team2}`;
}

function isMatchFuture(m) {
    return getMatchState(m) === 'upcoming';
}

function isMatchPast(m) {
    return getMatchState(m) === 'finished';
}

// --- لوگوی پیش‌فرض بر اساس تم فعلی ---
// تم تاریک  → assets/logo/no-image.png  (سفید)
// تم روشن   → assets/logo/no-image-black.png (سیاه)
function getDefaultLogo() {
    const theme = document.documentElement.getAttribute('data-theme');
    if (theme === 'light') {
        return 'assets/logo/no-image-black.png';
    }
    return 'assets/logo/no-image.png';
}

// --- آیا این مسیر یکی از لوگوهای پیش‌فرض است؟ ---
function isDefaultLogoImage(src) {
    if (!src) return false;
    return src.includes('no-image.png') || src.includes('no-image-black.png');
}

// --- لوگوی مناسب برای هر تیم ---
function getTeamLogo(logoPath) {
    if (isDefaultLogoImage(logoPath)) {
        return getDefaultLogo();
    }
    return logoPath;
}

// --- رنگ تیم‌ها برای گرادیان کارت‌های روز بازی ---
const TEAM_COLORS = {
    'آرسنال': '#EF0107',
    'منچستر یونایتد': '#DA291C',
    'لیورپول': '#C8102E',
    'منچستر سیتی': '#6CABDD',
    'چلسی': '#034694',
    'تاتنهام': '#132257',
    'لیدز یونایتد': '#F2C300',
    'برایتون': '#0057B8',
    'کریستال پالاس': '#1B458F',
    'ناتینگهام فارست': '#DD0000',
    'نیوکاسل': '#241F20',
    'برنتفورد': '#E30613',
    'ساندرلند': '#EB172B',
    'رئال مادرید': '#f5f5f5',
    'بارسلونا': '#A50044',
    'اتلتیکو مادرید': '#CB3524',
    'سویا': '#D4001A',
    'رئال سوسیداد': '#0067B1',
    'مالاگا': '#0099D8',
    'یوونتوس': '#f2f2f2',
    'میلان': '#E4161C',
    'اینتر': '#0068A8',
    'اینتر میلان': '#0068A8',
    'ناپولی': '#12A0D7',
    'لاتزیو': '#87D8F7',
    'آتالانتا': '#1E71B8',
    'رم': '#8E1F2F',
    'فیورنتینا': '#4A288E',
    'جنوا': '#AD1919',
    'بایرن مونیخ': '#DC052D',
    'دورتموند': '#FDE100',
    'بایر لورکوزن': '#E32221',
    'فرایبورگ': '#1a1a1a',
    'لایپزیش': '#DD0741',
    'هرتا برلین': '#005CA9',
    'النصر': '#F9DE00',
    'الهلال': '#0C4EA2',
    'الخلود': '#F39C12',
    'الحزم': '#1E8449'
};

const TEAM_COLOR_FALLBACK = '#666666';
const LOGO_COLOR_KEY = 'footino-logo-colors-v1';
let logoColorCache = {};
try { logoColorCache = JSON.parse(localStorage.getItem(LOGO_COLOR_KEY) || '{}') || {}; } catch (e) { logoColorCache = {}; }
const logoColorPending = {};

// رنگ تیم: اول رنگ دستی بالا، بعد رنگی که از خود لوگو استخراج شده
function getTeamColor(name, logo) {
    if (TEAM_COLORS[name]) return TEAM_COLORS[name];
    if (logo && !isDefaultLogoImage(logo) && logoColorCache[logo]) return logoColorCache[logo];
    return TEAM_COLOR_FALLBACK;
}

function hasKnownTeamColor(name, logo) {
    return !!(TEAM_COLORS[name] || (logo && logoColorCache[logo]));
}

// استخراج رنگ غالب لوگو با canvas (لوگوهای محلی و CDN فوتبالی هر دو اجازه CORS دارند)
function extractLogoColor(src) {
    if (!src || isDefaultLogoImage(src)) return Promise.resolve(null);
    if (logoColorCache[src]) return Promise.resolve(logoColorCache[src]);
    if (logoColorPending[src]) return logoColorPending[src];

    logoColorPending[src] = new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        const done = color => {
            delete logoColorPending[src];
            if (color) {
                logoColorCache[src] = color;
                try { localStorage.setItem(LOGO_COLOR_KEY, JSON.stringify(logoColorCache)); } catch (e) {}
            }
            resolve(color);
        };
        img.onload = () => done(colorFromImage(img));
        img.onerror = () => done(null);
        img.src = src;
    });
    return logoColorPending[src];
}

// برای کارت‌هایی که رنگ تیمشان هنوز معلوم نیست، رنگ را از لوگو بگیر و روی کارت اعمال کن
// رنگ غالب از یک تصویر لودشده (تصویر باید CORS-تمیز باشد)
function colorFromImage(img) {
    try {
        const S = 32;
        const cv = document.createElement('canvas');
        cv.width = S; cv.height = S;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, S, S);
        const px = ctx.getImageData(0, 0, S, S).data;
        // دسته‌بندی رنگ‌ها؛ پیکسل‌های پررنگ‌تر وزن بیشتری دارند
        const buckets = {};
        let gr = 0, gg = 0, gb = 0, gn = 0;
        for (let i = 0; i < px.length; i += 4) {
            const a = px[i + 3];
            if (a < 128) continue;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            gr += r; gg += g; gb += b; gn++;
            if (sat < 0.28 || max < 40) continue;
            const key = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
            const w = 1 + sat * 2;
            const bk = buckets[key] || (buckets[key] = { r: 0, g: 0, b: 0, n: 0, w: 0 });
            bk.r += r; bk.g += g; bk.b += b; bk.n++; bk.w += w;
        }
        let best = null;
        for (const k in buckets) if (!best || buckets[k].w > best.w) best = buckets[k];
        const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
        if (best && best.n >= Math.max(6, gn * 0.04)) return hex(best.r / best.n, best.g / best.n, best.b / best.n);
        if (gn > 0) return hex(gr / gn, gg / gn, gb / gn); // لوگوی تقریباً بی‌رنگ
        return null;
    } catch (e) {
        return null;
    }
}

function saveLogoColor(keys, color) {
    if (!color) return;
    keys.forEach(k => { if (k && !isDefaultLogoImage(k)) logoColorCache[k] = color; });
    try { localStorage.setItem(LOGO_COLOR_KEY, JSON.stringify(logoColorCache)); } catch (e) {}
}

// وقتی لوگوی خود کارت لود شد، رنگش از همان تصویر گرفته می‌شود (بدون درخواست دوم).
// اگر لوگوی پروژه نبود و لوگوی فوتبالی جایش آمد، رنگ از لوگوی جایگزین گرفته می‌شود.
function handleLogoLoad(img) {
    if (!img || isDefaultLogoImage(img.currentSrc || img.src)) return;
    const card = img.closest('.match-card, .md-hero-card');
    if (!card) return;
    let n;
    if (card.classList.contains('match-card')) n = img.closest('.team.home') ? '1' : '2';
    else n = [...card.querySelectorAll('.md-hero-logo')].indexOf(img) === 0 ? '1' : '2';
    const key = card.dataset['logo' + n];
    if (!key) return; // رنگ این تیم از قبل معلوم است
    const src = img.currentSrc || img.src;
    const color = logoColorCache[key] || logoColorCache[src] || colorFromImage(img);
    if (!color) return;
    if (!logoColorCache[key] || !logoColorCache[src]) saveLogoColor([key, src], color);
    card.style.setProperty('--c' + n, color);
}
window.handleLogoLoad = handleLogoLoad;
const LOGO_ONLOAD = 'handleLogoLoad(this)';

function applyLogoColors(root) {
    if (!root) return;
    root.querySelectorAll('[data-logo1], [data-logo2]').forEach(el => {
        [['1', el.dataset.logo1], ['2', el.dataset.logo2]].forEach(([n, src]) => {
            if (!src) return;
            const color = logoColorCache[src];
            if (color) el.style.setProperty('--c' + n, color);
        });
    });
}

/* =====================================================
   اتصال به فوتبالی (footballi.net) — نتایج زنده و برنامه خودکار
   ===================================================== */
const FB_API = 'https://api.footballi.net/api/v2/match/tab/';
const FB_RANGE_BEFORE = 3;          // چند روز قبل از امروز دریافت شود (برای نتایج صفحه روز بازی)
const FB_RANGE_AFTER = 4;           // امروز + ۳ روز بعد (+۱ روز حاشیه برای اختلاف ساعت)
const FB_LIVE_POLL_MS = 25 * 1000;  // نتایج زنده: هر ۲۵ ثانیه، فقط وقتی بازی در جریان است
const FB_TODAY_TTL_MS = 15 * 60 * 1000;   // برنامه‌ی امروز (بدون بازی زنده) هر ۱۵ دقیقه
const FB_FUTURE_TTL_MS = 3 * 60 * 60 * 1000; // روزهای آینده هر ۳ ساعت (تغییر ساعت/تعویق/بازی جدید)
const FB_PAST_RETRY_MS = 10 * 60 * 1000;  // روز گذشته فقط اگر بازی ناتمامی در آن مانده باشد
const FB_FETCH_TIMEOUT_MS = 15000;
const LIVE_FALLBACK_MS = 130 * 60 * 1000;   // اگر داده فوتبالی نبود: رفتار قبلی سایت
const LIVE_MAX_MS = 5 * 60 * 60 * 1000;     // سقف ایمنی: بعد از ۵ ساعت حتماً پایان‌یافته
const HOME_KEEP_FINISHED_MS = 12 * 60 * 60 * 1000; // بازی تمام‌شده‌ی دیروز تا ۱۲ ساعت بعد از شروع در خانه می‌ماند

// [نام فارسی در سایت ما, مسیر لوگو, شناسه‌های تیم در فوتبالی, (اختیاری) نام‌های انگلیسی جایگزین]
const SUPPORTED_TEAMS = [
    ["آرسنال", "assets/logo/premier-league/arsenal.png", [591]],
    ["استون ویلا", "assets/logo/premier-league/aston-villa.png", [586]],
    ["بورنموث", "assets/logo/premier-league/bournemouth.png", [691]],
    ["برنتفورد", "assets/logo/premier-league/brentford.png", [684]],
    ["برایتون", "assets/logo/premier-league/brighton-&-hove-albion.png", [686]],
    ["چلسی", "assets/logo/premier-league/chelsea.png", [598]],
    ["کاونتری سیتی", "assets/logo/premier-league/coventry-city.png", [5584]],
    ["کریستال پالاس", "assets/logo/premier-league/crystal-palace.png", [592]],
    ["اورتون", "assets/logo/premier-league/everton.png", [582]],
    ["فولام", "assets/logo/premier-league/fulham.png", [703]],
    ["هال سیتی", "assets/logo/premier-league/hull-city.png", [584]],
    ["ایپسویچ تاون", "assets/logo/premier-league/ipswich-town.png", [702]],
    ["لیدز یونایتد", "assets/logo/premier-league/leeds-united.png", [695]],
    ["لیورپول", "assets/logo/premier-league/liverpool.png", [593]],
    ["منچستر سیتی", "assets/logo/premier-league/manchester-city.png", [596]],
    ["منچستر یونایتد", "assets/logo/premier-league/manchester-united.png", [579]],
    ["نیوکاسل", "assets/logo/premier-league/newcastle-united.png", [595]],
    ["ناتینگهام فارست", "assets/logo/premier-league/nottingham-forest.png", [696]],
    ["ساندرلند", "assets/logo/premier-league/sunderland.png", [588]],
    ["تاتنهام", "assets/logo/premier-league/tottenham-hotspur.png", [590]],
    ["آلاوس", "assets/logo/laliga/alaves.png", [839]],
    ["اتلتیک بیلبائو", "assets/logo/laliga/athletic-bilbao.png", [652]],
    ["اتلتیکو مادرید", "assets/logo/laliga/atletico-madrid.png", [661]],
    ["بارسلونا", "assets/logo/laliga/barcelona.png", [669]],
    ["سلتاویگو", "assets/logo/laliga/celta-vigo.png", [866]],
    ["دپورتیوو لاکرونیا", "assets/logo/laliga/deportivo-a-coruna.png", [868]],
    ["الچه", "assets/logo/laliga/elche.png", [867]],
    ["اسپانیول", "assets/logo/laliga/espanyol.png", [865]],
    ["ختافه", "assets/logo/laliga/getafe.png", [877]],
    ["لوانته", "assets/logo/laliga/levante.png", [876]],
    ["مالاگا", "assets/logo/laliga/malaga.png", [869]],
    ["اوساسونا", "assets/logo/laliga/osasuna.png", [840]],
    ["راسینگ سانتاندر", "assets/logo/laliga/racing-santander.png", [7755]],
    ["رایو وایکانو", "assets/logo/laliga/rayo-vallecano.png", [874]],
    ["رئال بتیس", "assets/logo/laliga/real-betis.png", [843]],
    ["رئال مادرید", "assets/logo/laliga/real-madrid.png", [662]],
    ["رئال سوسیداد", "assets/logo/laliga/real-sociedad.png", [873]],
    ["سویا", "assets/logo/laliga/sevilla.png", [864]],
    ["والنسیا", "assets/logo/laliga/valencia.png", [875]],
    ["ویارئال", "assets/logo/laliga/villarreal.png", [872]],
    ["آتالانتا", "assets/logo/serie-a/atalanta.png", [739]],
    ["بولونیا", "assets/logo/serie-a/bologna.png", [1291]],
    ["کالیاری", "assets/logo/serie-a/cagliari.png", [748]],
    ["کومو", "assets/logo/serie-a/como.png", [2190]],
    ["فیورنتینا", "assets/logo/serie-a/fiorentina.png", [738]],
    ["فروزینونه", "assets/logo/serie-a/frosinone.png", [1296]],
    ["جنوا", "assets/logo/serie-a/genoa.png", [744]],
    ["اینتر میلان", "assets/logo/serie-a/inter.png", [750]],
    ["یوونتوس", "assets/logo/serie-a/juventus.png", [658]],
    ["لاتزیو", "assets/logo/serie-a/lazio.png", [737]],
    ["لچه", "assets/logo/serie-a/lecce.png", [4280]],
    ["میلان", "assets/logo/serie-a/milan.png", [736]],
    ["مونتزا", "assets/logo/serie-a/monza.png", [2669]],
    ["ناپولی", "assets/logo/serie-a/napoli.png", [651]],
    ["پارما", "assets/logo/serie-a/parma.png", [742]],
    ["رم", "assets/logo/serie-a/roma.png", [666]],
    ["ساسولو", "assets/logo/serie-a/sassuolo.png", [747]],
    ["تورینو", "assets/logo/serie-a/torino.png", [749]],
    ["اودینزه", "assets/logo/serie-a/udinese.png", [751]],
    ["ونتزیا", "assets/logo/serie-a/venezia.png", [4087]],
    ["آگزبورگ", "assets/logo/bundesliga/augsburg.png", [713]],
    ["بایرن مونیخ", "assets/logo/bundesliga/bayern-munich.png", [670]],
    ["دورتموند", "assets/logo/bundesliga/dortmund.png", [655]],
    ["آینتراخت فرانکفورت", "assets/logo/bundesliga/eintracht-frankfurt.png", [707]],
    ["الفرسبرگ", "assets/logo/bundesliga/elversberg.png", [1930]],
    ["فرایبورگ", "assets/logo/bundesliga/freiburg.png", [708]],
    ["هامبورگ", "assets/logo/bundesliga/hamburger-sv.png", [715]],
    ["هوفنهایم", "assets/logo/bundesliga/hoffenheim.png", [712]],
    ["کلن", "assets/logo/bundesliga/koln.png", [714]],
    ["بایر لورکوزن", "assets/logo/bundesliga/leverkusen.png", [650]],
    ["ماینتس", "assets/logo/bundesliga/mainz-05.png", [717]],
    ["مونشن گلادباخ", "assets/logo/bundesliga/monchengladbach.png", [718]],
    ["پادربورن", "assets/logo/bundesliga/paderborn.png", [716]],
    ["آر بی لایپزیگ", "assets/logo/bundesliga/rb-leipzig.png", [1570]],
    ["شالکه", "assets/logo/bundesliga/schalke-04.png", [671]],
    ["اشتوتگارت", "assets/logo/bundesliga/stuttgart.png", [719]],
    ["یونیون برلین", "assets/logo/bundesliga/union-berlin.png", [1648]],
    ["وردر برمن", "assets/logo/bundesliga/werder-bremen.png", [711]],
    ["آنژه", "assets/logo/ligue-1/angers.png", [1692]],
    ["اکسر", "assets/logo/ligue-1/auxerre.png", [1399]],
    ["برست", "assets/logo/ligue-1/brest.png", [1697]],
    ["لو اور", "assets/logo/ligue-1/le-havre.png", [1582]],
    ["لو مان", "assets/logo/ligue-1/le-mans.png", [5871]],
    ["لانس", "assets/logo/ligue-1/lens.png", [764]],
    ["لیل", "assets/logo/ligue-1/lille.png", [644]],
    ["لوریان", "assets/logo/ligue-1/lorient.png", [769]],
    ["لیون", "assets/logo/ligue-1/lyon.png", [767]],
    ["مارسی", "assets/logo/ligue-1/marseille.png", [755]],
    ["موناکو", "assets/logo/ligue-1/monaco.png", [659]],
    ["نیس", "assets/logo/ligue-1/nice.png", [765]],
    ["پاریس اف‌سی", "assets/logo/ligue-1/paris-fc.png", [22637]],
    ["پاریس سن ژرمن", "assets/logo/ligue-1/psg.png", [665]],
    ["رن", "assets/logo/ligue-1/rennes.png", [768]],
    ["استراسبورگ", "assets/logo/ligue-1/strasbourg.png", [2125]],
    ["تولوز", "assets/logo/ligue-1/toulouse.png", [766]],
    ["تروا", "assets/logo/ligue-1/troyes.png", [1802]],
    ["ابها", "assets/logo/saudi-pro-league/abha.png", [11123]],
    ["الاهلی عربستان", "assets/logo/saudi-pro-league/al-ahli.png", [4712]],
    ["الدریه", "assets/logo/saudi-pro-league/al-diriyah.png", [19614]],
    ["الاتفاق", "assets/logo/saudi-pro-league/al-ettifaq.png", [7664]],
    ["الفیصلی", "assets/logo/saudi-pro-league/al-faisaly.png", [3204]],
    ["الفتح", "assets/logo/saudi-pro-league/al-fateh.png", [971]],
    ["الفیحا", "assets/logo/saudi-pro-league/al-fayha.png", [11142]],
    ["الحزم", "assets/logo/saudi-pro-league/al-hazem.png", [11134]],
    ["الهلال", "assets/logo/saudi-pro-league/al-hilal.png", [958]],
    ["الاتحاد عربستان", "assets/logo/saudi-pro-league/al-ittihad.png", [963]],
    ["الخلیج", "assets/logo/saudi-pro-league/al-khaleej.png", [10977]],
    ["الخلود", "assets/logo/saudi-pro-league/al-kholood.png", [22095]],
    ["النصر", "assets/logo/saudi-pro-league/al-nassr.png", [944]],
    ["القادسیه", "assets/logo/saudi-pro-league/al-qadsiah.png", [7829]],
    ["الریاض", "assets/logo/saudi-pro-league/al-riyadh.png", [21872]],
    ["الشباب", "assets/logo/saudi-pro-league/al-shabab.png", [945]],
    ["التعاون", "assets/logo/saudi-pro-league/al-taawoun.png", [4667]],
    ["نیوم", "assets/logo/saudi-pro-league/neom.png", [27508]],
    ["آتلانتا یونایتد", "assets/logo/mls/atlanta-united.png", [], ["Atlanta United", "Atlanta United FC"]],
    ["آستین اف‌سی", "assets/logo/mls/austins-fc.png", [], ["Austin FC", "Austin"]],
    ["سی‌اف مونترال", "assets/logo/mls/cf-montreal.png", [], ["CF Montreal", "CF Montréal", "Montreal", "Montreal Impact"]],
    ["شارلوت اف‌سی", "assets/logo/mls/charlotte-fc.png", [], ["Charlotte FC", "Charlotte"]],
    ["شیکاگو فایر", "assets/logo/mls/chicago-fire-fc.png", [], ["Chicago Fire", "Chicago Fire FC"]],
    ["کلرادو رپیدز", "assets/logo/mls/colorado-rapids.png", [], ["Colorado Rapids"]],
    ["کلمبوس کرو", "assets/logo/mls/columbus-crew.png", [1391]],
    ["دی‌سی یونایتد", "assets/logo/mls/dc-united.png", [], ["DC United", "D.C. United"]],
    ["اف‌سی سینسیناتی", "assets/logo/mls/fc-cincinnati.png", [], ["FC Cincinnati", "Cincinnati"]],
    ["اف‌سی دالاس", "assets/logo/mls/fc-dallas.png", [], ["FC Dallas", "Dallas"]],
    ["هیوستون دینامو", "assets/logo/mls/houston-dynamo.png", [], ["Houston Dynamo", "Houston Dynamo FC"]],
    ["اینتر میامی", "assets/logo/mls/inter-miami-cf.png", [], ["Inter Miami", "Inter Miami CF"]],
    ["ال‌ای گلکسی", "assets/logo/mls/la-galaxy.png", [], ["LA Galaxy", "Los Angeles Galaxy"]],
    ["لس آنجلس اف‌سی", "assets/logo/mls/los-angeles-fc.png", [], ["Los Angeles FC", "LAFC"]],
    ["مینسوتا یونایتد", "assets/logo/mls/minnesota-united-fc.png", [], ["Minnesota United", "Minnesota United FC"]],
    ["نشویل اس‌سی", "assets/logo/mls/nashville-sc.png", [], ["Nashville SC", "Nashville"]],
    ["نیوانگلند رولوشن", "assets/logo/mls/new-england-revolution.png", [], ["New England Revolution", "New England"]],
    ["نیویورک سیتی اف‌سی", "assets/logo/mls/new-york-city-fc.png", [], ["New York City FC", "New York City", "NYCFC"]],
    ["نیویورک رد بولز", "assets/logo/mls/new-york-red-bulls.png", [], ["New York Red Bulls", "NY Red Bulls"]],
    ["اورلاندو سیتی", "assets/logo/mls/orlando-city.png", [], ["Orlando City", "Orlando City SC"]],
    ["فیلادلفیا یونیون", "assets/logo/mls/philadelphia-union.png", [], ["Philadelphia Union"]],
    ["پورتلند تیمبرز", "assets/logo/mls/portland-timbers.png", [], ["Portland Timbers"]],
    ["رئال سالت لیک", "assets/logo/mls/real-salt-lake.png", [], ["Real Salt Lake"]],
    ["سن دیگو اف‌سی", "assets/logo/mls/san-diego-fc.png", [], ["San Diego FC", "San Diego"]],
    ["سن خوزه ارت‌کویکز", "assets/logo/mls/san-jose-earthquakes.png", [], ["San Jose Earthquakes"]],
    ["سیاتل ساندرز", "assets/logo/mls/seattle-sounders-fc.png", [], ["Seattle Sounders", "Seattle Sounders FC"]],
    ["اسپورتینگ کانزاس سیتی", "assets/logo/mls/sporting-kansas-city.png", [], ["Sporting Kansas City", "Sporting KC"]],
    ["سنت لوئیس سیتی", "assets/logo/mls/st-louis-city-sc.png", [21681]],
    ["تورنتو اف‌سی", "assets/logo/mls/toronto-fc.png", [], ["Toronto FC", "Toronto"]],
    ["ونکوور وایت‌کپس", "assets/logo/mls/vancouver-whitecaps-fc.png", [], ["Vancouver Whitecaps", "Vancouver Whitecaps FC"]],
    ["گالاتاسرای", "assets/logo/other/galatasaray.png", [656]],
    ["فنرباغچه", "assets/logo/other/fenerbahce.png", [885]],
    ["بشیکتاش", "assets/logo/other/besiktas.png", [642]],
    ["سلتیک", "assets/logo/other/celtic.png", [622]],
    ["بنفیکا", "assets/logo/other/benfica.png", [654]],
    ["اسپورتینگ لیسبون", "assets/logo/other/sporting-lisbon.png", [672]],
    ["پورتو", "assets/logo/other/porto.png", [653]],
    ["آژاکس", "assets/logo/other/ajax.png", [664]]
];


// --- کد کشورها برای پرچم (همان سبک پرچم‌های پروژه: flagcdn.com) ---
const COUNTRY_CODES = {"afghanistan":"af","albania":"al","algeria":"dz","andorra":"ad","angola":"ao","antiguaandbarbuda":"ag","argentina":"ar","armenia":"am","aruba":"aw","australia":"au","austria":"at","azerbaijan":"az","bahamas":"bs","bahrain":"bh","bangladesh":"bd","barbados":"bb","belarus":"by","belgium":"be","belize":"bz","benin":"bj","bermuda":"bm","bhutan":"bt","bolivia":"bo","bosniaandherzegovina":"ba","bosnia":"ba","botswana":"bw","brazil":"br","brunei":"bn","bulgaria":"bg","burkinafaso":"bf","burundi":"bi","cambodia":"kh","cameroon":"cm","canada":"ca","capeverde":"cv","caboverde":"cv","centralafricanrepublic":"cf","chad":"td","chile":"cl","china":"cn","chinapr":"cn","chinesetaipei":"tw","taiwan":"tw","colombia":"co","comoros":"km","congo":"cg","congodr":"cd","drcongo":"cd","democraticrepublicofcongo":"cd","costarica":"cr","croatia":"hr","cuba":"cu","curacao":"cw","cyprus":"cy","czechrepublic":"cz","czechia":"cz","denmark":"dk","djibouti":"dj","dominica":"dm","dominicanrepublic":"do","ecuador":"ec","egypt":"eg","elsalvador":"sv","england":"gb-eng","equatorialguinea":"gq","eritrea":"er","estonia":"ee","eswatini":"sz","ethiopia":"et","faroeislands":"fo","fiji":"fj","finland":"fi","france":"fr","gabon":"ga","gambia":"gm","georgia":"ge","germany":"de","ghana":"gh","gibraltar":"gi","greece":"gr","grenada":"gd","guatemala":"gt","guinea":"gn","guineabissau":"gw","guyana":"gy","haiti":"ht","honduras":"hn","hongkong":"hk","hungary":"hu","iceland":"is","india":"in","indonesia":"id","iran":"ir","iraq":"iq","ireland":"ie","republicofireland":"ie","israel":"il","italy":"it","ivorycoast":"ci","cotedivoire":"ci","jamaica":"jm","japan":"jp","jordan":"jo","kazakhstan":"kz","kenya":"ke","kosovo":"xk","kuwait":"kw","kyrgyzstan":"kg","laos":"la","latvia":"lv","lebanon":"lb","lesotho":"ls","liberia":"lr","libya":"ly","liechtenstein":"li","lithuania":"lt","luxembourg":"lu","macau":"mo","madagascar":"mg","malawi":"mw","malaysia":"my","maldives":"mv","mali":"ml","malta":"mt","mauritania":"mr","mauritius":"mu","mexico":"mx","moldova":"md","mongolia":"mn","montenegro":"me","morocco":"ma","mozambique":"mz","myanmar":"mm","namibia":"na","nepal":"np","netherlands":"nl","holland":"nl","newcaledonia":"nc","newzealand":"nz","nicaragua":"ni","niger":"ne","nigeria":"ng","northkorea":"kp","koreadpr":"kp","northmacedonia":"mk","macedonia":"mk","northernireland":"gb-nir","norway":"no","oman":"om","pakistan":"pk","palestine":"ps","panama":"pa","papuanewguinea":"pg","paraguay":"py","peru":"pe","philippines":"ph","poland":"pl","portugal":"pt","puertorico":"pr","qatar":"qa","romania":"ro","russia":"ru","rwanda":"rw","saintkittsandnevis":"kn","saintlucia":"lc","saintvincentandthegrenadines":"vc","samoa":"ws","sanmarino":"sm","saotomeandprincipe":"st","saudiarabia":"sa","scotland":"gb-sct","senegal":"sn","serbia":"rs","seychelles":"sc","sierraleone":"sl","singapore":"sg","slovakia":"sk","slovenia":"si","solomonislands":"sb","somalia":"so","southafrica":"za","southkorea":"kr","korearepublic":"kr","korea":"kr","southsudan":"ss","spain":"es","srilanka":"lk","sudan":"sd","suriname":"sr","sweden":"se","switzerland":"ch","syria":"sy","tahiti":"pf","tajikistan":"tj","tanzania":"tz","thailand":"th","timorleste":"tl","togo":"tg","tonga":"to","trinidadandtobago":"tt","tunisia":"tn","turkey":"tr","turkiye":"tr","turkmenistan":"tm","uganda":"ug","ukraine":"ua","unitedarabemirates":"ae","uae":"ae","unitedstates":"us","usa":"us","uruguay":"uy","uzbekistan":"uz","vanuatu":"vu","venezuela":"ve","vietnam":"vn","wales":"gb-wls","yemen":"ye","zambia":"zm","zimbabwe":"zw"};

// نام انگلیسی تیم ملی (با حذف پسوند رده سنی و زنان) → کد کشور
function countryCodeOf(nameEn) {
    const base = String(nameEn || '')
        .replace(/\b(u|under)[\s-]?\d{2}\b/ig, '')
        .replace(/\b(women|woman|w|olympic|b)\b/ig, '');
    return COUNTRY_CODES[normEn(base)] || '';
}

function flagUrlOf(code) {
    return code ? `https://flagcdn.com/${code}.svg` : '';
}

// کد کشور از آدرس پرچم‌هایی که در matches.json استفاده شده (https://flagcdn.com/jp.svg)
function countryCodeFromFlagUrl(u) {
    const mm = /flagcdn\.com\/(?:w\d+\/|h\d+\/)?([a-z]{2}(?:-[a-z]{3})?)\.(?:svg|png|webp)/i.exec(String(u || ''));
    return mm ? mm[1].toLowerCase() : '';
}

// آیا این مسابقه، مسابقه‌ی تیم‌های ملی است؟ (همه‌ی رقابت‌های ملی، از جمله رده‌های سنی و دوستانه)
function isNationalEntry(entry) {
    const fa = String(entry.league || '');
    const en = String(entry.leagueEn || '');
    if (/باشگاه/.test(fa) || /\bclub/i.test(en)) return false;
    if (/ملی|ملت|جام جهانی|انتخابی|یورو|کوپا آمریکا|گلد ?کاپ|المپیک|جام عرب|جام خلیج|بازی‌های آسیایی|زیر ?[0-9۰-۹]{2}/.test(fa)) return true;
    if (/international|national|nations|world ?cup|qualif|\beuro\b|european championship|asian cup|africa(n)? cup|afcon|copa america|gold cup|olympic|arab cup|gulf cup|asian games|\bu-?\d{2}\b/i.test(en)) return true;
    // اگر هر دو تیم کشور باشند (مثلاً رقابتی که نامش شناخته نشده)
    const r = entry.raw;
    return !!(countryCodeOf(r.home_team && r.home_team.name_en) && countryCodeOf(r.away_team && r.away_team.name_en));
}

// --- زنجیره‌ی جایگزین لوگو: اگر لوگو لود نشد، گزینه‌ی بعدی؛ در آخر لوگوی پیش‌فرض سایت ---
function uniqLogos(list) {
    const out = [];
    (list || []).forEach(u => { if (u && !isDefaultLogoImage(u) && !out.includes(u)) out.push(u); });
    return out;
}

function logoAltsAttr(alts) {
    const list = uniqLogos(alts);
    return list.length ? ` data-alts="${list.map(escHTML).join('|')}"` : '';
}

function handleLogoError(img) {
    if (!img) return;
    if (img.crossOrigin && !img.dataset.noCors) {
        try {
            const u = new URL(img.src, location.href);
            if (u.origin !== location.origin) { img.dataset.noCors = '1'; img.removeAttribute('crossorigin'); img.src = u.href; return; }
        } catch (e) {}
    }
    if (img.dataset.noCors) { delete img.dataset.noCors; img.setAttribute('crossorigin', 'anonymous'); }
    const list = (img.dataset.alts || '').split('|').filter(Boolean);
    let next = list.shift();
    img.dataset.alts = list.join('|');
    if (!next) {
        if (img.dataset.fbDone) { img.onerror = null; img.style.visibility = 'hidden'; return; }
        img.dataset.fbDone = '1';
        next = getDefaultLogo();
    }
    img.src = next;
    // پس‌زمینه‌ی بلور هم با همان لوگو هماهنگ شود
    const wrap = img.parentElement;
    const back = wrap && wrap.querySelector('.flag-backdrop, .cd-flag-backdrop');
    if (back) back.style.backgroundImage = `url('${next}')`;
}
window.handleLogoError = handleLogoError;
const LOGO_ONERROR = 'handleLogoError(this)';

let manualMatches = [];
const MANUAL_STORE_KEY = 'footino_manual_v1';   // آخرین نسخه‌ی matches.json
const fbMatches = new Map();   // match_id → { raw, tab, league }
let fbLoadedOnce = false;
let fbTabFetchedAt = {};   // tabId → زمان آخرین دریافت موفق
let fbDirty = true;        // داده‌ی فوتبالی از آخرین ساخت لیست تغییر کرده؟

// --- حافظه‌ی نتایج: بعد از بستن و باز کردن دوباره‌ی اپ، آخرین نتایج فوراً نمایش داده می‌شوند ---
const FB_STORE_KEY = 'footino_fb_v1';
const FB_STORE_MAX_AGE_MS = 8 * 24 * 60 * 60 * 1000;
function fbSlimTeam(t) {
    t = t || {};
    return { team_id: t.team_id, name_en: t.name_en, name_fa: t.name_fa, logo: t.logo };
}
function fbSlimRaw(r) {
    return {
        match_id: r.match_id, match_started: r.match_started, match_ended: r.match_ended,
        home_team_score: r.home_team_score, away_team_score: r.away_team_score,
        home_team_pen: r.home_team_pen, away_team_pen: r.away_team_pen,
        status: r.status, timestamp: r.timestamp,
        competition: r.competition ? { name_fa: r.competition.name_fa, name_en: r.competition.name_en } : null,
        home_team: fbSlimTeam(r.home_team), away_team: fbSlimTeam(r.away_team)
    };
}
// میزان پیشرفت یک بازی؛ داده‌ی قدیمی‌تر (کش سرور) هیچ‌وقت جای داده‌ی جدیدتر را نمی‌گیرد
function fbProgress(r) {
    const n = v => (Number(v) > 0 ? Number(v) : 0);
    return [r.match_ended === true ? 1 : 0, r.match_started === true ? 1 : 0,
            n(r.home_team_score) + n(r.away_team_score) + n(r.home_team_pen) + n(r.away_team_pen)];
}
function fbScoreSig(r) {
    return [r.match_started === true, r.match_ended === true, r.home_team_score, r.away_team_score,
            r.home_team_pen, r.away_team_pen].join(',');
}
function fbIsOlder(a, b) { // آیا a از b عقب‌تر است؟
    const pa = fbProgress(a), pb = fbProgress(b);
    for (let i = 0; i < pa.length; i++) { if (pa[i] !== pb[i]) return pa[i] < pb[i]; }
    return false;
}
let fbSaveTimer = null;
function fbSaveStore() {
    clearTimeout(fbSaveTimer);
    fbSaveTimer = setTimeout(() => {
        try {
            const keep = new Set(fbRangeTabs());
            const list = [];
            for (const [id, v] of fbMatches) {
                if (!keep.has(v.tab) || v.extra) continue;   // بازی‌های گرفته‌شده برای جستجو فقط در حافظه‌ی موقت
                list.push([id, { raw: fbSlimRaw(v.raw), tab: v.tab, league: v.league, leagueEn: v.leagueEn, rank: v.rank }]);
            }
            const tabs = {};
            keep.forEach(t => { if (fbTabFetchedAt[t]) tabs[t] = fbTabFetchedAt[t]; });
            localStorage.setItem(FB_STORE_KEY, JSON.stringify({ savedAt: Date.now(), list, tabs }));
        } catch (e) { /* حافظه پر است یا در دسترس نیست */ }
    }, 300);
}
function fbLoadStore() {
    try {
        const data = JSON.parse(localStorage.getItem(FB_STORE_KEY) || 'null');
        if (!data || !Array.isArray(data.list) || Date.now() - data.savedAt > FB_STORE_MAX_AGE_MS) return 0;
        const keep = new Set(fbRangeTabs());
        if (data.tabs && typeof data.tabs === 'object') {
            Object.keys(data.tabs).forEach(t => { if (keep.has(t)) fbTabFetchedAt[t] = Number(data.tabs[t]) || 0; });
        }
        let n = 0;
        data.list.forEach(([id, v]) => {
            if (!v || !v.raw || !keep.has(v.tab) || fbMatches.has(id)) return;
            fbMatches.set(id, v); n++;
        });
        return n;
    } catch (e) { return 0; }
}

function normFa(s) {
    return String(s || '')
        .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا')
        .replace(/[\s\u200c\u200f\u200e\-_.]/g, '');
}

function normEn(s) {
    return String(s || '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');
}

function escHTML(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeImageUrl(u) {
    return (typeof u === 'string' && /^https:\/\/[^\s"'()<>\\]+$/.test(u)) ? u : '';
}

// جدول‌های جستجوی تیم‌های پشتیبانی‌شده
const SUP_BY_ID = new Map();
const SUP_BY_FA = new Map();
const SUP_BY_EN = new Map();
SUPPORTED_TEAMS.forEach((row, idx) => {
    const team = { idx, name: row[0], logo: row[1] };
    (row[2] || []).forEach(id => SUP_BY_ID.set(Number(id), team));
    SUP_BY_FA.set(normFa(row[0]), team);
    // فقط برای تیم‌هایی که شناسه ندارند، تطبیق با نام هم انجام می‌شود (برای جلوگیری از اشتباه)
    if (!row[2] || !row[2].length) {
        (row[3] || []).forEach(en => SUP_BY_EN.set(normEn(en), team));
    }
});
const SUP_NOID_FA = new Map();
SUPPORTED_TEAMS.forEach((row, idx) => {
    if (!row[2] || !row[2].length) SUP_NOID_FA.set(normFa(row[0]), SUP_BY_FA.get(normFa(row[0])));
});

function resolveFbTeam(t) {
    if (!t) return null;
    const byId = SUP_BY_ID.get(Number(t.team_id));
    if (byId) return byId;
    return SUP_NOID_FA.get(normFa(t.name_fa)) || SUP_BY_EN.get(normEn(t.name_en)) || null;
}

function teamKeyFromName(name, image) {
    const t = SUP_BY_FA.get(normFa(name));
    if (t) return 'S' + t.idx;
    const cc = countryCodeFromFlagUrl(image);
    if (cc) return 'C' + cc;
    return 'N' + normFa(name);
}

const _fbKeyCache = new WeakMap();
function fbTeamKey(t, national) {
    if (t && typeof t === 'object') {
        let c = _fbKeyCache.get(t);
        if (!c) { c = {}; _fbKeyCache.set(t, c); }
        const k = national ? 'n' : 'c';
        if (!(k in c)) c[k] = fbTeamKeyRaw(t, national);
        return c[k];
    }
    return fbTeamKeyRaw(t, national);
}
function fbTeamKeyRaw(t, national) {
    if (national) {
        const cc = countryCodeOf(t && t.name_en);
        if (cc) return 'C' + cc;
        return 'N' + normFa(String(t && t.name_fa || '').replace(/\(.*?\)/g, ''));
    }
    const s = resolveFbTeam(t);
    return s ? 'S' + s.idx : 'N' + normFa(t && t.name_fa);
}

function tabIdOf(d) {
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function fbRangeTabs() {
    const base = new Date();
    base.setHours(12, 0, 0, 0);
    const tabs = [];
    for (let i = -FB_RANGE_BEFORE; i <= FB_RANGE_AFTER; i++) {
        const d = new Date(base);
        d.setDate(base.getDate() + i);
        tabs.push(tabIdOf(d));
    }
    return tabs;
}

// درخواست تکراری برای روزی که در حال دریافت است ساخته نمی‌شود
const fbInflight = new Map();
function fbFetchTab(tabId) {
    if (fbInflight.has(tabId)) return fbInflight.get(tabId);
    const p = fbFetchTabRaw(tabId).finally(() => fbInflight.delete(tabId));
    fbInflight.set(tabId, p);
    return p;
}
async function fbFetchTabRaw(tabId) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), FB_FETCH_TIMEOUT_MS) : null;
    try {
        // پارامتر زمان‌دار: کش چنددقیقه‌ای سرور دور زده می‌شود (هر ۱۵ ثانیه یک نسخه‌ی تازه)
        const res = await fetch(FB_API + tabId + '?_=' + Math.floor(Date.now() / 15000), { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        if (!json || !json.success || !json.data || !Array.isArray(json.data.competition_matches)) {
            throw new Error('bad payload');
        }
        const list = [];
        json.data.competition_matches.forEach((comp, compRank) => {
            (comp.matches || []).forEach(m => {
                if (!m || !m.match_id || !m.home_team || !m.away_team || !m.timestamp) return;
                const league = (comp.name_fa || (m.competition && m.competition.name_fa) || '').trim();
                const leagueEn = (comp.name_en || '').trim();
                list.push({ raw: m, league, leagueEn, rank: compRank });
            });
        });
        // جایگزینی داده‌های قبلی همین روز — ولی اگر پاسخ سرور قدیمی‌تر از داده‌ی فعلی بود، داده‌ی فعلی می‌ماند
        const fresh = new Set(list.map(x => x.raw.match_id));
        for (const [id, v] of fbMatches) {
            if (v.tab === tabId && !v.extra && !fresh.has(id)) { fbMatches.delete(id); fbDirty = true; }
        }
        const bucket = Math.floor(Date.now() / 15000);
        list.forEach(x => {
            const prev = fbMatches.get(x.raw.match_id);
            if (prev && prev.raw && prev.raw.timestamp === x.raw.timestamp && fbIsOlder(x.raw, prev.raw)) {
                prev.tab = tabId; prev.league = x.league; prev.leagueEn = x.leagueEn; prev.rank = x.rank; delete prev.extra;
                // شروع/پایان هیچ‌وقت به عقب برنمی‌گردد (پاسخ قدیمی سرور)
                const flagsBack = (prev.raw.match_ended === true && x.raw.match_ended !== true) ||
                                  (prev.raw.match_started === true && x.raw.match_started !== true);
                if (flagsBack) return;
                // کم شدن گل (رد شدن گل با VAR): اگر در دو دریافت جداگانه تکرار شد، پذیرفته می‌شود
                const sig = fbScoreSig(x.raw);
                if (prev.pendSig === sig && prev.pendBucket !== bucket) {
                    fbMatches.set(x.raw.match_id, { raw: x.raw, tab: tabId, league: x.league, leagueEn: x.leagueEn, rank: x.rank });
                    fbDirty = true;
                } else if (prev.pendSig !== sig) {
                    prev.pendSig = sig; prev.pendBucket = bucket;
                }
                return;
            }
            if (!prev || fbScoreSig(prev.raw) !== fbScoreSig(x.raw) || prev.raw.status !== x.raw.status ||
                prev.raw.timestamp !== x.raw.timestamp || prev.tab !== tabId) fbDirty = true;
            fbMatches.set(x.raw.match_id, { raw: x.raw, tab: tabId, league: x.league, leagueEn: x.leagueEn, rank: x.rank });
        });
        fbTabFetchedAt[tabId] = Date.now();
        fbSaveStore();
        return true;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function fbFetchTabs(tabs) {
    const results = await Promise.allSettled(tabs.map(fbFetchTab));
    const okCount = results.filter(r => r.status === 'fulfilled').length;
    results.forEach((r, i) => {
        if (r.status === 'rejected') console.warn('footballi tab failed:', tabs[i], r.reason);
    });
    if (okCount > 0) fbLoadedOnce = true;
    return okCount;
}

function fbScore(n) {
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? v : null;
}

// رقابت‌های ایرانی: همه‌ی بازی‌هایشان از فوتبالی نمایش داده می‌شود (حتی بدون تیم پشتیبانی‌شده)
const FB_IRAN_COMP_FA = /لیگ\s*برتر\s*(?:خلیج\s*فارس|ایران)|جام\s*حذفی\s*ایران|^جام\s*حذفی$/;
const FB_IRAN_COMP_EN = /persian\s*gulf|iran(?:ian)?\s*pro\s*league|hazfi/i;
function isIranCompetition(entry) {
    return FB_IRAN_COMP_FA.test(String(entry.league || '').trim()) || FB_IRAN_COMP_EN.test(String(entry.leagueEn || ''));
}

function fbInvolvesSupported(raw) {
    return !!(resolveFbTeam(raw.home_team) || resolveFbTeam(raw.away_team));
}

// داده‌ی نتیجه از فوتبالی (در صورت swap، جای امتیازها عوض می‌شود)
function buildFbInfo(raw, swapped) {
    const h = fbScore(raw.home_team_score), a = fbScore(raw.away_team_score);
    const hp = fbScore(raw.home_team_pen), ap = fbScore(raw.away_team_pen);
    return {
        id: raw.match_id,
        started: raw.match_started === true,
        ended: raw.match_ended === true,
        status: String(raw.status || ''),
        s1: swapped ? a : h,
        s2: swapped ? h : a,
        p1: swapped ? ap : hp,
        p2: swapped ? hp : ap
    };
}

// ترتیب لوگو: لوگوی خود پروژه (اگر داریم) → لوگوی فوتبالی → لوگوی پیش‌فرض سایت
function sideFromFb(team, national) {
    const fbLogo = safeImageUrl(team.logo);
    if (national) {
        const flag = flagUrlOf(countryCodeOf(team.name_en));
        const list = uniqLogos([flag, fbLogo]);
        return { name: escHTML(team.name_fa || team.name_en || '—'), image: list[0] || 'assets/logo/no-image.png', alts: list.slice(1) };
    }
    const sup = resolveFbTeam(team);
    if (sup) return { name: sup.name, image: sup.logo, alts: uniqLogos([fbLogo]) };
    return { name: escHTML(team.name_fa || team.name_en || '—'), image: fbLogo || 'assets/logo/no-image.png', alts: [] };
}

function autoMatchFromFb(entry) {
    const raw = entry.raw;
    const d = new Date(raw.timestamp * 1000);
    const national = isNationalEntry(entry);
    const s1 = sideFromFb(raw.home_team, national);
    const s2 = sideFromFb(raw.away_team, national);
    return {
        date: getDateString(d),
        time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
        team1: s1.name,
        team1Image: s1.image,
        team1Alts: s1.alts,
        team2: s2.name,
        team2Image: s2.image,
        team2Alts: s2.alts,
        league: escHTML(entry.league || 'سایر مسابقات'),
        // برای جستجو (اسم انگلیسی تیم‌ها و رقابت)
        team1En: (raw.home_team && raw.home_team.name_en) || '',
        team2En: (raw.away_team && raw.away_team.name_en) || '',
        leagueEn: entry.leagueEn || '',
        isClub: !national,
        auto: true,
        rank: entry.rank,
        k1: fbTeamKey(raw.home_team, national),
        k2: fbTeamKey(raw.away_team, national),
        id1: Number(raw.home_team && raw.home_team.team_id) || 0,
        id2: Number(raw.away_team && raw.away_team.team_id) || 0,
        fb: buildFbInfo(raw, false)
    };
}

// ادغام برنامه‌ی دستی (matches.json) با برنامه‌ی خودکار فوتبالی
function rebuildAllMatches() {
    const used = new Set();
    const candidates = [];
    for (const [, entry] of fbMatches) {
        if (entry.national === undefined) entry.national = isNationalEntry(entry);
        candidates.push(entry);
    }

    const merged = manualMatches.map(mm => {
        const m = Object.assign({}, mm);
        delete m.fb;
        const k1 = teamKeyFromName(m.team1, m.team1Image);
        const k2 = teamKeyFromName(m.team2, m.team2Image);
        const strong = k => k[0] === 'S' || k[0] === 'C';
        const mTime = getMatchDateTime(m).getTime();
        if (isNaN(mTime)) return m;

        let best = null, bestDiff = Infinity, bestSwap = false;
        candidates.forEach(entry => {
            const raw = entry.raw;
            if (used.has(raw.match_id)) return;
            const nat = entry.national;
            const hk = fbTeamKey(raw.home_team, nat);
            const ak = fbTeamKey(raw.away_team, nat);
            const diff = Math.abs(raw.timestamp * 1000 - mTime);
            let ok = false, swap = false;
            if (k1 === hk && k2 === ak) { ok = diff <= 36 * 3600 * 1000; }
            else if (k1 === ak && k2 === hk) { ok = diff <= 36 * 3600 * 1000; swap = true; }
            else if (diff <= 3 * 3600 * 1000) {
                if (strong(k1) && k1 === hk) ok = true;
                else if (strong(k2) && k2 === ak) ok = true;
                else if (strong(k1) && k1 === ak) { ok = true; swap = true; }
                else if (strong(k2) && k2 === hk) { ok = true; swap = true; }
            }
            if (ok && diff < bestDiff) { best = entry; bestDiff = diff; bestSwap = swap; }
        });

        if (best) {
            used.add(best.raw.match_id);
            m.fb = buildFbInfo(best.raw, bestSwap);
            // لوگوی خود سایت اول؛ اگر لود نشد لوگوی فوتبالی؛ در آخر لوگوی پیش‌فرض
            const t1 = bestSwap ? best.raw.away_team : best.raw.home_team;
            const t2 = bestSwap ? best.raw.home_team : best.raw.away_team;
            if (!m.team1Image) m.team1Image = 'assets/logo/no-image.png';
            if (!m.team2Image) m.team2Image = 'assets/logo/no-image.png';
            if (!isDefaultLogoImage(m.team1Image)) m.team1Alts = uniqLogos([safeImageUrl(t1.logo)]);
            if (!isDefaultLogoImage(m.team2Image)) m.team2Alts = uniqLogos([safeImageUrl(t2.logo)]);
            m.team1En = t1.name_en || '';
            m.team2En = t2.name_en || '';
            m.leagueEn = best.leagueEn || '';
            m.rank = best.rank;
            m.k1 = fbTeamKey(t1, best.national); m.k2 = fbTeamKey(t2, best.national);
            m.id1 = Number(t1.team_id) || 0; m.id2 = Number(t2.team_id) || 0;
        }
        if (!m.k1) { m.k1 = k1; m.k2 = k2; }
        return m;
    });

    // بازی‌های خودکار: همه‌ی بازی‌های فوتبالی، بدون محدودیت تیم و بازه‌ی روز
    candidates.forEach(entry => {
        if (used.has(entry.raw.match_id)) return;
        // بازی‌هایی که هنوز تیم‌هایشان مشخص نیست (نامشخص/TBC) نمایش داده نشوند
        if (/^tbc$|^tba$/i.test(String(entry.raw.home_team.name_en || '').trim()) && /^tbc$|^tba$/i.test(String(entry.raw.away_team.name_en || '').trim())) return;
        const am = autoMatchFromFb(entry);
        used.add(entry.raw.match_id);
        merged.push(am);
    });

    merged.sort((a, b) => (getMatchDateTime(a) - getMatchDateTime(b)) || String(a.team1).localeCompare(String(b.team1)));
    allMatches = merged;
}

// وضعیت مسابقه: upcoming | live | finished | postponed
// شروع بازی: با ساعت خود سایت — پایان بازی: از فوتبالی
function getMatchState(m, nowMs) {
    const now = nowMs || Date.now();
    const start = getMatchDateTime(m).getTime();
    const fb = m.fb;
    const st = fb ? fb.status : '';
    const isPostponed = fb && !fb.started && !fb.ended && /تعویق|لغو|کنسل/.test(st);

    if (isPostponed) return 'postponed';
    if (m.live === true && !(fb && fb.ended)) return 'live';
    if (isNaN(start) || now < start) return 'upcoming';
    if (fb) {
        if (fb.ended) return 'finished';
        if (now - start > LIVE_MAX_MS) return 'finished';
        return 'live';
    }
    return (now - start) < LIVE_FALLBACK_MS ? 'live' : 'finished';
}

function hasScore(m) {
    return !!(m.fb && (m.fb.s1 !== null || m.fb.s2 !== null || m.fb.started));
}

// نمایش نتیجه — در RTL عدد اول کنار تیم اول (سمت راست) قرار می‌گیرد
function scoreHTML(m, cls) {
    const s1 = m.fb && m.fb.s1 !== null ? m.fb.s1 : 0;
    const s2 = m.fb && m.fb.s2 !== null ? m.fb.s2 : 0;
    let pen = '';
    if (m.fb && m.fb.p1 !== null && m.fb.p2 !== null) {
        pen = `<span class="fb-pen">پنالتی <span class="fb-pen-nums"><b>${m.fb.p1}</b><i>-</i><b>${m.fb.p2}</b></span></span>`;
    }
    // نتایج در کل سایت با اعداد انگلیسی
    return `<span class="fb-score ${cls || ''}"><span class="fb-score-nums"><b>${s1}</b><i>-</i><b>${s2}</b></span>${pen}</span>`;
}

// جای نتیجه تا وقتی از فوتبالی گرفته شود (اسکلتون)
function scoreSkeletonHTML() {
    return `<span class="fb-score is-final score-skel" aria-label="در حال دریافت نتیجه"><span class="fb-score-nums"><b class="skel-num"></b><i>-</i><b class="skel-num"></b></span></span>`;
}

// روزهایی که باید از فوتبالی گرفته شوند:
// امروز هر ۱۵ دقیقه، آینده هر ۳ ساعت، گذشته فقط اگر هنوز بازی ناتمامی دارد؛ روز جدید = فقط همان روز
function fbStaleTabs(now) {
    const todayTab = tabIdOf(new Date());
    const out = [];
    fbRangeTabs().forEach(tab => {
        const at = fbTabFetchedAt[tab] || 0;
        if (!at) { out.push(tab); return; }
        const age = now - at;
        if (tab === todayTab) { if (age > FB_TODAY_TTL_MS) out.push(tab); return; }
        if (tab > todayTab) { if (age > FB_FUTURE_TTL_MS) out.push(tab); return; }
        if (age < FB_PAST_RETRY_MS) return;
        for (const [, e] of fbMatches) {
            if (e.tab !== tab || e.raw.match_ended === true) continue;
            if (/تعویق|لغو|کنسل/.test(String(e.raw.status || ''))) continue;
            if (e.raw.timestamp * 1000 < now) { out.push(tab); break; }
        }
    });
    return out;
}

// روزهایی که بازی زنده (یا در آستانه‌ی شروع) دارند
function fbLiveTabs(now) {
    const tabs = new Set();
    for (const [, e] of fbMatches) {
        const t = e.raw.timestamp * 1000;
        if (e.raw.match_ended === true) continue;
        if (t - now > 5 * 60 * 1000) continue;
        if (now - t > LIVE_MAX_MS) continue;
        if (/تعویق|لغو|کنسل/.test(String(e.raw.status || '')) && e.raw.match_started !== true) continue;
        if (!fbInvolvesSupported(e.raw) && !allMatches.some(m => m.fb && m.fb.id === e.raw.match_id)) continue;
        tabs.add(e.tab);
    }
    return tabs;
}

// زمان‌بند واحد درخواست‌ها؛ withToday = هنگام باز شدن/برگشت به اپ، امروز حتماً تازه شود
let fbTickBusy = false;
async function fbTick(withToday) {
    if (fbTickBusy || document.hidden) return 0;
    fbTickBusy = true;
    try {
        const now = Date.now();
        const first = fbLiveTabs(now);
        if (withToday) first.add(tabIdOf(new Date()));
        const rest = fbStaleTabs(now).filter(t => !first.has(t));
        let ok = 0;
        if (first.size) {
            ok += await fbFetchTabs([...first]);
            onMatchDataUpdated();
        }
        if (rest.length) {
            ok += await fbFetchTabs(rest);
            onMatchDataUpdated();
        }
        return ok;
    } finally {
        fbTickBusy = false;
    }
}

// رسم دوباره فقط وقتی چیزی واقعاً تغییر کرده (هر بخش امضای خودش را چک می‌کند)
function refreshViews() {
    renderAllMatches();
    initCountdown();
    renderMatchday();
    scheduleLogoPreload();
}

// پیش‌بارگذاری لوگوهای بازی‌های امروز و فردا در زمان بیکاری مرورگر
// (با crossOrigin مثل کارت‌های روز بازی تا همان نسخه‌ی کش‌شده استفاده شود)
const preloadedLogos = new Set();
let logoPreloadScheduled = false;
function scheduleLogoPreload() {
    if (logoPreloadScheduled) return;
    logoPreloadScheduled = true;
    const idle = window.requestIdleCallback || (cb => setTimeout(() => cb({ timeRemaining: () => 8, didTimeout: true }), 1200));
    idle(() => {
        logoPreloadScheduled = false;
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        const days = new Set([getDateString(today), getDateString(tomorrow), mdSelectedDateStr]);
        const queue = [];
        (allMatches || []).forEach(m => {
            if (!days.has(m.date)) return;
            [m.team1Image, m.team2Image].forEach(p => {
                if (!p) return;
                const src = getTeamLogo(p);
                if (!src || preloadedLogos.has(src) || isDefaultLogoImage(src)) return;
                preloadedLogos.add(src);
                queue.push(src);
            });
        });
        // چندتا‌چندتا تا شبکه برای درخواست‌های اصلی شلوغ نشود
        let i = 0;
        const next = () => {
            if (i >= queue.length) return;
            const src = queue[i++];
            const im = new Image();
            // بدون crossOrigin، دقیقاً مثل تگ img کارت‌های صفحه‌ی اصلی؛ وگرنه هر لوگو دو بار دانلود می‌شد
            im.decoding = 'async';
            im.onload = im.onerror = next;
            im.src = src;
        };
        for (let k = 0; k < 4; k++) next();
    }, { timeout: 4000 });
}

function onMatchDataUpdated() {
    if (fbDirty) {
        fbDirty = false;
        rebuildAllMatches();
    }
    refreshViews();
}

// --- ۲. بارگذاری و رندر کردن مسابقات ---
async function loadMatches() {
    // اول آخرین نتایج ذخیره‌شده (بدون انتظار برای اینترنت)، بعد داده‌ی تازه
    const restored = fbLoadStore();
    if (restored) fbLoadedOnce = true;
    // آخرین نسخه‌ی matches.json هم از حافظه خوانده می‌شود تا رسم اول منتظر شبکه نماند
    const cachedManualRaw = lsGet(MANUAL_STORE_KEY, null);
    if (cachedManualRaw) {
        try { const d = JSON.parse(cachedManualRaw); if (Array.isArray(d)) manualMatches = d; } catch (e) {}
    }

    if (restored) {
        // داده‌ی ذخیره‌شده فوراً رسم می‌شود؛ داده‌ی تازه که رسید جایگزین می‌شود
        rebuildAllMatches();
        renderAllMatches(true);
        initCountdown();
        renderMatchday();
        scheduleLogoPreload();
    } else {
        // اسکلتون فقط وقتی حافظه خالی است
        renderSkeletonLoaders();
    }

    // no-cache: مرورگر با ETag/Last-Modified اعتبارسنجی می‌کند و اگر فایل تغییر نکرده باشد دوباره دانلود نمی‌شود
    const manualP = fetch('matches.json', { cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(text => {
            const data = JSON.parse(text);
            manualMatches = Array.isArray(data) ? data : [];
            if (text !== cachedManualRaw) lsSet(MANUAL_STORE_KEY, text);
            return { ok: true, changed: text !== cachedManualRaw };
        })
        .catch(err => {
            console.error('matches.json:', err);
            if (!cachedManualRaw) manualMatches = [];
            return { ok: !!cachedManualRaw, changed: false };
        });

    // درخواست فوتبالی بعد از اولین رسم (اگر داده‌ی ذخیره‌شده داشتیم)؛ اول امروز و بازی‌های زنده
    const nowL = Date.now();
    const firstTabs = fbLiveTabs(nowL);
    firstTabs.add(tabIdOf(new Date()));
    const afterFirstPaint = restored
        ? new Promise(res => {
            let done = false;
            const go = () => { if (!done) { done = true; res(); } };
            requestAnimationFrame(() => setTimeout(go, 0));
            setTimeout(go, 150);   // تب پس‌زمینه: requestAnimationFrame اجرا نمی‌شود
        })
        : Promise.resolve();
    const fbP = afterFirstPaint
        .then(() => fbFetchTabs([...firstTabs]))
        .catch(err => { console.error('footballi:', err); return 0; });

    // اولین بازدید (بدون حافظه): برنامه‌ی matches.json همان لحظه که رسید نمایش داده می‌شود، منتظر فوتبالی نمی‌ماند
    if (!restored) {
        manualP.then(r => {
            if (r.ok && manualMatches.length && !fbLoadedOnce) { fbDirty = false; rebuildAllMatches(); refreshViews(); }
        });
    }
    // اگر دریافت اول ناموفق بود، چند ثانیه بعد یک بار دیگر (نه ۲۵ ثانیه بعد)
    fbP.then(ok => {
        if (ok) return;
        setTimeout(() => {
            fbFetchTabs([...firstTabs]).then(n => { if (n) onMatchDataUpdated(); }).catch(() => {});
        }, 3000);
    });

    let fbOk = 0;
    const manualRes = await manualP;
    const manualOk = manualRes.ok;
    if (restored) {
        if (manualRes.changed) { fbDirty = false; rebuildAllMatches(); refreshViews(); }
        fbP.then(ok => { if (ok) onMatchDataUpdated(); });
        fbOk = restored;
        await fbP;
    } else {
        fbOk = await fbP;
    }

    if (!manualOk && !fbOk) {
        matchListContainer.innerHTML = `
            <div class="empty-state">
                <p class="empty-state-text">خطا در بارگذاری فایل مسابقات!</p>
                <img class="empty-state-icon" src="assets/no-match-logo.webp" alt="خطا در بارگذاری">
            </div>
        `;
        allMatches = [];
        renderMatchday();
    } else {
        fbDirty = false;
        rebuildAllMatches();
        refreshViews();
    }
    // بقیه‌ی روزها (فقط آن‌هایی که لازم است)
    {
        const restTabs = fbStaleTabs(Date.now()).filter(t => !firstTabs.has(t));
        if (restTabs.length) {
            fbFetchTabs(restTabs).then(ok => {
                if (ok) onMatchDataUpdated();
            }).catch(() => {});
        }
    }

    let lastDayStr = getDateString(new Date());
    // هر ۱۰ ثانیه: به‌روزرسانی وضعیت‌ها (شروع بازی با ساعت سایت)
    setInterval(() => {
        const today = getDateString(new Date());
        if (today !== lastDayStr) {
            lastDayStr = today;
            onNewDay();
            return;
        }
        if (!manualOk && !fbLoadedOnce) return;
        // بدون ساختن دوباره‌ی لیست؛ فقط اگر وضعیتی (شروع/پایان) عوض شده باشد رسم می‌شود
        refreshViews();
    }, 10000);

    // درخواست به فوتبالی: زنده هر ۲۵ ثانیه، بقیه فقط وقتی کهنه شده‌اند
    setInterval(() => fbTick(false), FB_LIVE_POLL_MS);
    // برگشت به اپ (از پس‌زمینه یا باز کردن دوباره): وضعیت‌ها فوراً درست و نتایج تازه می‌شوند
    let hiddenAt = 0;
    const onResume = () => {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        const away = hiddenAt ? Date.now() - hiddenAt : Infinity;
        hiddenAt = 0;
        if (manualOk || fbLoadedOnce) onMatchDataUpdated();
        fbTick(away > 60 * 1000);
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', e => { if (e.persisted) { hiddenAt = 1; onResume(); } });
    window.addEventListener('online', () => fbTick(true));
}

// تغییر روز (نیمه‌شب): نوار تاریخ و داده‌ها تازه می‌شوند
function onNewDay() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // اگر کاربر روی «امروز» بود، بعد از نیمه‌شب به امروزِ جدید می‌رود
    const prevDay = new Date(today);
    prevDay.setDate(today.getDate() - 1);
    if (mdSelectedDateStr === toDateStr(prevDay) || !mdSelectedDateStr) {
        mdSelectedDate = today;
        mdSelectedDateStr = toDateStr(today);
    }
    mdStripDates = buildStripDates(today);
    if (!mdStripDates.some(d => toDateStr(d) === mdSelectedDateStr)) mdStripDates = buildStripDates(mdSelectedDate);
    buildDateStrip();
    scrollStripToSelected(false);
    fbDirty = false;
    rebuildAllMatches();
    renderAllMatches();
    initCountdown();
    renderMatchday(true);
    fbTick(true);   // فقط روز جدید (و امروز) گرفته می‌شود
}

function renderSkeletonLoaders() {
    matchListContainer.innerHTML = '';

    const dateHeader = document.createElement('div');
    dateHeader.className = 'date-header skeleton-element';
    dateHeader.style.width = '100px';
    dateHeader.style.height = '16px';
    dateHeader.style.marginBottom = '15px';
    matchListContainer.appendChild(dateHeader);

    for (let i = 0; i < 3; i++) {
        const div = document.createElement('div');
        div.className = 'skeleton-item';
        div.innerHTML = `
            <div class="team-side" style="justify-content: flex-end;">
                <div class="skeleton-element skeleton-text"></div>
                <div class="skeleton-element skeleton-flag"></div>
            </div>
            <div class="match-center">
                <div class="skeleton-element skeleton-center-text"></div>
                <div class="skeleton-element skeleton-sub-text"></div>
            </div>
            <div class="team-side" style="justify-content: flex-start;">
                <div class="skeleton-element skeleton-flag"></div>
                <div class="skeleton-element skeleton-text"></div>
            </div>
        `;
        matchListContainer.appendChild(div);
    }
}

let homeLastSignature = '';
// --- ظاهر شدن نرم لوگوها (fade in) ---
const HOME_HIGH_PRIO_CARDS = 8;
function logoFadeIn(img) {
    const w = img && img.parentElement;
    if (w) w.classList.add('is-loaded');
}
window.logoFadeIn = logoFadeIn;
// لوگوهایی که از قبل در کش‌اند بدون انیمیشن و فوراً نمایش داده می‌شوند (رسم دوباره چشمک نزند)
function markCachedLogos(root) {
    root.querySelectorAll('.flag-front').forEach(img => {
        if (img.complete && img.naturalWidth) img.parentElement.classList.add('no-fade', 'is-loaded');
    });
}

// --- کارت مسابقه‌ی صفحه‌ی اصلی (برای لیست و نتایج جستجو) ---
// prio: 'high' برای کارت‌های بالای صفحه تا لوگوها از بالا به پایین لود شوند
function buildHomeMatchItem(match, nowMs, prio) {
    const matchId = getMatchId(match);
    const div = document.createElement('div');
    div.className = 'match-item';
    div.dataset.matchId = matchId;

    const state = getMatchState(match, nowMs);
    let centerContent;
    if (state === 'live') {
        centerContent = `<span class="live-status live-with-score">${scoreHTML(match, 'is-live')}</span>`;
        div.classList.add('is-live');
    } else if (state === 'finished') {
        centerContent = hasScore(match)
            ? `<span class="match-time match-result">${scoreHTML(match, 'is-final')}</span>`
            : (searchScorePending(match)
                ? `<span class="match-time match-result">${scoreSkeletonHTML()}</span>`
                : `<span class="match-time match-finished-text">پایان</span>`);
        div.classList.add('is-finished');
    } else if (state === 'postponed') {
        centerContent = `<span class="match-time match-postponed">${escHTML(match.fb.status)}</span>`;
    } else {
        centerContent = `<span class="match-time">${match.time}</span>`;
    }

    const isClubClass = match.isClub ? 'is-club' : '';
    // کارت‌های بالای صفحه با اولویت بالا؛ بقیه فقط وقتی به صفحه نزدیک شدند لود می‌شوند
    const imgPrio = prio ? ` fetchpriority="${prio}"` : ' loading="lazy" decoding="async"';

    // لوگوی مناسب تم فعلی برای هر تیم
    const team1Logo = getTeamLogo(match.team1Image);
    const team2Logo = getTeamLogo(match.team2Image);

    div.innerHTML = `
        <div class="team-side" style="justify-content: flex-end;">
            <span class="team-name">${match.team1}</span>
            <div class="flag-wrapper ${isClubClass}">
                <div class="flag-backdrop" style="background-image: url('${team1Logo}');" onerror="this.style.display='none'"></div>
                <img class="flag-front" src="${team1Logo}" alt="${match.team1}"${imgPrio}${logoAltsAttr(match.team1Alts)} onload="logoFadeIn(this)" onerror="${LOGO_ONERROR}">
            </div>
        </div>

        <div class="match-center">
            ${centerContent}${state === 'live' ? LIVE_BADGE_HTML : ''}
            <span class="match-league">${match.league}</span>
        </div>

        <div class="team-side" style="justify-content: flex-start;">
            <div class="flag-wrapper ${isClubClass}">
                <div class="flag-backdrop" style="background-image: url('${team2Logo}');" onerror="this.style.display='none'"></div>
                <img class="flag-front" src="${team2Logo}" alt="${match.team2}"${imgPrio}${logoAltsAttr(match.team2Alts)} onload="logoFadeIn(this)" onerror="${LOGO_ONERROR}">
            </div>
            <span class="team-name">${match.team2}</span>
        </div>
    `;
    return div;
}

// --- برنامه‌ی هر روز در صفحه‌ی اصلی: روزهای خارج از بازه‌ی ذخیره‌شده همان لحظه از فوتبالی گرفته می‌شوند ---
// فقط در حافظه‌ی موقت (fbSaveStore فقط روزهای بازه را ذخیره می‌کند، پس حجم کش زیاد نمی‌شود)
const dayTabState = new Map();   // tab → 'loading' | 'failed'
function dayTabOf(dateStr) { return String(dateStr || '').replace(/-/g, ''); }
function fbFetchExtraTab(tab) {
    if (dayTabState.get(tab) === 'loading') return dayTabState.get('p' + tab);
    dayTabState.set(tab, 'loading');
    const pr = fbFetchTab(tab).then(() => {
        dayTabState.delete(tab);
        fbLoadedOnce = true;
        return true;
    }, err => {
        dayTabState.set(tab, 'failed');
        console.warn('footballi tab failed:', tab, err);
        return false;
    }).then(ok => { dayTabState.delete('p' + tab); return ok; });
    dayTabState.set('p' + tab, pr);
    return pr;
}
// وضعیت داده‌ی یک روز: ready | loading | failed
function dayDataState(dateStr) {
    const tab = dayTabOf(dateStr);
    if (fbTabFetchedAt[tab]) return 'ready';
    const st = dayTabState.get(tab);
    if (st === 'loading' || fbInflight.has(tab)) return 'loading';
    if (st === 'failed') return 'failed';
    return 'missing';
}
function ensureDayData(dateStr) {
    const tab = dayTabOf(dateStr);
    if (!/^\d{8}$/.test(tab) || fbTabFetchedAt[tab] || dayTabState.get(tab) === 'loading') return;
    if (fbInflight.has(tab)) {   // همین حالا در حال دریافت است (مثلاً بارگذاری اول)
        fbInflight.get(tab).catch(() => {}).then(() => {
            if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
            if (!fbTabFetchedAt[tab]) dayTabState.set(tab, 'failed');
            refreshViews();
        });
        return;
    }
    fbFetchExtraTab(tab).then(() => {
        if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
        refreshViews();
        if (searchKey) renderSearchResults(true);
    });
}

function homeSkeletonHTML(n) {
    const item = `<div class="skeleton-item"><div class="team-side" style="justify-content: flex-end;"><div class="skeleton-element skeleton-text"></div><div class="skeleton-element skeleton-flag"></div></div><div class="match-center"><div class="skeleton-element skeleton-center-text"></div><div class="skeleton-element skeleton-sub-text"></div></div><div class="team-side" style="justify-content: flex-start;"><div class="skeleton-element skeleton-flag"></div><div class="skeleton-element skeleton-text"></div></div></div>`;
    return `<div class="skeleton-static home-day-skel"><div class="skeleton-element home-league-skel"></div>${item.repeat(n || 3)}</div>`;
}

function renderAllMatches(force) {
    // وقتی کاربر در حال جستجوست، نتایج جستجو به‌جای لیست کامل رسم می‌شود
    if (searchKey) { renderSearchResults(force); return; }
    const nowMs = Date.now();
    const todayStr = getDateString(new Date());
    const dayStr = mdSelectedDateStr || todayStr;

    // بازی‌های زنده‌ی روز قبل (بازی دیروقتی که از نیمه‌شب گذشته) تا پایانشان در «امروز» هم می‌مانند
    const dayMatches = (allMatches || []).filter(m => {
        if (isNaN(getMatchDateTime(m).getTime())) return false;
        return m.date === dayStr || (dayStr === todayStr && m.date < todayStr && getMatchState(m, nowMs) === 'live');
    });

    let dstate = dayDataState(dayStr);
    if (dstate === 'missing') { ensureDayData(dayStr); dstate = dayDataState(dayStr); }
    const loading = !dayMatches.length && (dstate === 'loading' || dstate === 'missing');
    const failed = !dayMatches.length && dstate === 'failed';

    // فقط وقتی چیزی واقعاً تغییر کرده دوباره رسم شود (لوگوها چشمک نزنند)
    const sig = dayStr + '|' + (loading ? 'L' : failed ? 'F' : '') + '|' + getDefaultLogo() + '|' + todayStr + '|' + dayMatches.map(m => {
        const f = m.fb || {};
        return [getMatchId(m), getMatchState(m, nowMs), f.s1, f.s2, f.p1, f.p2, m.team1Image, m.team2Image, m.date, m.time, m.league].join('~');
    }).join('#');
    if (!force && sig === homeLastSignature && matchListContainer.childElementCount > 0) return;
    homeLastSignature = sig;

    if (loading) { matchListContainer.innerHTML = homeSkeletonHTML(4); return; }
    if (!dayMatches.length) {
        matchListContainer.innerHTML = `
            <div class="md-empty">
                <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9"/>
                    <path d="M12 7.3l2.8 2-1 3.4h-3.6l-1-3.4z"/>
                    <path d="M12 3.5V7.3M20.4 10.5l-3.6 1.2M17.1 18.8l-2.3-3.5M6.9 18.8l2.3-3.5M3.6 10.5l3.6 1.2"/>
                </svg>
                <div class="md-empty-title">${failed ? 'برنامه‌ی این روز دریافت نشد' : 'مسابقه‌ای در این روز نیست'}</div>
                <div class="md-empty-sub">${failed ? 'اتصال را بررسی کنید و دوباره روی همین روز بزنید.' : 'روز دیگری را انتخاب کنید.'}</div>
            </div>`;
        return;
    }

    // گروه‌بندی بر اساس لیگ؛ ترتیب لیگ‌ها مثل فوتبالی، بعد ساعت اولین بازی
    const groups = [];
    const byLeague = new Map();
    dayMatches.forEach(m => {
        const key = (m.league && String(m.league).trim()) || 'سایر مسابقات';
        let g = byLeague.get(key);
        if (!g) { g = { league: key, matches: [], rank: Infinity, first: Infinity }; byLeague.set(key, g); groups.push(g); }
        g.matches.push(m);
        if (Number.isFinite(m.rank)) g.rank = Math.min(g.rank, m.rank);
        g.first = Math.min(g.first, getMatchDateTime(m).getTime());
    });
    groups.forEach(g => g.matches.sort((a, b) => (getMatchDateTime(a) - getMatchDateTime(b)) || String(a.team1).localeCompare(String(b.team1))));
    // لیگ‌هایی که بازی مهم (شمارش معکوس) دارند اول
    groups.forEach(g => { g.top = g.matches.some(m => m.countdown === true || m.important === true) ? 0 : 1; });
    groups.sort((a, b) => (a.top - b.top) || (a.rank - b.rank) || (a.first - b.first));

    const frag = document.createDocumentFragment();
    let homeIdx = 0;
    groups.forEach(g => {
        const sec = document.createElement('section');
        sec.className = 'md-league-group home-league-group';
        sec.innerHTML = `<h3 class="md-league-head"><span class="md-league-name">${g.league}</span></h3>`;
        g.matches.forEach(match => {
            sec.appendChild(buildHomeMatchItem(match, nowMs, homeIdx++ < HOME_HIGH_PRIO_CARDS ? 'high' : ''));
        });
        frag.appendChild(sec);
    });
    matchListContainer.replaceChildren(frag);
    markCachedLogos(matchListContainer);
}

// --- تابع اسکرول به کارت مسابقه با انیمیشن نرم (فقط با کلیک) ---
function scrollToMatchCard(matchId) {
    if (isHighlighting) return;

    const targetCard = document.querySelector(`.match-item[data-match-id="${matchId}"]`);
    if (targetCard) {
        isHighlighting = true;

        const headerHeight = document.querySelector('.main-header')?.offsetHeight || 0;
        const bannerHeight = document.getElementById('countdown-banner')?.offsetHeight || 0;
        const cardTop = targetCard.getBoundingClientRect().top + window.pageYOffset;
        const offset = headerHeight + bannerHeight + 20;

        window.scrollTo({
            top: cardTop - offset,
            behavior: 'smooth'
        });

        targetCard.classList.add('highlight-match');

        setTimeout(() => {
            targetCard.classList.remove('highlight-match');
            setTimeout(() => {
                isHighlighting = false;
            }, 100);
        }, 1500);
    }
}

// --- ۳. سیستم تایمر و مدیریت پرچم‌های شمارش معکوس ---
let cdLastKey = null;
function initCountdown(force) {
    const nowTime = new Date().getTime();
    const defaultLogo = getDefaultLogo();

    const targetMatch = allMatches.find(match => {
        if (!match.countdown) return false;
        const matchStartTime = getMatchDateTime(match).getTime();
        return matchStartTime > nowTime;
    });

    // اگر بازی هدف و لوگوهایش عوض نشده، شمارنده‌ی فعلی دست نمی‌خورد
    const key = targetMatch ? [getMatchId(targetMatch), targetMatch.team1Image, targetMatch.team2Image, targetMatch.isClub, defaultLogo].join('|') : '';
    if (!force && key === cdLastKey && (key === '' || countdownInterval)) return;
    cdLastKey = key;
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }

    if (!targetMatch) {
        countdownBanner.style.display = 'none';
        currentCountdownMatchId = null;
        return;
    }

    currentCountdownMatchId = getMatchId(targetMatch);

    document.getElementById('countdown-title').textContent = 'بازی مهم بعدی';

    const cdFlag1Container = document.getElementById('cd-flag1-container');
    const cdFlag2Container = document.getElementById('cd-flag2-container');

    if (targetMatch.isClub) {
        cdFlag1Container.classList.add('is-club');
        cdFlag2Container.classList.add('is-club');
    } else {
        cdFlag1Container.classList.remove('is-club');
        cdFlag2Container.classList.remove('is-club');
    }

    const img1 = document.getElementById('cd-flag1');
    const blur1 = document.getElementById('cd-flag1-blur');
    const team1Logo = getTeamLogo(targetMatch.team1Image);
    img1.dataset.alts = uniqLogos(targetMatch.team1Alts).join('|');
    delete img1.dataset.fbDone;
    img1.style.visibility = '';
    img1.onerror = () => handleLogoError(img1);
    if (img1.getAttribute('src') !== team1Logo) img1.src = team1Logo;
    img1.alt = targetMatch.team1;
    blur1.style.backgroundImage = `url('${team1Logo}')`;

    const img2 = document.getElementById('cd-flag2');
    const blur2 = document.getElementById('cd-flag2-blur');
    const team2Logo = getTeamLogo(targetMatch.team2Image);
    img2.dataset.alts = uniqLogos(targetMatch.team2Alts).join('|');
    delete img2.dataset.fbDone;
    img2.style.visibility = '';
    img2.onerror = () => handleLogoError(img2);
    if (img2.getAttribute('src') !== team2Logo) img2.src = team2Logo;
    img2.alt = targetMatch.team2;
    blur2.style.backgroundImage = `url('${team2Logo}')`;

    countdownBanner.style.display = 'block';

    countdownBanner.removeEventListener('click', handleCountdownClick);
    countdownBanner.addEventListener('click', handleCountdownClick);

    const targetTime = getMatchDateTime(targetMatch).getTime();

    function updateTimer() {
        const now = new Date().getTime();
        let diff = targetTime - now;

        if (diff <= 0) {
            document.getElementById('cd-days').textContent = '00';
            document.getElementById('cd-hours').textContent = '00';
            document.getElementById('cd-minutes').textContent = '00';
            document.getElementById('cd-seconds').textContent = '00';

            countdownBanner.style.display = 'none';
            clearInterval(countdownInterval);
            countdownInterval = null;
            cdLastKey = null;
            currentCountdownMatchId = null;
            renderAllMatches();
            return;
        }

        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        diff -= days * (1000 * 60 * 60 * 24);

        const hours = Math.floor(diff / (1000 * 60 * 60));
        diff -= hours * (1000 * 60 * 60);

        const minutes = Math.floor(diff / (1000 * 60));
        diff -= minutes * (1000 * 60);

        const seconds = Math.floor(diff / 1000);

        document.getElementById('cd-days').textContent = String(days).padStart(2, '0');
        document.getElementById('cd-hours').textContent = String(hours).padStart(2, '0');
        document.getElementById('cd-minutes').textContent = String(minutes).padStart(2, '0');
        document.getElementById('cd-seconds').textContent = String(seconds).padStart(2, '0');
    }

    updateTimer();
    countdownInterval = setInterval(updateTimer, 1000);
}

// --- تابع مدیریت کلیک روی بنر شمارش معکوس ---
function handleCountdownClick() {
    if (currentCountdownMatchId && !isHighlighting) {
        const target = (allMatches || []).find(m => getMatchId(m) === currentCountdownMatchId);
        if (target && target.date && target.date !== mdSelectedDateStr) {
            const d = new Date(target.date + 'T12:00:00');
            if (!isNaN(d)) selectMatchdayDate(d);
            setTimeout(() => scrollToMatchCard(currentCountdownMatchId), 420);
            return;
        }
        const cardExists = document.querySelector(`.match-item[data-match-id="${currentCountdownMatchId}"]`);
        if (!cardExists) {
            renderAllMatches();
            setTimeout(() => {
                scrollToMatchCard(currentCountdownMatchId);
            }, 100);
        } else {
            scrollToMatchCard(currentCountdownMatchId);
        }
    }
}

/* =====================================================
   روز بازی (Matchday)
   ===================================================== */
let mdSelectedDate = null;
let mdSelectedDateStr = '';
let mdStripDates = [];

// نوار روزها در صفحه‌ی اصلی: سه روز قبل تا هفت روز بعد
const HOME_STRIP_BEFORE = 3;
const HOME_STRIP_AFTER = 7;
function buildStripDates(center) {
    const out = [];
    for (let i = -HOME_STRIP_BEFORE; i <= HOME_STRIP_AFTER; i++) {
        const d = new Date(center);
        d.setDate(center.getDate() + i);
        out.push(d);
    }
    return out;
}
// روز انتخاب‌شده را وسط نوار می‌آورد.
// فاصله‌ی مرکز دکمه تا مرکز نوار حساب می‌شود و نوار همان‌قدر اسکرول می‌کند.
// (با getBoundingClientRect در چیدمان راست‌به‌چپ هم درست کار می‌کند.)
// اگر روز به ابتدا یا انتهای نوار نزدیک باشد، مرورگر خودش اسکرول را محدود می‌کند و فضای خالی ساخته نمی‌شود.
function scrollStripToSelected(smooth) {
    const box = document.getElementById('md-dates');
    const btn = box && box.querySelector('.md-day[aria-pressed="true"]');
    if (!btn) return;

    const boxRect = box.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (!boxRect.width) return;   // نوار دیده نمی‌شود (صفحه‌ی دیگری باز است)

    const boxCenter = boxRect.left + boxRect.width / 2;
    const btnCenter = btnRect.left + btnRect.width / 2;
    box.scrollBy({ left: btnCenter - boxCenter, behavior: smooth ? 'smooth' : 'auto' });
}

function initMatchday() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    mdSelectedDate = today;
    mdSelectedDateStr = toDateStr(today);

    mdStripDates = buildStripDates(today);

    // کلیک روی روزهای نوار تاریخ
    const datesBox = document.getElementById('md-dates');
    if (datesBox) {
        datesBox.addEventListener('click', e => {
            const btn = e.target.closest('.md-day');
            if (!btn) return;
            const d = new Date(btn.dataset.date + 'T12:00:00');
            if (!isNaN(d)) {
                d.setHours(0, 0, 0, 0);
                selectMatchdayDate(d);
            }
        });
    }

    buildDateStrip();
    requestAnimationFrame(() => scrollStripToSelected(false));
    window.addEventListener('resize', () => moveDayIndicator(false));
    // بعد از لود فونت، عرض دکمه‌ها عوض می‌شود؛ دوباره وسط‌چین شود
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => { moveDayIndicator(false); scrollStripToSelected(false); });
    }
}

function buildDateStrip() {
    const box = document.getElementById('md-dates');
    if (!box) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = toDateStr(today);

    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayStr = toDateStr(yesterday);

    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowStr = toDateStr(tomorrow);

    // برچسب روزهای دیگر، مثل: «شنبه، ۱۲ دی»
    const faWeekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' });
    const faDayMonth = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long' });

    function dayLabel(date, dateStr) {
        if (dateStr === yesterdayStr) return 'دیروز';
        if (dateStr === todayStr) return 'امروز';
        if (dateStr === tomorrowStr) return 'فردا';
        return faWeekday.format(date) + '، ' + faDayMonth.format(date);
    }

    box.innerHTML = mdStripDates.map(date => {
        const dateStr = toDateStr(date);
        const isSelected = dateStr === mdSelectedDateStr;
        return `<button type="button" class="md-day" data-date="${dateStr}" aria-pressed="${isSelected}">${dayLabel(date, dateStr)}</button>`;
    }).join('');
    moveDayIndicator(false);
}

function updateStripSelection() {
    document.querySelectorAll('.md-day').forEach(btn => {
        btn.setAttribute('aria-pressed', btn.dataset.date === mdSelectedDateStr);
    });
    moveDayIndicator(true);
}

// خط سبز زیر روز انتخاب‌شده: یک المان ثابت که با انیمیشن زیر روز جدید می‌لغزد (پنهان و ظاهر نمی‌شود)
const DAY_INDICATOR_INSET = 10;   // فاصله‌ی خط از دو طرف متن روز

function moveDayIndicator(animate) {
    const box = document.getElementById('md-dates');
    if (!box) return;

    // اگر نوار دوباره ساخته شده، خط هم دوباره اضافه می‌شود
    let line = box.querySelector('.md-day-indicator');
    if (!line) {
        line = document.createElement('span');
        line.className = 'md-day-indicator';
        line.setAttribute('aria-hidden', 'true');
        box.appendChild(line);
        animate = false;
    }

    const btn = box.querySelector('.md-day[aria-pressed="true"]');
    if (!btn || !btn.offsetWidth) return;   // نوار دیده نمی‌شود

    // offsetLeft نسبت به خود نوار حساب می‌شود و با اسکرول عوض نمی‌شود
    const left = btn.offsetLeft + DAY_INDICATOR_INSET;
    const width = btn.offsetWidth - DAY_INDICATOR_INSET * 2;

    line.classList.toggle('no-anim', !animate);
    line.style.width = width + 'px';
    line.style.transform = `translateX(${left}px)`;
}

function selectMatchdayDate(d) {
    if (!d) return;
    d.setHours(0, 0, 0, 0);
    mdSelectedDate = d;
    mdSelectedDateStr = toDateStr(d);

    const inStrip = mdStripDates.some(sd => toDateStr(sd) === mdSelectedDateStr);
    if (!inStrip) {
        mdStripDates = buildStripDates(d);
        buildDateStrip();
    } else {
        updateStripSelection();
    }
    scrollStripToSelected(true);

    // اگر دریافت این روز قبلاً ناموفق بوده، دوباره امتحان شود
    const tab = dayTabOf(mdSelectedDateStr);
    if (dayTabState.get(tab) === 'failed') dayTabState.delete(tab);
    renderAllMatches(true);
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });
}

let mdLastSignature = '';
// صفحه‌ی «روز بازی» حذف شده و برنامه‌ی روزها در صفحه‌ی اصلی است؛ این تابع فقط اگر آن صفحه وجود داشت کار می‌کند
function renderMatchday(force) {
    const timeline = document.getElementById('md-timeline');
    const importantWrap = document.getElementById('md-important-wrap');
    const timelineTitle = document.getElementById('md-timeline-title');
    if (!timeline) return;

    // بازی‌های زنده‌ی روزهای قبل (مثلاً بازی دیروقتی که از نیمه‌شب گذشته) تا پایانشان در صفحه‌ی امروز هم می‌مانند
    const nowForDay = Date.now();
    const todayStr = getDateString(new Date());
    const dayMatches = (allMatches || []).filter(m =>
        m.date === mdSelectedDateStr ||
        (mdSelectedDateStr === todayStr && m.date < todayStr && getMatchState(m, nowForDay) === 'live')
    );

    // فقط وقتی چیزی تغییر کرده دوباره رسم شود (تا کاروسل و گروه‌های بسته‌شده به‌هم نریزند)
    const nowMs = Date.now();
    const signature = mdSelectedDateStr + '|' + getDefaultLogo() + '|' + dayMatches.map(m => {
        const st = getMatchState(m, nowMs);
        const f = m.fb || {};
        return [getMatchId(m), st, f.s1, f.s2, f.p1, f.p2, m.team1Image, m.team2Image, m.league].join('~');
    }).join('#');
    if (!force && signature === mdLastSignature) return;
    mdLastSignature = signature;

    // بازی‌های مهم (countdown: true) — کاروسل بزرگ
    const important = dayMatches.filter(m => m.countdown === true || m.important === true)
        .sort((a, b) => getMatchDateTime(a) - getMatchDateTime(b));
    if (importantWrap) {
        if (important.length) {
            importantWrap.hidden = false;
            HeroCarousel.build(important);
        } else {
            importantWrap.hidden = true;
            HeroCarousel.destroy();
        }
    }

    if (!dayMatches.length) {
        if (timelineTitle) timelineTitle.hidden = true;
        timeline.innerHTML = `
            <div class="md-empty">
                <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9"/>
                    <path d="M12 7.3l2.8 2-1 3.4h-3.6l-1-3.4z"/>
                    <path d="M12 3.5V7.3M20.4 10.5l-3.6 1.2M17.1 18.8l-2.3-3.5M6.9 18.8l2.3-3.5M3.6 10.5l3.6 1.2"/>
                </svg>
                <div class="md-empty-title">مسابقه‌ای در این روز نیست</div>
                <div class="md-empty-sub">روز دیگری را انتخاب کنید تا بازی‌های پیش‌رو را ببینید.</div>
            </div>`;
        return;
    }
    if (timelineTitle) timelineTitle.hidden = false;

    // گروه‌بندی بازی‌ها بر اساس لیگ (مثل فلش‌اسکور)
    const groups = [];
    const byLeague = new Map();
    dayMatches.forEach(m => {
        const key = (m.league && String(m.league).trim()) || 'سایر مسابقات';
        if (!byLeague.has(key)) {
            const g = { league: key, matches: [] };
            byLeague.set(key, g);
            groups.push(g);
        }
        byLeague.get(key).matches.push(m);
    });

    // مرتب‌سازی بازی‌های هر گروه بر اساس ساعت + گروه‌ها بر اساس ساعت اولین بازی
    groups.forEach(g => {
        g.matches.sort((a, b) => (getMatchDateTime(a) - getMatchDateTime(b)) || (a.time || '').localeCompare(b.time || ''));
    });
    groups.sort((a, b) => {
        const ta = Math.min(...a.matches.map(m => getMatchDateTime(m).getTime()));
        const tb = Math.min(...b.matches.map(m => getMatchDateTime(m).getTime()));
        return ta - tb;
    });

    mdEagerLogos = MD_EAGER_CARDS;   // لوگوهای چند کارت اول بدون lazy و با اولویت بالا
    timeline.innerHTML = groups.map(g => `
      <section class="md-league-group">
        <h3 class="md-league-head"><span class="md-league-name">${g.league}</span></h3>
        <div class="md-league-matches">
          ${g.matches.map(m => buildMatchCardHTML(m, { isPast: isMatchPast(m), hideLeague: true })).join('')}
        </div>
      </section>`).join('');
    applyLogoColors(timeline);
}

// فقط برای تیمی که رنگش معلوم نیست، آدرس لوگو را برای استخراج رنگ روی کارت می‌گذاریم
function logoColorAttrs(m) {
    const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    let a = '';
    if (!hasKnownTeamColor(m.team1, m.team1Image) && m.team1Image && !isDefaultLogoImage(m.team1Image)) a += ` data-logo1="${esc(m.team1Image)}"`;
    if (!hasKnownTeamColor(m.team2, m.team2Image) && m.team2Image && !isDefaultLogoImage(m.team2Image)) a += ` data-logo2="${esc(m.team2Image)}"`;
    return a;
}

// نشان «زنده» (دایره تپنده سبز + متن)
const LIVE_BADGE_HTML = '<span class="live-badge" aria-label="زنده"><span class="live-badge-dot"></span><span class="live-badge-text">زنده</span></span>';

// --- سازنده کارت مسابقه برای تایم‌لاین روز بازی ---
// چند کارت اول تایم‌لاین (بالای صفحه) لوگویشان بلافاصله و با اولویت بالا لود می‌شود؛ بقیه lazy
const MD_EAGER_CARDS = 6;
let mdEagerLogos = 0;
function buildMatchCardHTML(m, opts = {}) {
    const eager = mdEagerLogos > 0;
    if (eager) mdEagerLogos--;
    const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
    const c1 = getTeamColor(m.team1, m.team1Image);
    const c2 = getTeamColor(m.team2, m.team2Image);
    const state = getMatchState(m);
    const isLive = state === 'live';
    const isPast = state === 'finished';
    const cls = ['match-card', isPast ? 'is-past' : '', isLive ? 'is-live' : ''].filter(Boolean).join(' ');

    let centerHTML;
    if (isLive) {
        centerHTML = `<div class="match-main live">${scoreHTML(m, 'is-live')}</div>${LIVE_BADGE_HTML}`;
    } else if (isPast) {
        centerHTML = hasScore(m)
            ? `<div class="match-main result">${scoreHTML(m, 'is-final')}</div><div class="match-sub-status">پایان</div>`
            : `<div class="match-main finished">پایان‌یافته</div>`;
    } else if (state === 'postponed') {
        centerHTML = `<div class="match-main finished">${escHTML(m.fb.status)}</div>`;
    } else {
        centerHTML = `<div class="match-main">${m.time || '—'}</div>`;
    }

    const logo1 = getTeamLogo(m.team1Image);
    const logo2 = getTeamLogo(m.team2Image);
    const fb = getDefaultLogo();

    return `
      <article class="${cls}" style="--c1:${c1};--c2:${c2}" data-match-id="${getMatchId(m)}"${logoColorAttrs(m)}>
        <div class="team home">
          <span class="team-name">${m.team1}</span>
          <img class="crest${m.isClub ? '' : ' is-flag'}" src="${logo1}" alt="" ${loadAttr} crossorigin="anonymous"${logoAltsAttr(m.team1Alts)} onload="${LOGO_ONLOAD}" onerror="${LOGO_ONERROR}">
        </div>
        <div class="match-center">
          ${centerHTML}
          ${opts.hideLeague ? '' : `<div class="match-league">${m.league || ''}</div>`}
        </div>
        <div class="team away">
          <img class="crest${m.isClub ? '' : ' is-flag'}" src="${logo2}" alt="" ${loadAttr} crossorigin="anonymous"${logoAltsAttr(m.team2Alts)} onload="${LOGO_ONLOAD}" onerror="${LOGO_ONERROR}">
          <span class="team-name">${m.team2}</span>
        </div>
      </article>`;
}

// --- سازنده اسلاید بزرگ بازی مهم (کاروسل) ---
function buildHeroSlideHTML(m) {
    const state = getMatchState(m);
    const isLive = state === 'live';
    const isPast = state === 'finished';
    const target = getMatchDateTime(m).getTime();
    const logo1 = getTeamLogo(m.team1Image);
    const logo2 = getTeamLogo(m.team2Image);
    const fb = getDefaultLogo();
    const onerr = `this.onerror=null;this.src='${fb}'`;
    const c1 = getTeamColor(m.team1, m.team1Image);
    const c2 = getTeamColor(m.team2, m.team2Image);

    // مرکز کارت (جای قبلی VS) — وضعیت مسابقه با زبان بصری واحد: زنده / پایان‌یافته / ساعت
    // پایین کارت — فقط شمارش معکوس عددی (بدون هیچ نوشته‌ای)
    let centerHTML = '';
    let bottomHTML = '';
    if (isLive) {
        centerHTML = `<div class="md-hero-live"><span class="live-dot"></span>${scoreHTML(m, 'is-live')}</div>`;
    } else if (isPast) {
        centerHTML = hasScore(m)
            ? `<div class="md-hero-result">${scoreHTML(m, 'is-final')}</div><div class="md-hero-finished">پایان</div>`
            : `<div class="md-hero-finished">پایان‌یافته</div>`;
    } else if (state === 'postponed') {
        centerHTML = `<div class="md-hero-finished">${escHTML(m.fb.status)}</div>`;
    } else {
        centerHTML = `<div class="md-hero-time">${m.time || '—'}</div>`;
        bottomHTML = `
          <div class="md-hero-status">
            <div class="md-hero-cd md-hero-cd-bar" data-target="${target}">
              <span class="cd-digits" dir="ltr"><span class="cd-days"><b data-cd="d">--</b><i>:</i></span><b data-cd="h">--</b><i>:</i><b data-cd="m">--</b><i>:</i><b data-cd="s">--</b></span>
            </div>
          </div>`;
    }

    // لوگو فقط با خط سفید ظریف دور شکل خودش
    const logo = (src, alt, alts) =>
        `<img class="md-hero-logo${m.isClub ? '' : ' is-flag'}" src="${src}" alt="${alt}" loading="eager" fetchpriority="high" crossorigin="anonymous"${logoAltsAttr(alts)} onload="${LOGO_ONLOAD}" onerror="${LOGO_ONERROR}">`;

    return `
      <article class="md-hero-slide">
        <div class="md-hero-card${isPast ? ' is-past' : ''}" style="--c1:${c1};--c2:${c2}"${logoColorAttrs(m)}>
          <div class="md-hero-league">${m.league || 'بازی مهم'}</div>
          <div class="md-hero-main">
            <div class="md-hero-team">
              ${logo(logo1, m.team1, m.team1Alts)}
              <span class="md-hero-team-name">${m.team1}</span>
            </div>
            <div class="md-hero-center">${centerHTML}</div>
            <div class="md-hero-team">
              ${logo(logo2, m.team2, m.team2Alts)}
              <span class="md-hero-team-name">${m.team2}</span>
            </div>
          </div>
          ${bottomHTML}
        </div>
      </article>`;
}

/* =====================================================
   کاروسل بازی‌های مهم — چرخش خودکار هر ۵ ثانیه + سوایپ لمسی
   ===================================================== */
const HeroCarousel = (function () {
    const INTERVAL = 5000;
    let carouselEl = null, trackEl = null, dotsEl = null, pageEl = null;
    let count = 0, idx = 0;
    let remaining = INTERVAL, lastTs = 0, rafId = 0;
    let paused = false, dragging = false, chromeBound = false;

    function ensureChrome() {
        carouselEl = document.getElementById('md-hero-carousel');
        trackEl = document.getElementById('md-hero-track');
        dotsEl = document.getElementById('md-carousel-dots');
        pageEl = document.getElementById('page-matchday');
        if (!carouselEl || !trackEl || !dotsEl) return;
        if (chromeBound) return;
        chromeBound = true;

        // --- سوایپ لمسی / درگ با موس ---
        let startX = 0, dx = 0;
        carouselEl.addEventListener('pointerdown', e => {
            if (count <= 1) return;
            dragging = true;
            startX = e.clientX;
            dx = 0;
            trackEl.classList.add('is-drag');
            try { carouselEl.setPointerCapture(e.pointerId); } catch (err) {}
        });
        carouselEl.addEventListener('pointermove', e => {
            if (!dragging) return;
            dx = e.clientX - startX;
            trackEl.style.transform = `translateX(calc(${idx * 100}% + ${dx}px))`;
        });
        const endDrag = () => {
            if (!dragging) return;
            dragging = false;
            trackEl.classList.remove('is-drag');
            // در RTL: کشیدن به راست = بازی بعدی، کشیدن به چپ = بازی قبلی
            if (dx > 60) next();
            else if (dx < -60) prev();
            else applyTransform(true);
            dx = 0;
        };
        carouselEl.addEventListener('pointerup', endDrag);
        carouselEl.addEventListener('pointercancel', endDrag);
        carouselEl.addEventListener('lostpointercapture', endDrag);
        window.addEventListener('blur', endDrag);

        // توقف چرخش خودکار فقط هنگام هاور واقعی موس (نه لمس گوشی که mouseleave ندارد)
        carouselEl.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') paused = true; });
        carouselEl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') paused = false; });
        // فوکوس فقط با کیبورد مکث می‌دهد؛ کلیک روی نقطه‌ها چرخش را قفل نمی‌کند
        carouselEl.addEventListener('focusin', e => {
            let kb = false;
            try { kb = e.target.matches(':focus-visible'); } catch (err) {}
            if (kb) paused = true;
        });
        carouselEl.addEventListener('focusout', () => { if (!carouselEl.matches(':hover')) paused = false; });
        // برگشت به تب/صفحه: هر وضعیت گیرکرده پاک شود
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) { lastTs = 0; dragging = false; if (trackEl) trackEl.classList.remove('is-drag'); }
        });

        // کیبورد (در RTL: چپ = بعدی)
        carouselEl.addEventListener('keydown', e => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); next(); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); prev(); }
        });

        // کلیک روی نقاط
        dotsEl.addEventListener('click', e => {
            const btn = e.target.closest('.md-dot');
            if (!btn) return;
            const i = [...dotsEl.children].indexOf(btn);
            if (i >= 0) goTo(i);
        });

        rafId = requestAnimationFrame(loop);
    }

    function isViewActive() {
        return !!(pageEl && !pageEl.hidden) && !document.hidden;
    }

    function loop(ts) {
        rafId = requestAnimationFrame(loop);
        try {
            if (!trackEl || !trackEl.isConnected) { trackEl = document.getElementById('md-hero-track'); dotsEl = document.getElementById('md-carousel-dots'); }
            if (!trackEl || count <= 1) return;
            // مکث هاور فقط وقتی موس واقعاً روی کاروسل است
            if (paused && carouselEl && !carouselEl.matches(':hover') && !carouselEl.contains(document.activeElement)) paused = false;
            const active = isViewActive() && !paused && !dragging;
            if (!active) { lastTs = 0; return; }
            if (!lastTs) { lastTs = ts; return; }
            // فاصله‌های خیلی بزرگ (مثلاً بعد از قفل گوشی) پرش ناگهانی نسازند
            remaining -= Math.min(ts - lastTs, 250);
            lastTs = ts;
            if (!(remaining > 0)) {
                remaining = INTERVAL;
                goTo(idx + 1);
            }
            updateFill();
        } catch (err) {
            console.warn('carousel tick error', err);
            remaining = INTERVAL;
            lastTs = 0;
        }
    }

    function applyTransform(animate) {
        if (!trackEl) return;
        if (animate) {
            trackEl.classList.remove('is-drag');
        } else {
            trackEl.classList.add('is-drag');
        }
        trackEl.style.transform = `translateX(${idx * 100}%)`;
        if (!animate) {
            requestAnimationFrame(() => trackEl.classList.remove('is-drag'));
        }
    }

    function updateDots() {
        if (!dotsEl) return;
        [...dotsEl.children].forEach((d, i) => {
            d.classList.toggle('active', i === idx);
            const fill = d.querySelector('.md-dot-fill');
            if (fill) {
                fill.style.transform = 'scaleX(' + (i === idx ? Math.max(0, Math.min(1, 1 - remaining / INTERVAL)) : 0) + ')';
            }
        });
    }

    function updateFill() {
        if (!dotsEl) return;
        const d = dotsEl.children[idx];
        if (!d) return;
        const fill = d.querySelector('.md-dot-fill');
        if (fill) {
            fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, 1 - remaining / INTERVAL)) + ')';
        }
    }

    function goTo(i) {
        if (count <= 1) return;
        if (!Number.isFinite(i)) i = 0;
        idx = ((i % count) + count) % count;
        remaining = INTERVAL;
        applyTransform(true);
        updateDots();
    }

    function next() { goTo(idx + 1); }
    function prev() { goTo(idx - 1); }

    let lastKeys = '';
    function build(matches) {
        ensureChrome();
        if (!trackEl || !dotsEl) return;
        const keys = matches.map(getMatchId).join('|');
        const keepIdx = keys === lastKeys ? idx : 0;
        lastKeys = keys;
        count = matches.length;

        trackEl.innerHTML = matches.map(buildHeroSlideHTML).join('');
        applyLogoColors(trackEl);

        if (count > 1) {
            dotsEl.style.display = 'flex';
            dotsEl.innerHTML = matches.map((m, i) =>
                `<button type="button" class="md-dot" aria-label="بازی مهم ${FA(i + 1)}"><span class="md-dot-fill"></span></button>`
            ).join('');
        } else {
            dotsEl.style.display = 'none';
            dotsEl.innerHTML = '';
        }

        idx = keepIdx < count ? keepIdx : 0;
        if (idx === 0) remaining = INTERVAL;
        applyTransform(false);
        updateDots();
        tickHeroCountdowns();
    }

    function destroy() {
        if (trackEl) trackEl.innerHTML = '';
        if (dotsEl) { dotsEl.innerHTML = ''; dotsEl.style.display = 'none'; }
        count = 0;
        idx = 0;
        lastKeys = '';
    }

    return { build, destroy };
})();

// --- تیکر شمارش معکوس اسلایدهای بزرگ ---
let heroTickerStarted = false;
function startHeroTicker() {
    if (heroTickerStarted) return;
    heroTickerStarted = true;
    setInterval(tickHeroCountdowns, 1000);
}

function tickHeroCountdowns() {
    document.querySelectorAll('.md-hero-cd[data-target]').forEach(el => {
        const target = +el.dataset.target;
        if (!target) return;
        const diff = target - Date.now();
        if (diff <= 0) {
            if (!el.dataset.done) {
                el.dataset.done = '1';
                el.innerHTML = '<span class="md-hero-started">در حال شروع…</span>';
            }
            return;
        }
        let s = Math.floor(diff / 1000);
        const d = Math.floor(s / 86400); s %= 86400;
        const h = Math.floor(s / 3600); s %= 3600;
        const m = Math.floor(s / 60);
        const sec = s % 60;
        // بخش روز فقط وقتی لازم است نمایش داده می‌شود (فقط عدد، بدون حروف)
        const daysBox = el.querySelector('.cd-days');
        if (daysBox) daysBox.style.display = d > 0 ? '' : 'none';
        const set = (k, v) => {
            const b = el.querySelector(`[data-cd="${k}"]`);
            if (b) b.textContent = v;
        };
        set('d', FA(d));
        set('h', faDigits(pad(h)));
        set('m', faDigits(pad(m)));
        set('s', faDigits(pad(sec)));
    });
}

// --- ۴. مدیریت تم (خودکار / روشن / تاریک) ---
const themeToggleBtn = document.getElementById('theme-toggle');
const themeIcon = document.querySelector('.theme-icon');
const systemDarkMQ = window.matchMedia('(prefers-color-scheme: dark)');

function getThemePref() {
    const saved = localStorage.getItem('theme');
    return (saved === 'auto' || saved === 'light' || saved === 'dark') ? saved : 'auto';
}

function resolveTheme(pref) {
    if (pref === 'auto') return systemDarkMQ.matches ? 'dark' : 'light';
    return pref === 'light' ? 'light' : 'dark';
}

function syncThemeUI(pref) {
    if (!pref) pref = getThemePref();
    document.querySelectorAll('[data-theme-pick]').forEach(b =>
        b.setAttribute('aria-pressed', String(b.dataset.themePick === pref)));
    const resolved = resolveTheme(pref);
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#1C1C1C' : '#F5F5F5');
}

function applyTheme(pref) {
    const resolved = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);

    if (themeIcon) themeIcon.dataset.icon = resolved === 'dark' ? 'sun' : 'moon';
    localStorage.setItem('theme', pref);
    syncThemeUI(pref);
}

function refreshAfterThemeChange() {
    renderAllMatches(true);
    initCountdown(true);
    renderMatchday(true);
}

function loadTheme() {
    applyTheme(getThemePref());

    // در حالت «خودکار»، تغییر تم دستگاه لحظه‌ای اعمال می‌شود
    const onSystemChange = () => {
        if (getThemePref() !== 'auto') return;
        applyTheme('auto');
        refreshAfterThemeChange();
    };
    if (systemDarkMQ.addEventListener) systemDarkMQ.addEventListener('change', onSystemChange);
    else if (systemDarkMQ.addListener) systemDarkMQ.addListener(onSystemChange);
}

// انتخاب تم از صفحه تنظیمات (خودکار / روشن / تاریک)
function setThemeFromSettings(t) {
    if (t !== 'auto' && t !== 'dark' && t !== 'light') return;
    runThemeTransition(() => applyTheme(t)).then(() => {
        requestAnimationFrame(() => refreshAfterThemeChange());
    });
}

// --- تغییر تم با انیمیشن نرم و ساده (چرخش ملایم آیکون) ---
// دکمه‌ی هدر همیشه بین روشن و تاریکِ صریح جابه‌جا می‌شود (حالت خودکار را کنار می‌گذارد)
// View Transition: مرورگر از حالت قبل و بعد تصویر می‌گیرد و یکجا بینشان محو می‌کند
// (به‌جای اینکه صدها المان جدا رنگشان را transition بدهند). مرورگرهای بدون پشتیبانی: تغییر فوری.
function runThemeTransition(update) {
    const root = document.documentElement;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduce || document.hidden) {
        update();
        return Promise.resolve();
    }
    root.classList.add('theme-vt');
    let vt;
    try {
        vt = document.startViewTransition(update);
    } catch (e) {
        root.classList.remove('theme-vt');
        update();
        return Promise.resolve();
    }
    const cleanup = () => root.classList.remove('theme-vt');
    vt.finished.then(cleanup, cleanup);
    return vt.updateCallbackDone.catch(() => {});
}

function toggleThemeWithAnimation() {
    const current = resolveTheme(getThemePref());
    const newTheme = current === 'dark' ? 'light' : 'dark';

    runThemeTransition(() => applyTheme(newTheme)).then(() => {
        // رندر مجدد لوگوها با تم جدید بعد از نقاشی فریم
        requestAnimationFrame(() => refreshAfterThemeChange());
    });
    // چرخش آیکون همزمان
    if (!themeIcon) return;
    themeIcon.style.transition = 'none';
    themeIcon.style.transform = 'rotate(-180deg)';
    void themeIcon.offsetWidth;
    themeIcon.style.transition = 'transform 0.4s ease';
    themeIcon.style.transform = 'rotate(0deg)';
}

if (themeToggleBtn) themeToggleBtn.addEventListener('click', toggleThemeWithAnimation);

// --- ۵. مدیریت مودال ---
const contactBtn = document.getElementById('contact-btn');
const modal = document.getElementById('contact-modal');
const closeModalBtn = document.getElementById('close-modal');

function openModal() {
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}
function closeModal() {
    modal.classList.remove('active');
    document.body.style.overflow = 'auto';
}
contactBtn.addEventListener('click', openModal);
closeModalBtn.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
});

// --- ۶. دکمه اسکرول به بالا ---
const scrollTopBtn = document.getElementById('scroll-top-btn');

window.addEventListener('scroll', () => {
    if (window.scrollY > 300) {
        scrollTopBtn.classList.add('show');
    } else {
        scrollTopBtn.classList.remove('show');
    }
});

scrollTopBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

// --- ۷. صفحه تنظیمات: تایل‌های تم + کلید اعلان‌ها ---
document.querySelectorAll('[data-theme-pick]').forEach(b => {
    b.addEventListener('click', () => setThemeFromSettings(b.dataset.themePick));
});

// --- افکت بلور کارت‌های صفحه‌ی اصلی (هاله‌ی رنگی پشت لوگوها) ---
const CARD_BLUR_KEY = 'footino_card_blur';
(function initBlurSetting() {
    const sw = document.getElementById('blur-switch');
    const root = document.documentElement;
    const on = lsGet(CARD_BLUR_KEY, '1') !== '0';
    root.classList.toggle('no-card-blur', !on);
    if (sw) {
        sw.checked = on;
        sw.addEventListener('change', () => {
            root.classList.toggle('no-card-blur', !sw.checked);
            lsSet(CARD_BLUR_KEY, sw.checked ? '1' : '0');
            toast(sw.checked ? 'افکت بلور روشن شد' : 'افکت بلور خاموش شد');
        });
    }

    const helpBtn = document.getElementById('blur-help');
    const helpModal = document.getElementById('blur-help-modal');
    const closeBtn = document.getElementById('close-blur-help');
    if (!helpBtn || !helpModal) return;
    let demoBuilt = false;
    function buildDemo() {
        if (demoBuilt) return;
        demoBuilt = true;
        // یک کارت نمونه، دقیقاً با همان ظاهر کارت‌های صفحه‌ی اصلی
        const sample = {
            date: '2099-01-01', time: '22:30',
            team1: 'اورتون', team1Image: 'assets/logo/premier-league/everton.png',
            team2: 'آرسنال', team2Image: 'assets/logo/premier-league/arsenal.png',
            league: 'لیگ برتر انگلیس', isClub: true
        };
        helpModal.querySelectorAll('.blur-demo-card').forEach(box => {
            box.replaceChildren(buildHomeMatchItem(sample, Date.now(), ''));
        });
    }
    function openHelp(e) {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        buildDemo();
        helpModal.classList.add('active');
        document.body.style.overflow = 'hidden';
        if (closeBtn) closeBtn.focus({ preventScroll: true });
    }
    function closeHelp() {
        helpModal.classList.remove('active');
        document.body.style.overflow = 'auto';
        helpBtn.focus({ preventScroll: true });
    }
    helpBtn.addEventListener('click', openHelp);
    if (closeBtn) closeBtn.addEventListener('click', closeHelp);
    helpModal.addEventListener('click', e => { if (e.target === helpModal) closeHelp(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && helpModal.classList.contains('active')) closeHelp(); });
})();

(function initNotifSwitch() {
    const sw = document.getElementById('notif-switch');
    if (!sw) return;
    sw.checked = lsGet('footino-notif', '0') === '1';
    sw.addEventListener('change', async () => {
        if (sw.checked && 'Notification' in window && Notification.permission !== 'granted') {
            let p = Notification.permission;
            if (p === 'default') {
                try { p = await Notification.requestPermission(); } catch (e) { p = 'denied'; }
            }
            if (p !== 'granted') {
                sw.checked = false;
                lsSet('footino-notif', '0');
                toast('اجازه‌ی اعلان در مرورگر فعال نیست');
                return;
            }
        }
        lsSet('footino-notif', sw.checked ? '1' : '0');
        toast(sw.checked ? 'اعلان‌ها فعال شد' : 'اعلان‌ها غیرفعال شد');
    });
})();

/* =====================================================
   LIQUID GLASS NAVBAR (3 تب، برچسب فارسی)
   ===================================================== */
(function () {
    const nav = document.getElementById('lg-nav');
    if (!nav) return;
    const glass = document.getElementById('lg-glass');
    const pill = document.getElementById('lg-pill');
    const defs = document.getElementById('lg-defs');
    const items = [...nav.querySelectorAll('.lg-item')];
    const PAD = 6;
    const ITEM_COUNT = items.length || 3;
    let idx = items.findIndex(b => b.hasAttribute('aria-current'));
    if (idx < 0) idx = ITEM_COUNT - 1; // پیش‌فرض: خانه (آخرین)
    let itemW = 0;
    let firstBuild = true;

    function displacementMap(w, h, r, bezel) {
        w = Math.max(1, Math.round(w) || 0);
        h = Math.max(1, Math.round(h) || 0);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(w, h);
        const d = img.data;
        const hw = w / 2, hh = h / 2;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const px = x + .5 - hw, py = y + .5 - hh;
                const qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r);
                const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
                const depth = -sd;
                let dx = 0, dy = 0;
                if (depth >= 0 && depth < bezel) {
                    const t = 1 - depth / bezel;
                    const s = Math.pow(t, 2.4);
                    let nx, ny;
                    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = qx / l; ny = qy / l; }
                    else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
                    nx *= (px < 0 ? -1 : 1); ny *= (py < 0 ? -1 : 1);
                    dx = -nx * s; dy = -ny * s;
                }
                const i = (y * w + x) * 4;
                d[i] = 128 + dx * 127;
                d[i + 1] = 128 + dy * 127;
                d[i + 2] = 128;
                d[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL();
    }

    function filterMarkup(id, w, h, r, bezel, scale, blur, sat) {
        return `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feImage href="${displacementMap(w, h, r, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
        <feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="b"/>
        <feDisplacementMap in="b" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="d"/>
        <feColorMatrix in="d" type="saturate" values="${sat}"/>
      </filter>`;
    }

    const supportsRefraction = /Chrome|Chromium|Edg\//.test(navigator.userAgent)
        && !/Firefox|CriOS|FxiOS/.test(navigator.userAgent);

    function build() {
        const W = nav.offsetWidth, H = nav.offsetHeight;
        itemW = (W - PAD * 2) / ITEM_COUNT;
        nav.style.setProperty('--lg-iw', itemW + 'px');
        if (supportsRefraction) {
            const pw = Math.round(itemW), ph = H - PAD * 2;
            defs.innerHTML =
                filterMarkup('lg-f-nav', W, H, H / 2, Math.min(26, H / 2 - 2), 42, 3.5, 1) +
                filterMarkup('lg-f-pill', pw, ph, ph / 2, Math.min(20, ph / 2 - 2), 34, 2.5, 1);
            glass.style.backdropFilter = glass.style.webkitBackdropFilter = 'url(#lg-f-nav)';
            pill.style.backdropFilter = pill.style.webkitBackdropFilter = 'url(#lg-f-pill)';
        }
        if (firstBuild) {
            nav.classList.add('no-anim');
            setX(PAD + idx * itemW);
            requestAnimationFrame(() => {
                requestAnimationFrame(() => nav.classList.remove('no-anim'));
            });
            firstBuild = false;
        } else {
            setX(PAD + idx * itemW);
        }
    }
    function setX(x) { nav.style.setProperty('--lg-x', x + 'px'); }
    function select(i) {
        idx = Math.max(0, Math.min(ITEM_COUNT - 1, i));
        items.forEach((b, k) => k === idx
            ? b.setAttribute('aria-current', 'page')
            : b.removeAttribute('aria-current'));
        setX(PAD + idx * itemW);
        nav.dispatchEvent(new CustomEvent('lg-change', { detail: { tab: items[idx].dataset.tab } }));
    }

    let dragging = false;
    const relX = e => e.clientX - nav.getBoundingClientRect().left;
    const maxX = () => PAD + itemW * (ITEM_COUNT - 1);
    const clampX = x => Math.max(PAD, Math.min(x, maxX()));

    nav.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;
        dragging = true;
        nav.setPointerCapture(e.pointerId);
        nav.classList.add('is-grab');
        setX(clampX(relX(e) - itemW / 2));
    });
    nav.addEventListener('pointermove', e => {
        if (!dragging) return;
        nav.classList.add('is-drag');
        setX(clampX(relX(e) - itemW / 2));
    });
    function end(e) {
        if (!dragging) return;
        dragging = false;
        nav.classList.remove('is-grab', 'is-drag');
        const i = Math.floor((relX(e) - PAD) / itemW);
        select(i);
    }
    nav.addEventListener('pointerup', end);
    function cancelDrag() {
        if (!dragging) return;
        dragging = false;
        nav.classList.remove('is-grab', 'is-drag');
        select(idx);
    }
    nav.addEventListener('pointercancel', cancelDrag);
    // اگر کپچر اشاره‌گر از دست برود (اسکرول، اعلان، تغییر تب مرورگر) نوبار در حالت کشیدن گیر نکند
    nav.addEventListener('lostpointercapture', () => { if (dragging) setTimeout(cancelDrag, 0); });
    window.addEventListener('blur', cancelDrag);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelDrag(); });
    items.forEach((b, i) => b.addEventListener('click', e => { if (e.detail === 0) select(i); }));

    new ResizeObserver(build).observe(nav);
    build();
    window.LiquidNav = { select };
})();

// --- راه‌اندازی اولیه ---
/* =====================================================
   جستجوی تیم و رقابت (در هدر) — فقط روی داده‌ی موجود، بدون هیچ درخواست شبکه‌ای
   ===================================================== */
const SEARCH_RECENT_KEY = 'footino_search_recent_v1';
const SEARCH_RECENT_MAX = 8;

// نرمال‌سازی فارسی/انگلیسی: ی/ك عربی، اعراب، نیم‌فاصله و فاصله فرقی نکنند
function searchNorm(s) {
    return String(s || '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, '')
        .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا').replace(/ؤ/g, 'و')
        .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/[\s\u200c\u200d\u200e\u200f\-_.'’()]/g, '');
}

// اسم‌های رایج/خلاصه ← اسم کامل (هر دو نرمال می‌شوند)
const SEARCH_TEAM_ALIASES = [
    ['رئال', 'رئال مادرید'], ['رئالمادرید', 'رئال مادرید'], ['ریال مادرید', 'رئال مادرید'], ['ریال', 'رئال مادرید'],
    ['بارسا', 'بارسلونا'], ['بارسلون', 'بارسلونا'],
    ['اتلتیکو', 'اتلتیکو مادرید'],
    ['منچستر', 'منچستر'], ['من یو', 'منچستر یونایتد'], ['یونایتد', 'منچستر یونایتد'], ['سیتی', 'منچستر سیتی'], ['من سیتی', 'منچستر سیتی'],
    ['لیور', 'لیورپول'], ['چلسی', 'چلسی'], ['تاتنهام', 'تاتنهام'], ['اسپرز', 'تاتنهام'],
    ['یووه', 'یوونتوس'], ['یوventus', 'یوونتوس'], ['اینتر', 'اینتر'], ['میلان', 'میلان'], ['ناپولی', 'ناپولی'],
    ['بایرن', 'بایرن'], ['دورتموند', 'دورتموند'], ['پی اس جی', 'پاری سن ژرمن'], ['پاریس', 'پاری سن ژرمن'], ['پاری', 'پاری سن ژرمن'], ['psg', 'paris saint germain'],
    ['پرسپولیس', 'پرسپولیس'], ['پرسولیس', 'پرسپولیس'], ['پرس', 'پرسپولیس'], ['استقلال', 'استقلال'], ['آبی', 'استقلال'], ['سرخ', 'پرسپولیس'],
    ['سپاهان', 'سپاهان'], ['تراکتور', 'تراکتور'], ['ایران', 'ایران']
].map(([a, b]) => [searchNorm(a), searchNorm(b)]);

// رقابت‌ها: هرکدام از کلیدها ← عبارت‌هایی که در اسم لیگ (فارسی یا انگلیسی) دنبالشان می‌گردیم
const SEARCH_LEAGUE_ALIASES = [
    [['لالیگا', 'لا لیگا', 'لیگ اسپانیا', 'laliga', 'la liga'], ['لالیگا', 'laliga', 'la liga', 'لیگ اسپانیا']],
    [['پریمیرلیگ', 'لیگ جزیره', 'لیگ انگلیس', 'premier league', 'epl'], ['لیگ برتر انگلیس', 'premier league', 'پریمیر']],
    [['سری آ', 'سریآ', 'لیگ ایتالیا', 'serie a'], ['سری آ', 'serie a', 'لیگ ایتالیا']],
    [['بوندسلیگا', 'بوندس', 'لیگ آلمان', 'bundesliga'], ['بوندسلیگا', 'bundesliga', 'لیگ آلمان']],
    [['لوشامپیونه', 'لیگ ۱', 'لیگ فرانسه', 'ligue 1'], ['لوشامپیونه', 'ligue 1', 'لیگ فرانسه', 'لیگ ۱']],
    [['لیگ قهرمانان', 'چمپیونزلیگ', 'champions league', 'ucl'], ['لیگ قهرمانان', 'champions league']],
    [['لیگ اروپا', 'europa league'], ['لیگ اروپا', 'europa league']],
    [['لیگ برتر ایران', 'لیگ خلیج فارس', 'لیگ برتر خلیج فارس', 'persian gulf'], ['خلیج فارس', 'لیگ برتر ایران', 'persian gulf', 'iranian pro league']],
    [['جام حذفی', 'hazfi'], ['جام حذفی', 'hazfi']],
    [['جام جهانی', 'world cup'], ['جام جهانی', 'world cup']]
].map(([keys, terms]) => [keys.map(searchNorm), terms.map(searchNorm)]);

function levenshtein(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let rowMin = i;
        for (let j = 1; j <= b.length; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (cur[j] < rowMin) rowMin = cur[j];
        }
        if (rowMin > max) return max + 1;
        prev = cur;
    }
    return prev[b.length];
}

// آیا متن q با اسم n (هر دو نرمال‌شده) جور است؟ امتیاز بالاتر = بهتر
function nameScore(q, n) {
    if (!q || !n) return 0;
    if (n === q) return 100;
    if (n.startsWith(q)) return 80;
    if (n.includes(q)) return 60;
    if (q.length >= 4) {
        const tol = q.length >= 7 ? 2 : 1;
        if (levenshtein(q, n, tol) <= tol) return 50;                         // غلط تایپی کل اسم
        if (n.length > q.length && levenshtein(q, n.slice(0, q.length), 1) <= 1) return 40;  // غلط تایپی ابتدای اسم
    }
    return 0;
}

function logoSlug(path) {
    const m = /\/([^\/]+)\.(png|webp|svg|jpg)$/i.exec(String(path || ''));
    return m && !/no-image/.test(m[1]) ? searchNorm(m[1]) : '';
}

// نام‌های قابل جستجوی هر تیم یک مسابقه
function teamNames(m, side) {
    const fa = side === 1 ? m.team1 : m.team2;
    const en = side === 1 ? m.team1En : m.team2En;
    const img = side === 1 ? m.team1Image : m.team2Image;
    return [searchNorm(htmlDecode(fa)), searchNorm(en), logoSlug(img)].filter(Boolean);
}

const htmlDecodeMap = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
function htmlDecode(s) { return String(s || '').replace(/&(amp|lt|gt|quot|#39);/g, x => htmlDecodeMap[x]); }

function searchQueries(q) {
    const list = [q];
    SEARCH_TEAM_ALIASES.forEach(([a, b]) => { if (a === q && b !== q) list.unshift(b); });
    return list;
}

// --- بازی قبلی/بعدی تیمی که در برنامه‌ی فعلی نیست: همان لحظه از فوتبالی ---
// همه فقط در حافظه‌ی موقت می‌مانند (در کش ذخیره نمی‌شوند)
const FB_TEAM_API = 'https://api.footballi.net/api/v2/team/';
const SEARCH_REMOTE_TEAMS = 3;      // حداکثر چند تیمِ یک جستجو از فوتبالی کامل شوند
const NEXT_SCAN_DAYS = 28;          // بازی بعدی تا چند روز آینده جستجو شود
const NEXT_SCAN_BATCH = 7;          // هر بار چند روز همزمان
const PREV_GAP_MAX_DAYS = 12;       // صفحه‌ی تیم در فوتبالی گاهی آخرین بازی را دیر اضافه می‌کند؛ این فاصله جداگانه بررسی می‌شود
const teamPrevState = new Map();    // team_id → 'loading' | 'done' | 'failed'
const nextScanState = new Map();    // کلید تیم → 'scanning' | 'done'
function searchRangeStart() {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - FB_RANGE_BEFORE);
    return getDateString(d);
}
function afterSearchData() {
    if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
    if (searchKey) renderSearchResults(true);
    else refreshViews();
}
function ensureTeamPrev(id) {
    if (teamPrevState.has(id)) return;
    teamPrevState.set(id, 'loading');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), FB_FETCH_TIMEOUT_MS) : null;
    fetch(FB_TEAM_API + id + '/matches', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(json => {
            const list = (json && json.data && Array.isArray(json.data.previous_matches)) ? json.data.previous_matches : [];
            const now = Date.now() / 1000;
            const done = list.filter(m => m && m.match_id && m.home_team && m.away_team && m.timestamp && m.timestamp < now && m.match_ended === true)
                .sort((a, b) => b.timestamp - a.timestamp);
            // آخرین بازی (و یکی قبل‌تر برای اطمینان) به داده‌ها اضافه می‌شود
            done.slice(0, 2).forEach(raw => {
                if (fbMatches.has(raw.match_id)) return;
                const c = raw.competition || {};
                fbMatches.set(raw.match_id, {
                    raw, tab: tabIdOf(new Date(raw.timestamp * 1000)), extra: true,
                    league: String(c.name_fa || '').trim(), leagueEn: String(c.name_en || '').trim()
                });
                fbDirty = true;
            });
            teamPrevState.set(id, 'done');
            // اگر بین آخرین بازی صفحه‌ی تیم و بازه‌ی ذخیره‌شده چند روز فاصله بود، آن روزها هم در پس‌زمینه بررسی می‌شوند
            // (کارت فعلی همان لحظه نمایش داده می‌شود و اگر بازی جدیدتری پیدا شد جایگزین می‌شود)
            const last = done[0] ? new Date(done[0].timestamp * 1000) : null;
            const start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - FB_RANGE_BEFORE);
            if (last) {
                const tabs = [];
                const d = new Date(last); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + 1);
                while (d < start && tabs.length < PREV_GAP_MAX_DAYS) { tabs.push(tabIdOf(d)); d.setDate(d.getDate() + 1); }
                const need = tabs.filter(t => !fbTabFetchedAt[t]);
                if (need.length) Promise.all(need.map(t => fbFetchExtraTab(t))).then(afterSearchData);
            }
        })
        .catch(err => {
            console.warn('footballi team failed:', id, err);
            teamPrevState.set(id, 'failed');
            setTimeout(() => { if (teamPrevState.get(id) === 'failed') teamPrevState.delete(id); }, 60000);
        })
        .finally(() => { if (timer) clearTimeout(timer); afterSearchData(); });
}
function teamHasUpcoming(tkey) {
    const now = Date.now();
    return (allMatches || []).some(m => (m.k1 === tkey || m.k2 === tkey) && getMatchDateTime(m).getTime() > now - 3 * 3600 * 1000 &&
        getMatchState(m, now) !== 'finished');
}
// روزهای آینده به ترتیب (هر بار چهار روز) گرفته می‌شوند تا اولین بازی تیم پیدا شود
async function ensureNextScan(tkey) {
    if (nextScanState.has(tkey)) return;
    nextScanState.set(tkey, 'scanning');
    try {
        if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
        const base = new Date(); base.setHours(12, 0, 0, 0);
        const days = [];
        for (let i = 0; i <= NEXT_SCAN_DAYS; i++) { const d = new Date(base); d.setDate(base.getDate() + i); days.push(tabIdOf(d)); }
        for (let i = 0; i < days.length; i += NEXT_SCAN_BATCH) {
            if (teamHasUpcoming(tkey)) break;
            const batch = days.slice(i, i + NEXT_SCAN_BATCH).filter(t => !fbTabFetchedAt[t]);
            if (batch.length) {
                await Promise.all(batch.map(t => fbFetchExtraTab(t)));
                if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
            }
        }
    } finally {
        nextScanState.set(tkey, 'done');
        afterSearchData();
    }
}

// با باز شدن جستجو، چند روزِ بعد از بازه‌ی ذخیره‌شده از قبل گرفته می‌شوند تا «بازی بعدی» سریع‌تر پیدا شود (فقط حافظه‌ی موقت، یک بار در هر بازدید)
let searchPrewarmed = false;
function prewarmSearchTabs() {
    if (searchPrewarmed || !navigator.onLine) return;
    searchPrewarmed = true;
    const base = new Date(); base.setHours(12, 0, 0, 0);
    const tabs = [];
    for (let i = FB_RANGE_AFTER + 1; i <= FB_RANGE_AFTER + 7; i++) { const d = new Date(base); d.setDate(base.getDate() + i); tabs.push(tabIdOf(d)); }
    const need = tabs.filter(t => !fbTabFetchedAt[t]);
    if (need.length) Promise.all(need.map(t => fbFetchExtraTab(t))).then(() => { if (fbDirty) afterSearchData(); });
}

function searchSkeletonCard() {
    const div = document.createElement('div');
    div.className = 'skeleton-item search-skel';
    div.setAttribute('aria-label', 'در حال دریافت بازی');
    div.innerHTML = `<div class="team-side" style="justify-content: flex-end;"><div class="skeleton-element skeleton-text"></div><div class="skeleton-element skeleton-flag"></div></div><div class="match-center"><div class="skeleton-element skeleton-center-text"></div><div class="skeleton-element skeleton-sub-text"></div></div><div class="team-side" style="justify-content: flex-start;"><div class="skeleton-element skeleton-flag"></div><div class="skeleton-element skeleton-text"></div></div>`;
    return div;
}
const searchRowsPending = new Set();   // ردیف‌هایی که الان اسکلتون دارند (برای ظاهر شدن نرم کارت)

function findSearchResults(q) {
    const nowMs = Date.now();
    const queries = searchQueries(q);
    const exactAlias = queries.length > 1;

    // ۱) رقابت‌ها
    let leagueTerms = [];
    SEARCH_LEAGUE_ALIASES.forEach(([keys, terms]) => {
        if (keys.some(k => k === q || (q.length >= 3 && k.startsWith(q)))) leagueTerms = leagueTerms.concat(terms);
    });
    const leagueHit = m => {
        const fa = searchNorm(htmlDecode(m.league)), en = searchNorm(m.leagueEn);
        if (leagueTerms.some(t => fa.includes(t) || (en && en.includes(t)))) return true;
        return q.length >= 3 && (fa.includes(q) || (en && en.includes(q)));
    };

    // ۲) تیم‌ها: بهترین امتیاز هر تیم
    const teams = new Map();   // key → { name, score, matches: [] }
    (allMatches || []).forEach(m => {
        [1, 2].forEach(side => {
            const names = teamNames(m, side);
            let best = 0;
            queries.forEach((qq, qi) => names.forEach(n => {
                let sc = nameScore(qq, n);
                if (sc && exactAlias && qi === 0) sc += 30;   // اسم کامل از روی اسم رایج
                if (sc > best) best = sc;
            }));
            if (!best) return;
            const display = side === 1 ? m.team1 : m.team2;
            const key = searchNorm(htmlDecode(display));
            let t = teams.get(key);
            if (!t) { t = { name: display, score: 0, matches: [], tkey: '', id: 0 }; teams.set(key, t); }
            t.score = Math.max(t.score, best);
            t.matches.push(m);
            if (!t.tkey) t.tkey = (side === 1 ? m.k1 : m.k2) || '';
            if (!t.id) t.id = (side === 1 ? m.id1 : m.id2) || 0;
        });
    });
    // تیم‌های پشتیبانی‌شده‌ای که در برنامه‌ی فعلی بازی ندارند هم پیدا شوند (بازی‌هایشان از فوتبالی گرفته می‌شود)
    SUPPORTED_TEAMS.forEach((row, idx) => {
        const key = searchNorm(row[0]);
        const names = [key, logoSlug(row[1]), ...(row[3] || []).map(searchNorm)].filter(Boolean);
        let best = 0;
        queries.forEach((qq, qi) => names.forEach(n => {
            let sc = nameScore(qq, n);
            if (sc && exactAlias && qi === 0) sc += 30;
            if (sc > best) best = sc;
        }));
        if (!best) return;
        let t = teams.get(key);
        if (!t) { t = { name: row[0], score: best, matches: [], tkey: '', id: 0 }; teams.set(key, t); }
        t.tkey = 'S' + idx;
        if (row[2] && row[2].length) t.id = Number(row[2][0]) || t.id;
        t.score = Math.max(t.score, best);
    });
    let teamList = [...teams.values()].sort((a, b) => b.score - a.score);
    if (teamList.length) {
        const top = teamList[0].score;
        teamList = teamList.filter(t => t.score >= Math.min(top, 60) && t.score >= top - 40).slice(0, 6);
    }
    // همه‌ی بازی‌های تیم (با شناسه‌ی تیم، تا بازی‌هایی که از فوتبالی رسیده‌اند هم حساب شوند)
    const matchesOf = t => {
        if (!t.tkey) return t.matches;
        const seen = new Set(t.matches.map(getMatchId));
        const out = t.matches.slice();
        (allMatches || []).forEach(m => {
            if ((m.k1 === t.tkey || m.k2 === t.tkey) && !seen.has(getMatchId(m))) { seen.add(getMatchId(m)); out.push(m); }
        });
        return out;
    };
    const teamBlocks = teamList.map((t, ti) => {
        const ms = matchesOf(t).sort((a, b) => getMatchDateTime(a) - getMatchDateTime(b));
        const finished = ms.filter(m => getMatchState(m, nowMs) === 'finished');
        const live = ms.filter(m => getMatchState(m, nowMs) === 'live');
        const next = ms.find(m => { const st = getMatchState(m, nowMs); return st === 'upcoming' || st === 'postponed'; });
        const lookup = ti < SEARCH_REMOTE_TEAMS;   // فقط چند تیم اول از فوتبالی کامل می‌شوند
        const rows = [];
        // بازی قبلی: اگر در بازه‌ی گرفته‌شده بود قطعاً آخرین بازی است؛ وگرنه از صفحه‌ی تیم در فوتبالی
        let prev = finished.length ? finished[finished.length - 1] : null;
        const prevReliable = prev && prev.date >= searchRangeStart();
        if (!prevReliable && lookup && t.id) {
            const st = teamPrevState.get(t.id);
            if (st !== 'done' && st !== 'failed') { ensureTeamPrev(t.id); prev = null; rows.push(['بازی قبلی', null, 'pending']); }
        }
        if (prev) rows.push(['بازی قبلی', prev]);
        live.forEach(m => rows.push(['زنده', m]));
        if (next) rows.push(['بازی بعدی', next]);
        else if (lookup && t.tkey) {
            const st = nextScanState.get(t.tkey);
            if (st !== 'done') { ensureNextScan(t.tkey); rows.push(['بازی بعدی', null, 'pending']); }
            else rows.push(['بازی بعدی', null, 'none']);
        }
        return { name: t.name, key: t.tkey || searchNorm(htmlDecode(t.name)), rows };
    }).filter(b => b.rows.some(r => r[1] || r[2] === 'pending'));

    const leagueMatches = leagueTerms.length || (!teamBlocks.length && q.length >= 3)
        ? (allMatches || []).filter(leagueHit).sort((a, b) => getMatchDateTime(a) - getMatchDateTime(b))
        : [];
    return { teamBlocks, leagueMatches };
}

// --- نتیجه‌ی بازی قبلی که در داده‌ی فعلی نیست: همان لحظه از فوتبالی گرفته می‌شود ---
// فقط در حافظه‌ی موقت می‌ماند (روزهای خارج از بازه در کش ذخیره نمی‌شوند، پس حجم کش زیاد نمی‌شود)
const searchTabState = new Map();     // tab → 'loading' | 'done' | 'failed'
const searchPendingIds = new Set();   // بازی‌هایی که به‌جای نتیجه اسکلتون دارند
const searchScoreArrived = new Set(); // نتیجه‌هایی که تازه رسیده‌اند (ظاهر شدن نرم)
function searchScorePending(m) {
    return !!searchKey && searchPendingIds.has(getMatchId(m));
}
function searchTabsOf(m) {
    const tabs = [String(m.date || '').replace(/-/g, '')];
    // بازی‌های بامدادی ممکن است در روز قبلِ فوتبالی ثبت شده باشند
    if (/^0[0-4]:/.test(String(m.time || ''))) {
        const d = getMatchDateTime(m); d.setDate(d.getDate() - 1);
        tabs.push(tabIdOf(d));
    }
    return tabs.filter(t => /^\d{8}$/.test(t));
}
function ensurePrevScores(list, nowMs) {
    const need = list.filter(m => getMatchState(m, nowMs) === 'finished' && !hasScore(m));
    const toFetch = new Set();
    need.forEach(m => {
        const id = getMatchId(m);
        const tabs = searchTabsOf(m);
        tabs.forEach(t => { if (!searchTabState.has(t)) toFetch.add(t); });
        if (tabs.some(t => toFetch.has(t) || searchTabState.get(t) === 'loading')) searchPendingIds.add(id);
        else searchPendingIds.delete(id);
    });
    if (!toFetch.size) return;
    const tabs = [...toFetch];
    tabs.forEach(t => searchTabState.set(t, 'loading'));
    Promise.allSettled(tabs.map(t => fbFetchTab(t).then(
        () => searchTabState.set(t, 'done'),
        err => {
            searchTabState.set(t, 'failed');
            console.warn('footballi tab failed:', t, err);
            // دفعه‌ی بعد دوباره امتحان شود
            setTimeout(() => { if (searchTabState.get(t) === 'failed') searchTabState.delete(t); }, 60000);
        }
    ))).then(() => {
        if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
        const ids = new Map((allMatches || []).map(m => [getMatchId(m), m]));
        [...searchPendingIds].forEach(id => {
            const m = ids.get(id);
            const still = m && searchTabsOf(m).some(t => searchTabState.get(t) === 'loading');
            if (still) return;
            searchPendingIds.delete(id);
            if (m && hasScore(m)) searchScoreArrived.add(id);
        });
        if (searchKey) renderSearchResults(true);
        searchScoreArrived.clear();
        refreshViews();
    });
}

function renderSearchResults(force) {
    if (fbDirty) { fbDirty = false; rebuildAllMatches(); }
    const nowMs = Date.now();
    const sig = searchKey + '|' + getDefaultLogo() + '|' + [...teamPrevState.values(), ...nextScanState.values()].join(',') + '|' + (allMatches || []).length + '|' + (allMatches || []).map(m => {
        const f = m.fb || {};
        return [getMatchId(m), getMatchState(m, nowMs), f.s1, f.s2, f.p1, f.p2].join('~');
    }).join('#');
    if (!force && sig === searchLastSig) return;
    searchLastSig = sig;

    const { teamBlocks, leagueMatches } = findSearchResults(searchKey);
    ensurePrevScores(teamBlocks.map(b => b.rows.filter(r => r[0] === 'بازی قبلی' && r[1]).map(r => r[1])).flat(), nowMs);
    const frag = document.createDocumentFragment();
    let idx = 0;
    const header = (text, cls) => {
        const h = document.createElement('div');
        h.className = cls;
        h.textContent = text;
        frag.appendChild(h);
    };

    const pendingNow = new Set();
    teamBlocks.forEach(b => {
        header(htmlDecode(b.name), 'search-group-title');
        b.rows.forEach(([label, m, status]) => {
            const rowKey = b.key + '|' + label;
            if (!m) {
                if (status === 'pending') {
                    pendingNow.add(rowKey);
                    header(label, 'date-header search-row-label');
                    frag.appendChild(searchSkeletonCard());
                } else {
                    header(label, 'date-header search-row-label');
                    const none = document.createElement('div');
                    none.className = 'search-none';
                    none.textContent = 'در چهار هفته‌ی آینده بازی‌ای ثبت نشده است';
                    frag.appendChild(none);
                }
                return;
            }
            header(label === 'زنده' ? 'زنده' : `${label} · ${getPersianDateLabel(m.date)}`, 'date-header search-row-label');
            const card = buildHomeMatchItem(m, nowMs, idx++ < HOME_HIGH_PRIO_CARDS ? 'high' : '');
            if (searchRowsPending.has(rowKey)) card.classList.add('card-in');
            frag.appendChild(card);
        });
    });
    searchRowsPending.clear();
    pendingNow.forEach(k => searchRowsPending.add(k));

    // هر رقابت جدا، با تیتر خودش و بازی‌ها به ترتیب روز
    const byLeague = new Map();
    leagueMatches.forEach(m => {
        const k = htmlDecode(m.league || 'سایر مسابقات');
        if (!byLeague.has(k)) byLeague.set(k, []);
        byLeague.get(k).push(m);
    });
    byLeague.forEach((list, leagueName) => {
        header(leagueName, 'search-group-title');
        let lastDate = '';
        list.forEach(m => {
            if (m.date !== lastDate) { header(getPersianDateLabel(m.date), 'date-header'); lastDate = m.date; }
            frag.appendChild(buildHomeMatchItem(m, nowMs, idx++ < HOME_HIGH_PRIO_CARDS ? 'high' : ''));
        });
    });

    frag.querySelectorAll && searchScoreArrived.size && frag.childNodes.forEach(n => {
        if (n.classList && n.classList.contains('match-item') && searchScoreArrived.has(n.dataset.matchId)) {
            const sc = n.querySelector('.fb-score'); if (sc) sc.classList.add('score-in');
        }
    });
    stashHomeList();
    matchListContainer.replaceChildren();
    if (!frag.childNodes.length) {
        matchListContainer.innerHTML = `
            <div class="empty-state search-empty">
                <p class="empty-state-text">مسابقه‌ای برای «${escHTML(searchRaw.trim())}» در برنامه‌ی فعلی پیدا نشد.</p>
            </div>`;
        return;
    }
    matchListContainer.appendChild(frag);
    markCachedLogos(matchListContainer);
}

// --- جستجوهای اخیر ---
function getRecentSearches() {
    try { const a = JSON.parse(lsGet(SEARCH_RECENT_KEY, '[]')); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; }
    catch (e) { return []; }
}
function saveRecentSearch(text) {
    text = String(text || '').trim().replace(/\s+/g, ' ');
    if (text.length < 2) return;
    const k = searchNorm(text);
    const list = getRecentSearches().filter(x => searchNorm(x) !== k);
    list.unshift(text);
    lsSet(SEARCH_RECENT_KEY, JSON.stringify(list.slice(0, SEARCH_RECENT_MAX)));
    renderRecentSearches();
}
function removeRecentSearch(text) {
    lsSet(SEARCH_RECENT_KEY, JSON.stringify(getRecentSearches().filter(x => x !== text)));
    renderRecentSearches();
}
function renderRecentSearches() {
    const box = document.getElementById('search-recent');
    if (!box) return;
    const list = getRecentSearches();
    box.hidden = !list.length;
    box.innerHTML = list.map(t => `
        <span class="search-chip" data-q="${escHTML(t)}">
            <button type="button" class="search-chip-text">${escHTML(t)}</button>
            <button type="button" class="search-chip-x" aria-label="حذف ${escHTML(t)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </span>`).join('');
}

// لیست صفحه‌ی اصلی موقع جستجو نگه داشته می‌شود تا بعد از بستن جستجو بدون رسم دوباره برگردد
let homeStash = null;
function stashHomeList() {
    if (homeStash || !homeLastSignature) return;
    if (matchListContainer.querySelector('.search-group-title, .search-empty')) return;
    homeStash = { nodes: [...matchListContainer.childNodes], sig: homeLastSignature };
}
function restoreHomeList() {
    if (homeStash) {
        matchListContainer.replaceChildren(...homeStash.nodes);
        homeLastSignature = homeStash.sig;
        homeStash = null;
        renderAllMatches(false);   // فقط اگر در این مدت چیزی عوض شده دوباره رسم می‌شود
    } else {
        homeLastSignature = '';
        renderAllMatches(true);
    }
}

function hasSearchResults() {
    return !!(searchKey && matchListContainer.querySelector('.match-item'));
}

(function initSearch() {
    const header = document.querySelector('.main-header');
    const openBtn = document.getElementById('search-open');
    const bar = document.getElementById('search-bar');
    const input = document.getElementById('search-input');
    const closeBtn = document.getElementById('search-close');
    const clearBtn = document.getElementById('search-clear');
    const recent = document.getElementById('search-recent');
    if (!header || !openBtn || !bar || !input) return;

    let typingTimer = 0, saveTimer = 0;

    function apply(text) {
        searchRaw = text;
        const k = searchNorm(text);
        if (clearBtn) clearBtn.hidden = !text;
        if (k === searchKey) return;
        searchKey = k;
        document.body.classList.toggle('is-searching-q', !!k);
        if (k) renderSearchResults(true);
        else restoreHomeList();
        if (window.scrollY > 0) window.scrollTo(0, 0);
    }

    let closing = false, closeTimer = 0, skipPop = false;

    function open() {
        if (closing) {   // وسط انیمیشن بستن دوباره باز شد
            closing = false; clearTimeout(closeTimer);
            header.classList.remove('is-search-closing');
        }
        if (header.classList.contains('is-search')) { input.focus(); return; }
        // یک مرحله در تاریخچه: دکمه‌ی برگشت مرورگر/موبایل جستجو را می‌بندد
        try { history.pushState({ footinoSearch: 1 }, ''); } catch (e) {}
        // جستجو روی لیست صفحه‌ی اصلی انجام می‌شود
        const homeTab = document.querySelector('.lg-item[data-tab="home"]');
        if (homeTab && homeTab.getAttribute('aria-current') !== 'page' && window.LiquidNav) {
            const items = [...document.querySelectorAll('.lg-item')];
            window.LiquidNav.select(items.indexOf(homeTab));
        }
        renderRecentSearches();
        prewarmSearchTabs();
        header.classList.add('is-search');
        bar.hidden = false;
        document.body.classList.add('is-searching');
        input.value = searchRaw;
        // فوکوس همزمان با کلیک تا کیبورد موبایل باز شود
        input.focus({ preventScroll: true });
    }

    // بستن نرم: اول نوار جستجو محو می‌شود، بعد هدر برمی‌گردد و لیست اصلی (از قبل نگه‌داشته‌شده) سر جایش می‌آید
    function close(fromPop) {
        if (!header.classList.contains('is-search') || closing) return;
        closing = true;
        clearTimeout(typingTimer); clearTimeout(saveTimer);
        if (searchRaw.trim() && hasSearchResults()) saveRecentSearch(searchRaw);
        input.blur();
        if (!fromPop && history.state && history.state.footinoSearch) {
            skipPop = true;
            history.back();
        }
        header.classList.add('is-search-closing');
        closeTimer = setTimeout(() => {
            closing = false;
            header.classList.remove('is-search', 'is-search-closing');
            bar.hidden = true;
            document.body.classList.remove('is-searching');
            header.classList.add('is-header-in');
            setTimeout(() => header.classList.remove('is-header-in'), 240);
            input.value = '';
            apply('');
        }, 160);
    }

    window.addEventListener('popstate', () => {
        if (skipPop) { skipPop = false; return; }
        if (header.classList.contains('is-search')) close(true);
    });

    openBtn.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', () => close());
    if (clearBtn) clearBtn.addEventListener('click', () => { input.value = ''; apply(''); input.focus(); });

    input.addEventListener('input', () => {
        clearTimeout(typingTimer); clearTimeout(saveTimer);
        const v = input.value;
        typingTimer = setTimeout(() => apply(v), 120);
        // بعد از مکث در نوشتن، اگر نتیجه داشت به جستجوهای اخیر اضافه شود
        saveTimer = setTimeout(() => {
            if (searchKey && hasSearchResults()) saveRecentSearch(input.value);
        }, 1800);
    });
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(typingTimer);
            apply(input.value);
            if (input.value.trim() && hasSearchResults()) saveRecentSearch(input.value);
            input.blur();
        } else if (e.key === 'Escape') {
            close();
        }
    });

    if (recent) recent.addEventListener('click', e => {
        const chip = e.target.closest('.search-chip');
        if (!chip) return;
        const q = chip.dataset.q;
        if (e.target.closest('.search-chip-x')) { removeRecentSearch(q); return; }
        input.value = q;
        clearTimeout(typingTimer);
        apply(q);
        saveRecentSearch(q);
    });
})();

document.addEventListener('DOMContentLoaded', () => {
    // CSS کامل غیرمسدودکننده بارگذاری می‌شود؛ رسم صفحات بعد از آماده شدنش (اندازه‌ها درست باشند)
    (window.__cssReady || Promise.resolve()).then(initApp);
});

function initApp() {
    loadTheme();
    syncThemeUI(getThemePref());
    loadMatches();
    initMatchday();
    startHeroTicker();

    // نوبار → جابه‌جایی صفحات
    const lgNav = document.getElementById('lg-nav');
    if (lgNav) {
        let pendingTab = null;
        lgNav.addEventListener('lg-change', e => {
            // اول فریم حرکت نوبار رسم شود، بعد صفحه عوض شود تا انیمیشن گیر نکند
            const first = pendingTab === null;
            pendingTab = e.detail.tab;
            if (!first) return;
            // صفحه وقتی عوض شود که نوبار تقریباً به مقصد رسیده؛ کار سنگین رسم صفحه وسط حرکت نوبار نیفتد
            setTimeout(() => {
                const t = pendingTab; pendingTab = null;
                showTab(t);
            }, 200);
        });
    }
}
