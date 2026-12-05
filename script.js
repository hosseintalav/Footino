const matchListContainer = document.getElementById('match-list');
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

// --- جابه‌جایی بین صفحات (خانه / روز بازی / تنظیمات) ---
const pages = {
    home: document.getElementById('page-home'),
    matchday: document.getElementById('page-matchday'),
    settings: document.getElementById('page-settings')
};

function showTab(tab) {
    for (const k in pages) {
        if (pages[k]) pages[k].hidden = (k !== tab);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
}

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
    if (m.live === true) return false;
    return getMatchDateTime(m).getTime() > Date.now();
}

function isMatchPast(m) {
    if (m.live === true) return false;
    return getMatchDateTime(m).getTime() < Date.now();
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

function getTeamColor(name) {
    return TEAM_COLORS[name] || '#666666';
}

// --- ۲. بارگذاری و رندر کردن مسابقات ---
async function loadMatches() {
    renderSkeletonLoaders();

    try {
        const response = await fetch('matches.json');
        allMatches = await response.json();

        await new Promise(resolve => setTimeout(resolve, 400));

        renderAllMatches();
        initCountdown();
        renderMatchday();

        setInterval(() => {
            renderAllMatches();
            initCountdown();
        }, 10000);

    } catch (error) {
        matchListContainer.innerHTML = `
            <div class="empty-state">
                <p class="empty-state-text">خطا در بارگذاری فایل مسابقات!</p>
                <img class="empty-state-icon" src="assets/no-match-logo.webp" alt="خطا در بارگذاری">
            </div>
        `;
        console.error(error);
        renderMatchday();
    }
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

function renderAllMatches() {
    matchListContainer.innerHTML = '';
    const now = new Date();
    const defaultLogo = getDefaultLogo();

    const filteredMatches = allMatches.filter(match => {
        const matchTime = getMatchDateTime(match);
        const timeDiff = now - matchTime;
        return timeDiff < 130 * 60 * 1000;
    });

    if (filteredMatches.length === 0) {
        matchListContainer.innerHTML = `
            <div class="empty-state">
                <p class="empty-state-text">فعلاً مسابقه‌ای نیست، به‌زودی برگرد!</p>
                <img class="empty-state-icon" src="assets/no-match-logo.webp" alt="بدون مسابقه">
            </div>
        `;
        return;
    }

    filteredMatches.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

    const groupedMatches = {};
    filteredMatches.forEach(match => {
        if (!groupedMatches[match.date]) groupedMatches[match.date] = [];
        groupedMatches[match.date].push(match);
    });

    for (const [date, matches] of Object.entries(groupedMatches)) {
        const dateHeader = document.createElement('div');
        dateHeader.className = 'date-header';
        dateHeader.textContent = getPersianDateLabel(date);
        matchListContainer.appendChild(dateHeader);

        matches.forEach(match => {
            const matchId = getMatchId(match);
            const div = document.createElement('div');
            div.className = 'match-item';
            div.dataset.matchId = matchId;

            const matchTime = getMatchDateTime(match);
            const isLive = now >= matchTime && (now - matchTime) < 130 * 60 * 1000;

            const centerContent = isLive
                ? `<span class="live-status"><i class="fas fa-circle" style="font-size: 7px;"></i> درحال پخش</span>`
                : `<span class="match-time">${match.time}</span>`;

            const isClubClass = match.isClub ? 'is-club' : '';

            // لوگوی مناسب تم فعلی برای هر تیم
            const team1Logo = getTeamLogo(match.team1Image);
            const team2Logo = getTeamLogo(match.team2Image);

            div.innerHTML = `
                <div class="team-side" style="justify-content: flex-end;">
                    <span class="team-name">${match.team1}</span>
                    <div class="flag-wrapper ${isClubClass}">
                        <div class="flag-backdrop" style="background-image: url('${team1Logo}');" onerror="this.style.display='none'"></div>
                        <img class="flag-front" src="${team1Logo}" alt="${match.team1}"
                             onerror="if(!this.dataset.fb){this.dataset.fb='1'; this.src='${defaultLogo}';} else {this.style.visibility='hidden';}">
                    </div>
                </div>

                <div class="match-center">
                    ${centerContent}
                    <span class="match-league">${match.league}</span>
                </div>

                <div class="team-side" style="justify-content: flex-start;">
                    <div class="flag-wrapper ${isClubClass}">
                        <div class="flag-backdrop" style="background-image: url('${team2Logo}');" onerror="this.style.display='none'"></div>
                        <img class="flag-front" src="${team2Logo}" alt="${match.team2}"
                             onerror="if(!this.dataset.fb){this.dataset.fb='1'; this.src='${defaultLogo}';} else {this.style.visibility='hidden';}">
                    </div>
                    <span class="team-name">${match.team2}</span>
                </div>
            `;
            matchListContainer.appendChild(div);
        });
    }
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
function initCountdown() {
    if (countdownInterval) clearInterval(countdownInterval);

    const nowTime = new Date().getTime();
    const defaultLogo = getDefaultLogo();

    const targetMatch = allMatches.find(match => {
        if (!match.countdown) return false;
        const matchStartTime = getMatchDateTime(match).getTime();
        return matchStartTime > nowTime;
    });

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
    img1.src = team1Logo;
    img1.alt = targetMatch.team1;
    blur1.style.backgroundImage = `url('${team1Logo}')`;
    img1.onerror = () => {
        img1.src = defaultLogo;
    };

    const img2 = document.getElementById('cd-flag2');
    const blur2 = document.getElementById('cd-flag2-blur');
    const team2Logo = getTeamLogo(targetMatch.team2Image);
    img2.src = team2Logo;
    img2.alt = targetMatch.team2;
    blur2.style.backgroundImage = `url('${team2Logo}')`;
    img2.onerror = () => {
        img2.src = defaultLogo;
    };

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
let mdSwipeSet = false;

function initMatchday() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    mdSelectedDate = today;
    mdSelectedDateStr = toDateStr(today);

    mdStripDates = [];
    for (let i = -2; i <= 3; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        mdStripDates.push(d);
    }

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

    setupMatchdaySwipe();

    buildDateStrip();
    renderMatchday();
}

function setupMatchdaySwipe() {
    if (mdSwipeSet) return;
    const page = document.getElementById('page-matchday');
    if (!page) return;
    mdSwipeSet = true;

    let startX = 0, startY = 0, active = false, startTarget = null;

    page.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        startTarget = e.target;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        active = true;
    }, { passive: true });

    page.addEventListener('touchend', e => {
        if (!active) return;
        active = false;
        if (!startTarget) return;
        // کاروسل و نوار تاریخ نباید روز را عوض کنند
        if (startTarget.closest('.md-dates, .match-card, .md-hero-carousel, .md-carousel-dots')) return;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            const delta = dx < 0 ? 1 : -1;
            const nd = new Date(mdSelectedDate);
            nd.setDate(mdSelectedDate.getDate() + delta);
            selectMatchdayDate(nd);
        }
    }, { passive: true });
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

    const faDay = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' });
    const faNum = new Intl.DateTimeFormat('fa-IR', { day: 'numeric' });

    box.innerHTML = mdStripDates.map(d => {
        const ds = toDateStr(d);
        const isToday = ds === todayStr;
        const isSelected = ds === mdSelectedDateStr;
        // برچسب ویژه برای دیروز / امروز / فردا
        let name = faDay.format(d);
        if (ds === yesterdayStr) name = 'دیروز';
        else if (ds === todayStr) name = 'امروز';
        else if (ds === tomorrowStr) name = 'فردا';
        const isNamed = (ds === yesterdayStr || ds === todayStr || ds === tomorrowStr);
        return `<button type="button" class="md-day ${isToday ? 'is-today' : ''}" data-date="${ds}" aria-pressed="${isSelected}">
            <span class="md-day-name ${isNamed ? 'is-named' : ''}">${name}</span>
            <span class="md-day-num">${faNum.format(d)}</span>
        </button>`;
    }).join('');
}

