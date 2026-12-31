/* =========================================================
   فوتینو — صفحه‌ی خبر
   ---------------------------------------------------------
   منبع خبرها: API عمومی سایت فوتبالی (api.footballi.net)
   - لیست خبرها:   /api/v2/news            (صفحه‌بندی با cursor)
   - متن کامل خبر: /api/v2/news/{news_id}

   نوع خبر در فوتبالی:
     type = 1  ویدیو      (نمایش داده نمی‌شود)
     type = 2  داخلی
     type = 3  خارجی

   همه‌چیز فقط در حافظه‌ی موقت نگه داشته می‌شود
   (هیچ داده‌ای در localStorage ذخیره نمی‌شود).
   ========================================================= */

(function () {
    'use strict';

    // ---------- تنظیمات ----------
    const API_BASE = 'https://api.footballi.net/api/v2';
    const MIN_ITEMS_PER_VIEW = 8;        // اگر در یک دسته کمتر از این خبر بود، صفحه‌ی بعد خودکار گرفته شود
    const MAX_AUTO_PAGES = 4;            // حداکثر چند صفحه پشت‌سرهم به‌صورت خودکار
    const REFRESH_AFTER_MS = 10 * 60 * 1000;   // با باز کردن دوباره‌ی صفحه بعد از ۱۰ دقیقه، خبرها تازه شوند
    const REQUEST_TIMEOUT_MS = 15000;
    const ARTICLE_CACHE_LIMIT = 30;

    const TYPE_DOMESTIC = 2;
    const TYPE_FOREIGN = 3;

    // خبرهای ورزش‌های دیگر (بر اساس برچسب‌های خبر) کنار گذاشته می‌شوند
    const OTHER_SPORTS = /(^|[\s\u200c])(فوتسال|فوتبال ساحلی|تنیس|کشتی|والیبال|بسکتبال|هندبال|تکواندو|کاراته|جودو|وزنه‌برداری|بوکس|ووشو|دوومیدانی|شنا|المپیک|پارالمپیک|فرمول ?یک|موتوجی‌پی|اسنوکر|شطرنج)([\s\u200c]|$)/;

    // ---------- وضعیت ----------
    const state = {
        items: [],            // همه‌ی خبرهای گرفته‌شده (بعد از فیلتر)
        ids: new Set(),       // برای جلوگیری از تکرار
        cursor: null,         // cursor صفحه‌ی بعد
        done: false,          // صفحه‌ی دیگری نیست
        loading: false,
        error: false,
        loadedAt: 0,
        category: 'all'       // all | domestic | foreign
    };
    const articleCache = new Map();   // news_id -> { details, relatives }

    // ---------- المان‌ها ----------
    const page = document.getElementById('page-news');
    if (!page) return;
    const listEl = document.getElementById('news-list');
    const catsEl = document.getElementById('news-cats');
    const sentinel = document.getElementById('news-sentinel');
    const articleEl = document.getElementById('news-article');
    const articleBody = document.getElementById('news-article-body');
    const articleBack = document.getElementById('news-article-back');
    const articleBar = document.getElementById('news-article-bar');
    const progressEl = document.getElementById('news-progress');

    // =========================================================
    //  ابزارهای کمکی
    // =========================================================

    function escapeHtml(text) {
        return String(text == null ? '' : text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // درخواست JSON با محدودیت زمان
    async function getJson(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    }

    // «۵ دقیقه پیش»، «۲ ساعت پیش»، «دیروز» یا تاریخ شمسی
    const faNumber = new Intl.NumberFormat('fa-IR');
    const faDate = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long' });
    const faTime = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' });

    function timeAgo(seconds) {
        if (!seconds) return '';
        const diffMin = Math.floor((Date.now() / 1000 - seconds) / 60);
        if (diffMin < 1) return 'لحظاتی پیش';
        if (diffMin < 60) return faNumber.format(diffMin) + ' دقیقه پیش';
        const diffHour = Math.floor(diffMin / 60);
        if (diffHour < 24) return faNumber.format(diffHour) + ' ساعت پیش';
        if (diffHour < 48) return 'دیروز';
        return faDate.format(new Date(seconds * 1000));
    }

    function fullDate(seconds) {
        if (!seconds) return '';
        const d = new Date(seconds * 1000);
        return faDate.format(d) + '، ساعت ' + faTime.format(d);
    }

    function categoryLabel(type) {
        return type === TYPE_FOREIGN ? 'خارجی' : 'داخلی';
    }

    // نام منبع در هیچ‌جای متن‌ها نمایش داده نمی‌شود.
    // فقط عبارت‌های مشخصِ معرفی منبع حذف می‌شوند؛ صفتِ «فوتبالی» در جمله‌ها (مثل «زندگی فوتبالی») دست نمی‌خورد.
    const SOURCE_PHRASES = [
        [/پایگاه خبری فوتبالی\s*[-–]?\s*/g, ''],
        [/به گزارش (سایت |خبرنگار )?فوتبالی\s*[،,]?\s*/g, ''],
        [/(گفت[\s\u200c]?و[\s\u200c]?گو|مصاحبه)(\s+اختصاصی)?\s+(با|به)\s+فوتبالی/g, '$1$2 با رسانه‌ها'],
        [/اختصاصی فوتبالی/g, 'اختصاصی'],
        [/خبرنگار فوتبالی/g, 'خبرنگار'],
        [/\s*[-–|]\s*فوتبالی\s*$/g, '']   // مثل «... | فوتبالی» در انتهای عنوان
    ];

    function removeSourceName(text) {
        let out = String(text == null ? '' : text);
        SOURCE_PHRASES.forEach(([pattern, replacement]) => { out = out.replace(pattern, replacement); });
        return out;
    }

    function coverOf(item) {
        if (item.cover_url) return item.cover_url;
        const main = (item.news_image || []).find(img => img.is_main) || (item.news_image || [])[0];
        return main ? main.url : '';
    }

    // آیا این خبر در صفحه نمایش داده شود؟
    function isFootballNews(item) {
        if (item.type !== TYPE_DOMESTIC && item.type !== TYPE_FOREIGN) return false;   // ویدیو و غیره
        const tags = (item.news_tags || []).map(t => t.name || '');
        if (!tags.length && item.tags) tags.push(...String(item.tags).split(','));
        return !tags.some(tag => OTHER_SPORTS.test(tag.trim()));
    }

    function matchesCategory(item) {
        if (state.category === 'domestic') return item.type === TYPE_DOMESTIC;
        if (state.category === 'foreign') return item.type === TYPE_FOREIGN;
        return true;
    }

    function visibleItems() {
        return state.items.filter(matchesCategory);
    }

    // =========================================================
    //  گرفتن لیست خبرها
    // =========================================================

    async function loadNextPage() {
        if (state.loading || state.done) return false;
        state.loading = true;
        state.error = false;
        renderFooter();

        try {
            const url = API_BASE + '/news' + (state.cursor ? '?cursor=' + encodeURIComponent(state.cursor) : '');
            const json = await getJson(url);
            const list = Array.isArray(json && json.data) ? json.data : [];

            list.forEach(item => {
                if (!item || state.ids.has(item.news_id) || !isFootballNews(item)) return;
                state.ids.add(item.news_id);
                state.items.push(item);
            });

            const nextCursor = json && json.meta && json.meta.cursor;
            if (!list.length || !nextCursor || nextCursor === state.cursor) state.done = true;
            state.cursor = nextCursor || null;
            state.loadedAt = Date.now();
            return true;
        } catch (e) {
            state.error = true;
            return false;
        } finally {
            state.loading = false;
            renderList();
        }
    }

    // اگر دسته‌ی فعلی خبر کمی دارد، چند صفحه‌ی بعد هم گرفته شود
    async function fillCurrentCategory() {
        let pages = 0;
        while (!state.done && !state.error && visibleItems().length < MIN_ITEMS_PER_VIEW && pages < MAX_AUTO_PAGES) {
            pages++;
            const ok = await loadNextPage();
            if (!ok) break;
        }
    }

    // شروع از اول (اولین ورود یا تازه‌سازی)
    async function reload() {
        const old = { items: state.items, ids: state.ids };
        state.items = [];
        state.ids = new Set();
        state.cursor = null;
        state.done = false;

        // تا رسیدن خبرهای تازه، خبرهای قبلی روی صفحه می‌مانند
        if (old.items.length) {
            state.items = old.items;
            state.ids = old.ids;
            state.loading = true;
            try {
                const json = await getJson(API_BASE + '/news');
                const list = Array.isArray(json && json.data) ? json.data : [];
                state.items = [];
                state.ids = new Set();
                list.forEach(item => {
                    if (!item || state.ids.has(item.news_id) || !isFootballNews(item)) return;
                    state.ids.add(item.news_id);
                    state.items.push(item);
                });
                state.cursor = (json && json.meta && json.meta.cursor) || null;
                state.done = !list.length || !state.cursor;
                state.loadedAt = Date.now();
            } catch (e) {
                // اگر تازه‌سازی نشد، همان خبرهای قبلی می‌مانند
                state.done = false;
            } finally {
                state.loading = false;
                renderList();
            }
            return fillCurrentCategory();
        }

        renderList();
        await loadNextPage();
        return fillCurrentCategory();
    }

    // =========================================================
    //  نمایش لیست
    // =========================================================

    function newsCardHTML(item) {
        const cover = coverOf(item);
        return `
            <article class="news-card" data-id="${item.news_id}" tabindex="0" role="button">
                <div class="news-card-img">
                    ${cover ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" decoding="async">` : ''}
                </div>
                <div class="news-card-body">
                    <h2 class="news-card-title">${escapeHtml(removeSourceName(item.title))}</h2>
                    <div class="news-meta">
                        <span class="news-badge">${categoryLabel(item.type)}</span>
                        <span>${timeAgo(item.published_at || item.created_at)}</span>
                    </div>
                </div>
            </article>`;
    }

    function skeletonCardHTML() {
        return `
            <div class="news-card is-skeleton" aria-hidden="true">
                <div class="news-card-img skeleton-element"></div>
                <div class="news-card-body">
                    <div class="skeleton-element news-skel-line"></div>
                    <div class="skeleton-element news-skel-line is-short"></div>
                </div>
            </div>`;
    }

    function renderList() {
        const items = visibleItems();

        if (!items.length) {
            if (state.loading || (!state.loadedAt && !state.error)) {
                listEl.innerHTML = skeletonCardHTML() + skeletonCardHTML() + skeletonCardHTML();
            } else if (state.error) {
                listEl.innerHTML = `
                    <div class="md-empty news-message">
                        <div class="md-empty-title">خبرها دریافت نشد</div>
                        <div class="md-empty-sub">اتصال اینترنت را بررسی کنید.</div>
                        <button type="button" class="news-retry" data-action="retry">تلاش دوباره</button>
                    </div>`;
            } else {
                listEl.innerHTML = `
                    <div class="md-empty news-message">
                        <div class="md-empty-title">خبری پیدا نشد</div>
                    </div>`;
            }
            renderFooter();
            return;
        }

        listEl.innerHTML = items.map(newsCardHTML).join('');
        renderFooter();
    }

    // پایین لیست: اسکلتون در حال بارگذاری / دکمه‌ی تلاش دوباره
    function renderFooter() {
        if (!sentinel) return;
        const hasItems = visibleItems().length > 0;
        if (hasItems && state.loading) {
            sentinel.innerHTML = skeletonCardHTML();
        } else if (hasItems && state.error) {
            sentinel.innerHTML = '<button type="button" class="news-retry" data-action="more">دریافت خبرهای بیشتر</button>';
        } else {
            sentinel.innerHTML = '';
        }
    }

    // =========================================================
    //  دسته‌بندی‌ها
    // =========================================================

    function selectCategory(category) {
        if (category === state.category) return;
        state.category = category;
        catsEl.querySelectorAll('.news-cat').forEach(btn => {
            btn.setAttribute('aria-pressed', btn.dataset.cat === category);
        });
        renderList();
        window.scrollTo({ top: 0 });
        fillCurrentCategory();
    }

    // =========================================================
    //  صفحه‌ی کامل خبر
    // =========================================================

    // فقط تگ‌های امن متن خبر نگه داشته می‌شوند
    const ALLOWED_TAGS = new Set(['P', 'BR', 'A', 'STRONG', 'B', 'EM', 'I', 'U', 'H2', 'H3', 'H4',
        'UL', 'OL', 'LI', 'BLOCKQUOTE', 'IMG', 'FIGURE', 'FIGCAPTION', 'SPAN']);
    const REMOVE_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM',
        'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'NOSCRIPT', 'SVG', 'VIDEO', 'AUDIO']);

    function sanitizeBody(html) {
        const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
        const root = doc.body.firstElementChild;

        function clean(node) {
            [...node.childNodes].forEach(child => {
                if (child.nodeType === Node.COMMENT_NODE) { child.remove(); return; }
                if (child.nodeType !== Node.ELEMENT_NODE) return;

                const tag = child.tagName;
                if (REMOVE_WITH_CONTENT.has(tag)) { child.remove(); return; }

                clean(child);

                // لینک‌های خودکار نام تیم/بازیکن در فوتبالی به متن ساده تبدیل می‌شوند
                const isAutoLink = tag === 'A' && child.getAttribute('data-type') === 'linked-text';
                if (!ALLOWED_TAGS.has(tag) || isAutoLink || tag === 'SPAN') {
                    child.replaceWith(...child.childNodes);
                    return;
                }

                // همه‌ی ویژگی‌ها پاک می‌شوند، جز چند ویژگی امن
                const href = child.getAttribute('href');
                const src = child.getAttribute('src');
                [...child.attributes].forEach(attr => child.removeAttribute(attr.name));

                if (tag === 'A') {
                    if (href && /^https?:\/\//i.test(href)) {
                        child.setAttribute('href', href);
                        child.setAttribute('target', '_blank');
                        child.setAttribute('rel', 'noopener noreferrer');
                    } else {
                        child.replaceWith(...child.childNodes);
                    }
                } else if (tag === 'IMG') {
                    if (src && /^https:\/\//i.test(src)) {
                        child.setAttribute('src', src);
                        child.setAttribute('alt', '');
                        child.setAttribute('loading', 'lazy');
                        child.setAttribute('decoding', 'async');
                    } else {
                        child.remove();
                    }
                }
            });
        }
        clean(root);

        // حذف نام منبع از متن خبر
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            node.textContent = removeSourceName(node.textContent);
        }

        root.querySelectorAll('p').forEach(p => {
            // پاراگراف‌های خالی (فاصله‌گذاری فوتبالی) حذف می‌شوند
            if (!p.textContent.replace(/\u00a0/g, ' ').trim() && !p.querySelector('img')) {
                p.remove();
                return;
            }
            // فاصله‌ی اضافه‌ی ابتدای پاراگراف حذف می‌شود
            const first = p.firstChild;
            if (first && first.nodeType === Node.TEXT_NODE) first.textContent = first.textContent.replace(/^[\s\u00a0]+/, '');
        });

        decorateBody(root);
        return root.innerHTML;
    }

    // آیکون نقل قول (SVG درون‌خطی)
    const QUOTE_ICON = '<svg class="news-quote-icon" viewBox="0 0 24 24" aria-hidden="true">'
        + '<path d="M10 7H6.5A2.5 2.5 0 0 0 4 9.5V13a2 2 0 0 0 2 2h2.5v1.5A2.5 2.5 0 0 1 6 19"/>'
        + '<path d="M20 7h-3.5A2.5 2.5 0 0 0 14 9.5V13a2 2 0 0 0 2 2h2.5v1.5A2.5 2.5 0 0 1 16 19"/></svg>';

    // ظاهر متن خبر: پاراگراف اول برجسته، نقل‌قول‌ها به شکل کارت
    function decorateBody(root) {
        const doc = root.ownerDocument;

        // ۱. پاراگراف اول (لید) برجسته می‌شود
        const lede = root.querySelector('p');
        if (lede) {
            lede.classList.add('news-lede');
        }

        // ۲. پاراگرافی که کلاً داخل « » است، نقل قول است
        root.querySelectorAll('p').forEach(p => {
            const text = p.textContent.replace(/\u00a0/g, ' ').trim();
            const match = text.match(/^«([^«»]{15,})»[.!؟?\s]*$/);
            if (!match || p === lede) return;

            const quote = doc.createElement('blockquote');
            quote.className = 'news-quote';
            quote.innerHTML = QUOTE_ICON;
            const inner = doc.createElement('p');
            inner.textContent = match[1].trim();
            quote.appendChild(inner);

            // اگر پاراگراف قبلی با «:» تمام شده (مثلاً «او گفت:»)، گوینده زیر نقل قول می‌آید
            const prev = p.previousElementSibling;
            p.replaceWith(quote);
            if (prev && prev.tagName === 'P' && /[:：]\s*$/.test(prev.textContent.trim())) {
                prev.classList.add('news-quote-intro');
            }
        });

        // ۳. نقل‌قول‌هایی که خود فوتبالی با blockquote نوشته
        root.querySelectorAll('blockquote:not(.news-quote)').forEach(q => {
            q.classList.add('news-quote');
            q.insertAdjacentHTML('afterbegin', QUOTE_ICON);
        });
    }

    // زمان تقریبی مطالعه (حدود ۲۰۰ کلمه در دقیقه)
    function readingTime(html) {
        const text = String(html || '').replace(/<[^>]+>/g, ' ');
        const words = text.split(/\s+/).filter(Boolean).length;
        return Math.max(1, Math.round(words / 200));
    }

    function articleHeaderHTML(item, body) {
        const cover = coverOf(item);
        const minutes = body ? `<span class="news-dot"></span><span>${faNumber.format(readingTime(body))} دقیقه مطالعه</span>` : '';
        return `
            ${cover ? `<img class="news-article-cover" src="${escapeHtml(cover)}" alt="">` : ''}
            <div class="news-meta news-article-meta">
                <span class="news-badge">${categoryLabel(item.type)}</span>
                <span>${fullDate(item.published_at || item.created_at)}</span>
                ${minutes}
            </div>
            <h1 class="news-article-title">${escapeHtml(removeSourceName(item.title))}</h1>`;
    }

    // برچسب‌های خبر
    function tagsHTML(item) {
        const HIDDEN_TAGS = ['پیشنهاد سردبیر', 'اختصاصی'];   // برچسب‌های داخلی فوتبالی
        const tags = (item.news_tags || [])
            .map(t => t.name)
            .filter(name => name && !HIDDEN_TAGS.includes(name.trim()) && !/فوتبالی/.test(name))
            .slice(0, 8);
        if (!tags.length) return '';
        return `<div class="news-tags">${tags.map(t => `<span class="news-tag"># ${escapeHtml(t)}</span>`).join('')}</div>`;
    }

    // خبرهای مرتبط (فقط خبرهای فوتبالی، بدون ویدیو)
    function relatedHTML(relatives) {
        const list = (relatives || []).filter(isFootballNews).slice(0, 5);
        if (!list.length) return '';
        return `
            <section class="news-related">
                <h2 class="news-related-title">خبرهای مرتبط</h2>
                ${list.map(item => `
                    <button type="button" class="news-related-item" data-related-id="${item.news_id}">
                        <span class="news-related-img">${coverOf(item) ? `<img src="${escapeHtml(coverOf(item))}" alt="" loading="lazy" decoding="async">` : ''}</span>
                        <span class="news-related-text">
                            <span class="news-related-name">${escapeHtml(removeSourceName(item.title))}</span>
                            <span class="news-related-time">${timeAgo(item.published_at || item.created_at)}</span>
                        </span>
                    </button>`).join('')}
            </section>`;
    }

    function articleSkeletonHTML() {
        return `
            <div class="news-article-text" aria-hidden="true">
                <div class="skeleton-element news-skel-line"></div>
                <div class="skeleton-element news-skel-line"></div>
                <div class="skeleton-element news-skel-line"></div>
                <div class="skeleton-element news-skel-line is-short"></div>
            </div>`;
    }

    let openArticleId = null;
    let relatedItems = [];


    async function showArticle(id, item) {
        openArticleId = id;
        articleBody.innerHTML = articleHeaderHTML(item) + articleSkeletonHTML();
        articleEl.scrollTop = 0;
        updateProgress();

        try {
            let entry = articleCache.get(id);
            if (!entry) {
                const json = await getJson(API_BASE + '/news/' + id);
                const data = json && json.data;
                if (!data || !data.details) throw new Error('no details');
                entry = { details: data.details, relatives: data.relatives || [] };
                articleCache.set(id, entry);
                // حافظه‌ی موقت محدود
                if (articleCache.size > ARTICLE_CACHE_LIMIT) articleCache.delete(articleCache.keys().next().value);
            }
            if (openArticleId !== id) return;   // کاربر در این فاصله خبر دیگری باز کرده

            const details = entry.details;
            const body = details.body || details.summary;
            articleBody.innerHTML = articleHeaderHTML(details, body)
                + `<div class="news-article-text">${sanitizeBody(body)}</div>`
                + tagsHTML(details)
                + relatedHTML(entry.relatives);
            relatedItems = entry.relatives;
            updateProgress();
        } catch (e) {
            if (openArticleId !== id) return;

            // اگر متن کامل در دسترس نبود ولی خلاصه داریم، همان خلاصه نمایش داده می‌شود
            if (item && item.summary) {
                const summary = String(item.summary).replace(/\s*\.{3}\s*$/, '…');
                articleBody.innerHTML = articleHeaderHTML(item)
                    + `<div class="news-article-text">${sanitizeBody('<p>' + escapeHtml(summary) + '</p>')}</div>`
                    + tagsHTML(item);
                return;
            }

            articleBody.innerHTML = articleHeaderHTML(item) + `
                <div class="md-empty news-message">
                    <div class="md-empty-title">متن خبر دریافت نشد</div>
                    <button type="button" class="news-retry" data-action="retry-article">تلاش دوباره</button>
                </div>`;
        }
    }

    function openArticle(id) {
        const item = state.items.find(n => n.news_id === id);
        if (!item) return;

        // یک مرحله در تاریخچه: دکمه‌ی برگشت گوشی، خبر را می‌بندد
        try { history.pushState({ footinoNews: id }, ''); } catch (e) {}

        articleEl.hidden = false;
        articleEl.scrollTop = 0;
        document.documentElement.classList.add('news-article-open');
        requestAnimationFrame(() => articleEl.classList.add('is-open'));
        showArticle(id, item);
    }

    // fromHistory: وقتی با دکمه‌ی برگشت بسته شده، دوباره history.back صدا زده نشود
    function closeArticle(fromHistory) {
        if (articleEl.hidden) return;
        openArticleId = null;
        articleEl.classList.remove('is-open');
        document.documentElement.classList.remove('news-article-open');
        setTimeout(() => { if (!openArticleId) articleEl.hidden = true; }, 250);
        if (!fromHistory && history.state && history.state.footinoNews) history.back();
    }

    // =========================================================
    //  رویدادها
    // =========================================================

    // کلیک روی خبر
    listEl.addEventListener('click', e => {
        if (e.target.closest('[data-action="retry"]')) { reload(); return; }
        const card = e.target.closest('.news-card[data-id]');
        if (card) openArticle(Number(card.dataset.id));
    });
    listEl.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const card = e.target.closest('.news-card[data-id]');
        if (card) openArticle(Number(card.dataset.id));
    });

    // دکمه‌ی «دریافت خبرهای بیشتر» بعد از خطا
    sentinel.addEventListener('click', e => {
        if (e.target.closest('[data-action="more"]')) {
            state.error = false;
            loadNextPage().then(fillCurrentCategory);
        }
    });

    // دسته‌بندی‌ها
    catsEl.addEventListener('click', e => {
        const btn = e.target.closest('.news-cat');
        if (btn) selectCategory(btn.dataset.cat);
    });

    // صفحه‌ی خبر
    articleBack.addEventListener('click', () => closeArticle(false));
    articleBody.addEventListener('click', e => {
        // باز کردن خبر مرتبط در همین صفحه
        const related = e.target.closest('[data-related-id]');
        if (related) {
            const id = Number(related.dataset.relatedId);
            const item = relatedItems.find(n => n.news_id === id);
            if (item) showArticle(id, item);
            return;
        }
        if (e.target.closest('[data-action="retry-article"]') && openArticleId) {
            const id = openArticleId;
            showArticle(id, state.items.find(n => n.news_id === id) || {});
        }
    });
    window.addEventListener('popstate', () => closeArticle(true));

    // نوار پیشرفت مطالعه + سایه‌ی نوار بالا هنگام اسکرول
    function updateProgress() {
        const max = articleEl.scrollHeight - articleEl.clientHeight;
        const ratio = max > 0 ? Math.min(1, articleEl.scrollTop / max) : 0;
        progressEl.style.transform = `scaleX(${ratio})`;
        articleBar.classList.toggle('is-scrolled', articleEl.scrollTop > 8);
    }
    articleEl.addEventListener('scroll', updateProgress, { passive: true });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !articleEl.hidden) closeArticle(false);
    });

    // اسکرول بی‌پایان: نزدیک پایین لیست، صفحه‌ی بعد گرفته می‌شود
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(entries => {
            if (entries.some(en => en.isIntersecting) && !page.hidden && state.loadedAt && !state.error) {
                loadNextPage();
            }
        }, { rootMargin: '600px 0px' }).observe(sentinel);
    }

    // اگر سایت مستقیم روی صفحه‌ی خبر باز شده (مثلاً بعد از رفرش)، خبرها همان اول گرفته شوند
    if (!page.hidden) reload();

    // با باز شدن تب خبر (رویداد از script.js)
    document.addEventListener('footino:tab', e => {
        const tab = e.detail && e.detail.tab;
        if (tab !== 'news') {
            closeArticle(false);
            return;
        }
        const isStale = Date.now() - state.loadedAt > REFRESH_AFTER_MS;
        if (!state.loadedAt || isStale || (state.error && !state.items.length)) reload();
    });
})();