function updateStripSelection() {
    document.querySelectorAll('.md-day').forEach(btn => {
        btn.setAttribute('aria-pressed', btn.dataset.date === mdSelectedDateStr);
    });
}

function selectMatchdayDate(d) {
    if (!d) return;
    d.setHours(0, 0, 0, 0);
    mdSelectedDate = d;
    mdSelectedDateStr = toDateStr(d);

    const inStrip = mdStripDates.some(sd => toDateStr(sd) === mdSelectedDateStr);
    if (!inStrip) {
        mdStripDates = [];
        for (let i = -2; i <= 3; i++) {
            const dd = new Date(d);
            dd.setDate(d.getDate() + i);
            mdStripDates.push(dd);
        }
        buildDateStrip();
    } else {
        updateStripSelection();
    }

    renderMatchday();
}

function renderMatchday() {
    const label = document.getElementById('md-selected-date');
    const timeline = document.getElementById('md-timeline');
    const importantWrap = document.getElementById('md-important-wrap');
    const timelineTitle = document.getElementById('md-timeline-title');
    if (!timeline) return;

    if (label && mdSelectedDate) {
        const fa = new Intl.DateTimeFormat('fa-IR', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        label.textContent = fa.format(mdSelectedDate);
    }

    const dayMatches = (allMatches || []).filter(m => m.date === mdSelectedDateStr);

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
        g.matches.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    });
    groups.sort((a, b) => {
        const ta = Math.min(...a.matches.map(m => getMatchDateTime(m).getTime()));
        const tb = Math.min(...b.matches.map(m => getMatchDateTime(m).getTime()));
        return ta - tb;
    });

    timeline.innerHTML = groups.map(g => `
      <section class="md-league-group">
        <header class="md-league-head">
          <span class="md-league-name">${g.league}</span>
        </header>
        ${g.matches.map(m => buildMatchCardHTML(m, { isPast: isMatchPast(m), hideLeague: true })).join('')}
      </section>`).join('');
}

// --- سازنده کارت مسابقه برای تایم‌لاین روز بازی ---
function buildMatchCardHTML(m, opts = {}) {
    const c1 = getTeamColor(m.team1);
    const c2 = getTeamColor(m.team2);
    const isLive = m.live === true;
    const isPast = opts.isPast === true;
    const cls = ['match-card', isPast ? 'is-past' : ''].filter(Boolean).join(' ');

    const centerHTML = isLive
        ? `<div class="match-main live"><span class="live-dot"></span>در جریان</div>`
        : `<div class="match-main">${m.time || '—'}</div>`;

    const logo1 = getTeamLogo(m.team1Image);
    const logo2 = getTeamLogo(m.team2Image);
    const fb = getDefaultLogo();

    return `
      <article class="${cls}" style="--c1:${c1};--c2:${c2}" data-match-id="${getMatchId(m)}">
        <div class="team home">
          <span class="team-name">${m.team1}</span>
          <img class="crest" src="${logo1}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fb}'">
        </div>
        <div class="match-center">
          ${centerHTML}
          ${opts.hideLeague ? '' : `<div class="match-league">${m.league || ''}</div>`}
        </div>
        <div class="team away">
          <img class="crest" src="${logo2}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fb}'">
          <span class="team-name">${m.team2}</span>
        </div>
      </article>`;
}

// --- سازنده اسلاید بزرگ بازی مهم (کاروسل) ---
function buildHeroSlideHTML(m) {
    const isLive = m.live === true;
    const isPast = isMatchPast(m);
    const target = getMatchDateTime(m).getTime();
    const logo1 = getTeamLogo(m.team1Image);
    const logo2 = getTeamLogo(m.team2Image);
    const fb = getDefaultLogo();
    const onerr = `this.onerror=null;this.src='${fb}'`;

    // ساعت در مرکز افقی کارت (وسط، بین دو تیم)
    let centerHTML = '';
    if (isLive) {
        centerHTML = `<div class="md-hero-live"><span class="live-dot"></span>در جریان</div>`;
    } else {
        centerHTML = `<div class="md-hero-time${isPast ? ' is-past' : ''}">${m.time || '—'}</div>`;
    }

    // شمارش معکوس در پایین کارت (فقط بازی‌های پیش‌رو)
    let bottomHTML = '';
    if (!isLive && !isPast) {
        bottomHTML = `
          <div class="md-hero-bottom">
            <div class="md-hero-cd" data-target="${target}">
              <div class="md-hc-seg"><b data-cd="d">--</b><small>روز</small></div>
              <span class="md-hc-sep">:</span>
              <div class="md-hc-seg"><b data-cd="h">--</b><small>ساعت</small></div>
              <span class="md-hc-sep">:</span>
              <div class="md-hc-seg"><b data-cd="m">--</b><small>دقیقه</small></div>
              <span class="md-hc-sep">:</span>
              <div class="md-hc-seg"><b data-cd="s">--</b><small>ثانیه</small></div>
            </div>
          </div>`;
    }

    // لوگو بدون پس‌زمینه دایره‌ای
    const logo = (src, alt) =>
        `<img class="md-hero-logo" src="${src}" alt="${alt}" loading="lazy" onerror="${onerr}">`;

    return `
      <article class="md-hero-slide">
        <div class="md-hero-card${isPast ? ' is-past' : ''}">
          <div class="md-hero-main">
            <div class="md-hero-team">
              ${logo(logo1, m.team1)}
              <span class="md-hero-team-name">${m.team1}</span>
            </div>
            <div class="md-hero-center">${centerHTML}</div>
            <div class="md-hero-team">
              ${logo(logo2, m.team2)}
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

        // توقف چرخش خودکار هنگام هاور یا فوکوس
        carouselEl.addEventListener('mouseenter', () => { paused = true; });
        carouselEl.addEventListener('mouseleave', () => { paused = false; });
        carouselEl.addEventListener('focusin', () => { paused = true; });
        carouselEl.addEventListener('focusout', () => { paused = false; });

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
        if (!trackEl || count <= 1) return;
        const active = isViewActive() && !paused && !dragging;
        if (!active) { lastTs = 0; return; }
        if (!lastTs) { lastTs = ts; return; }
        remaining -= (ts - lastTs);
        lastTs = ts;
        if (remaining <= 0) {
            remaining = INTERVAL;
            goTo(idx + 1);
        }
        updateFill();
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
        idx = ((i % count) + count) % count;
        remaining = INTERVAL;
        applyTransform(true);
        updateDots();
    }

    function next() { goTo(idx + 1); }
    function prev() { goTo(idx - 1); }

    function build(matches) {
        ensureChrome();
        if (!trackEl || !dotsEl) return;
        count = matches.length;

        trackEl.innerHTML = matches.map(buildHeroSlideHTML).join('');

        if (count > 1) {
            dotsEl.style.display = 'flex';
            dotsEl.innerHTML = matches.map((m, i) =>
                `<button type="button" class="md-dot" aria-label="بازی مهم ${FA(i + 1)}"><span class="md-dot-fill"></span></button>`
            ).join('');
        } else {
            dotsEl.style.display = 'none';
            dotsEl.innerHTML = '';
        }

        idx = 0;
        remaining = INTERVAL;
        applyTransform(false);
        updateDots();
        tickHeroCountdowns();
    }

    function destroy() {
        if (trackEl) trackEl.innerHTML = '';
        if (dotsEl) { dotsEl.innerHTML = ''; dotsEl.style.display = 'none'; }
        count = 0;
        idx = 0;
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

// --- ۴. مدیریت تم ---
const themeToggleBtn = document.getElementById('theme-toggle');
const themeIcon = document.querySelector('.theme-icon');

function syncThemeUI() {
    const t = document.documentElement.getAttribute('data-theme') || 'dark';
    document.querySelectorAll('[data-theme-pick]').forEach(b =>
        b.setAttribute('aria-pressed', String(b.dataset.themePick === t)));
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#1C1C1C' : '#F5F5F5');
}

function applyTheme(theme) {
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);

    const themeColorMeta = document.getElementById('theme-color-meta');
    if (themeColorMeta) {
        themeColorMeta.setAttribute('content', theme === 'dark' ? '#1C1C1C' : '#F5F5F5');
    }

    if (theme === 'dark') {
        themeIcon.className = 'fas fa-sun theme-icon';
    } else {
        themeIcon.className = 'fas fa-moon theme-icon';
    }
    localStorage.setItem('theme', theme);
    syncThemeUI();
}

function refreshAfterThemeChange() {
    renderAllMatches();
    initCountdown();
    renderMatchday();
}

function loadTheme() {
    const savedTheme = localStorage.getItem('theme');
    const theme = savedTheme || 'dark';
    document.documentElement.setAttribute('data-theme', theme);

    const themeColorMeta = document.getElementById('theme-color-meta');
    if (themeColorMeta) {
        themeColorMeta.setAttribute('content', theme === 'dark' ? '#1C1C1C' : '#F5F5F5');
    }

    if (theme === 'dark') {
        themeIcon.className = 'fas fa-sun theme-icon';
    } else {
        themeIcon.className = 'fas fa-moon theme-icon';
    }
}

// انتخاب تم از صفحه تنظیمات
function setThemeFromSettings(t) {
    if (t !== 'dark' && t !== 'light') return;
    applyTheme(t);
    refreshAfterThemeChange();
}

// --- تغییر تم با انیمیشن نرم و ساده (چرخش ملایم آیکون) ---
function toggleThemeWithAnimation() {
    const html = document.documentElement;
    const currentTheme = html.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

    // چرخش ملایم آیکون
    themeIcon.style.transition = 'transform 0.4s ease';
    themeIcon.style.transform = 'rotate(180deg)';

    setTimeout(() => {
        // تعویض تم + رندر مجدد لوگوها با تم جدید
        applyTheme(newTheme);
        refreshAfterThemeChange();

        // برگرداندن آیکون
        themeIcon.style.transform = 'rotate(0deg)';

        setTimeout(() => {
            themeIcon.style.transition = 'none';
        }, 400);
    }, 200);
}

themeToggleBtn.addEventListener('click', toggleThemeWithAnimation);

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
    nav.addEventListener('pointercancel', () => {
        dragging = false;
        nav.classList.remove('is-grab', 'is-drag');
        select(idx);
    });
    items.forEach((b, i) => b.addEventListener('click', e => { if (e.detail === 0) select(i); }));

    new ResizeObserver(build).observe(nav);
    build();
    window.LiquidNav = { select };
})();

// --- راه‌اندازی اولیه ---
document.addEventListener('DOMContentLoaded', () => {
    loadTheme();
    syncThemeUI();
    loadMatches();
    initMatchday();
    startHeroTicker();

    // نوبار → جابه‌جایی صفحات
    const lgNav = document.getElementById('lg-nav');
    if (lgNav) {
        lgNav.addEventListener('lg-change', e => showTab(e.detail.tab));
    }
});
