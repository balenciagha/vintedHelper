(function initLensReader() {
  if (window.__vintedLensReaderInitialized) {
    return;
  }

  const params = new URLSearchParams(location.search);
  const isLensPage =
    location.hostname === 'lens.google.com' ||
    params.has('vsrid') ||
    params.has('lns_surface') ||
    params.has('lns_mode') ||
    ['24', '26', '48', '50'].includes(params.get('udm') || '');

  if (!isLensPage) {
    return;
  }

  window.__vintedLensReaderInitialized = true;

  const BANNER_ID = 'vinted-lens-detect-banner';
  const PHOTO_BANNER_ID = 'vinted-portal-price-banner';
  const PAGE_START_TS = Date.now();
  const { PRICE_PORTALS, parsePriceText, formatPln } = window.VintedLensShared || {};
  let scanTimer = null;
  let lastReportedBest = '';
  let lastPhotoPriceCount = 0;
  let dismissed = false;
  let photoSession = null;
  let photoSessionResolved = false;

  const TRUSTED_ENGLISH_DOMAINS = [
    'stockx.com',
    'goat.com',
    'flightclub.com',
    'grailed.com',
    'farfetch.com',
    'ssense.com',
    'endclothing.com',
    'depop.com',
    'ebay.com',
    'vestiairecollective.com',
    'poshmark.com',
    'mercari.com',
    'nike.com',
    'adidas.com',
    'newbalance.com',
    'kith.com',
    'stadiumgoods.com',
    'sneakernews.com',
    'hypebeast.com',
    'lyst.com',
    'reversible.com',
    'kickscrew.com',
    'poizon.com',
    'novelship.com',
    'therealreal.com',
    'modesens.com',
    'nordstrom.com',
    'asos.com'
  ];

  const SITE_SUFFIX_RE =
    /\s*[\|\-–—•·:]\s*(?:grailed|ebay|stockx|goat|depop|poshmark|mercari|vestiaire(?:\s+collective)?|farfetch|ssense|end\.?|amazon(?:\.[a-z.]+)?|vinted(?:\.[a-z.]+)?|etsy|zalando(?:\.[a-z.]+)?|lyst|kicks\s*crew|flight\s*club|stadium\s*goods|modesens|the\s*realreal|therealreal|carousell|allegro|olx|shopify|instagram|pinterest|tiktok|reddit|facebook|youtube|google).*$/i;

  const NOISE_TRAILING_RE =
    /\s*[\|\-–—]\s*(?:size\s+\S+|sz\s+\S+|rozmiar\s+\S+|nwt|bnwt|nwot|used|pre-?owned|authentic|free\s+shipping|buy\s+now|men'?s|women'?s).*$/i;

  const NOISE_WORDS_RE =
    /\b(?:bnwt|nwt|nwot|vnds|deadstock|100%\s*authentic|authentic|pre-?owned|brand\s+new|free\s+shipping|fast\s+shipping|mens?\s+size\s+\S+|size\s+(?:xxs|xs|s|m|l|xl|xxl|xxxl|\d{1,2}(?:\.\d)?)|sz\s+(?:xxs|xs|s|m|l|xl|xxl|\d{1,2}(?:\.\d)?))\b/gi;

  const POLISH_WORDS_RE =
    /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(?:koszulka|bluza|spodnie|kurtka|buty|sukienka|sweter|czapka|torebka|rozmiar|używan[aey]|now[aey]|męsk[aie]|damsk[aie]|z\s+nadrukiem)\b/i;

  const UI_JUNK_RE =
    /^(?:visual\s+matches|exact\s+matches|products|about\s+this\s+image|see\s+exact\s+matches|see\s+more|show\s+more|in\s+stock|out\s+of\s+stock|free\s+delivery|sponsored|sign\s+in|search|translate|homework|all|shopping|images|videos|news|more|feedback|privacy|terms|settings|google|lens|filters?)$/i;

  function cleanLensTitle(raw) {
    if (typeof raw !== 'string') {
      return '';
    }
    let text = raw
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Strip site suffixes (apply twice in case of "Item - Brand | eBay")
    text = text.replace(SITE_SUFFIX_RE, '').trim();
    text = text.replace(SITE_SUFFIX_RE, '').trim();
    text = text.replace(NOISE_TRAILING_RE, '').trim();
    text = text.replace(NOISE_WORDS_RE, ' ');
    text = text.replace(/\(\s*\)|\[\s*\]/g, ' ');
    text = text.replace(/\s*[\|\-–—•·:,]+\s*$/, '').replace(/^\s*[\|\-–—•·:,]+\s*/, '');
    text = text.replace(/\s+/g, ' ').trim();

    // Reject pure prices, URLs, domains, or UI labels
    if (
      text.length < 6 ||
      text.length > 110 ||
      UI_JUNK_RE.test(text) ||
      /^https?:\/\//i.test(text) ||
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(text) ||
      /^[$€£¥]?\s*\d[\d\s.,]*\s*(?:zł|pln|usd|eur|gbp)?$/i.test(text)
    ) {
      return '';
    }

    return text;
  }

  function tokenize(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !['the', 'and', 'for', 'with', 'new', 'size', 'men', 'women'].includes(w));
  }

  function isExternalMatchLink(link) {
    const href = link.getAttribute('href') || '';
    if (!href.startsWith('http')) {
      return false;
    }
    try {
      const host = new URL(href).hostname.toLowerCase();
      if (
        host.endsWith('google.com') ||
        host.endsWith('google.pl') ||
        host.endsWith('gstatic.com') ||
        host.endsWith('googleusercontent.com') ||
        host.endsWith('googleapis.com')
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function getDomainHost(href) {
    try {
      return new URL(href).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function extractTitleFromMatchElement(link) {
    // 1. Heading inside the link or its closest visual card
    const card = link.closest('li, article, [data-hveid], [jscontroller]') || link;

    const heading =
      link.querySelector('h3, h2, [role="heading"]') ||
      (card !== link ? card.querySelector('h3, [role="heading"]') : null);
    if (heading) {
      const cleaned = cleanLensTitle(heading.textContent || '');
      if (cleaned) return cleaned;
    }

    // 2. Link aria-label or title attribute
    const aria = cleanLensTitle(link.getAttribute('aria-label') || link.getAttribute('title') || '');
    if (aria) return aria;

    // 3. Leaf text nodes inside the link that look like a product title
    const leafCandidates = [];
    const elements = link.querySelectorAll('div, span, p');
    for (const el of elements) {
      if (el.children.length > 0) continue;
      const raw = (el.textContent || '').trim();
      const cleaned = cleanLensTitle(raw);
      if (cleaned && cleaned.length >= 10) {
        leafCandidates.push(cleaned);
      }
    }
    if (leafCandidates.length > 0) {
      // Pick the most descriptive candidate (usually the product title, not store name)
      leafCandidates.sort((a, b) => b.length - a.length);
      return leafCandidates[0];
    }

    // 4. Image alt text inside the link
    const img = link.querySelector('img[alt]');
    if (img) {
      const alt = cleanLensTitle(img.getAttribute('alt') || '');
      if (alt && alt.length >= 10 && !/^(?:thumbnail|product\s+image|image)$/i.test(alt)) {
        return alt;
      }
    }

    return '';
  }

  function collectLensCandidates() {
    const scope =
      document.querySelector('#search, #rso, [role="main"], main') || document.body;
    if (!scope) {
      return [];
    }

    const candidates = [];
    const seenNormalized = new Set();

    // Check if Google Lens rendered a top product/entity heading (Knowledge/Entity title)
    const entitySelectors = [
      '[data-attrid="title"]',
      '[role="main"] h2[data-attrid]',
      'h1[data-attrid]'
    ];
    for (const sel of entitySelectors) {
      const el = document.querySelector(sel);
      const cleaned = cleanLensTitle(el ? el.textContent : '');
      if (cleaned && !POLISH_WORDS_RE.test(cleaned)) {
        const key = cleaned.toLowerCase();
        if (!seenNormalized.has(key)) {
          seenNormalized.add(key);
          candidates.push({
            title: cleaned,
            host: 'google-entity',
            isEntity: true,
            order: 0
          });
        }
      }
    }

    const links = scope.querySelectorAll('a[href^="http"]');
    let order = 1;
    for (const link of links) {
      if (candidates.length >= 18) break;
      if (!isExternalMatchLink(link)) continue;

      const hasVisualContext =
        Boolean(link.querySelector('img, h3, [role="heading"]')) ||
        Boolean(link.closest('[data-hveid]') && link.closest('[data-hveid]').querySelector('img'));
      if (!hasVisualContext) continue;

      const title = extractTitleFromMatchElement(link);
      if (!title) continue;

      const key = title.toLowerCase();
      if (seenNormalized.has(key)) continue;
      seenNormalized.add(key);

      candidates.push({
        title,
        host: getDomainHost(link.getAttribute('href') || ''),
        isEntity: false,
        order: order++
      });
    }

    return candidates;
  }

  function rankLensCandidates(candidates) {
    if (!candidates || candidates.length === 0) {
      return { bestName: '', suggestions: [] };
    }

    // Build token frequency across all candidates to reward consensus product names
    const tokenFreq = new Map();
    for (const item of candidates) {
      const uniqueTokens = new Set(tokenize(item.title));
      for (const tok of uniqueTokens) {
        tokenFreq.set(tok, (tokenFreq.get(tok) || 0) + 1);
      }
    }

    const scored = candidates.map((item) => {
      let score = 0;
      const tokens = tokenize(item.title);
      const words = item.title.split(/\s+/).length;

      if (item.isEntity) {
        score += 35;
      }

      // Strongly prefer English over Polish/non-English
      if (POLISH_WORDS_RE.test(item.title)) {
        score -= 40;
      } else {
        score += 15;
      }

      // Trusted fashion / sneaker resale & retail domains
      if (TRUSTED_ENGLISH_DOMAINS.some((d) => item.host === d || item.host.endsWith(`.${d}`))) {
        score += 18;
      }

      // Reward consensus words shared by multiple visual matches
      let consensusPoints = 0;
      for (const tok of new Set(tokens)) {
        const freq = tokenFreq.get(tok) || 0;
        if (freq >= 2) {
          consensusPoints += Math.min(freq, 5) * 3;
        }
      }
      score += Math.min(consensusPoints, 42);

      // Prefer concise, searchable product names (3–10 words, 16–68 chars)
      if (words >= 3 && words <= 10) score += 12;
      else if (words < 2 || words > 14) score -= 12;

      if (item.title.length >= 16 && item.title.length <= 68) score += 8;
      else if (item.title.length > 85) score -= 10;

      // Slight preference for higher-ranked Lens results
      score += Math.max(0, 12 - item.order);

      return Object.assign({ score }, item);
    });

    scored.sort((a, b) => b.score - a.score);

    const bestName = scored[0] ? scored[0].title : '';
    const suggestions = [];
    for (const item of scored) {
      if (suggestions.length >= 4) break;
      // Avoid near-duplicate suggestions
      const norm = item.title.toLowerCase();
      if (!suggestions.some((s) => s.toLowerCase() === norm)) {
        suggestions.push(item.title);
      }
    }

    return { bestName, suggestions };
  }

  function renderDetectedBanner(bestName) {
    if (dismissed || !bestName) {
      return;
    }

    let banner = document.getElementById(BANNER_ID);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = BANNER_ID;
      banner.className = 'vinted-portal-banner';
      document.documentElement.appendChild(banner);
    }

    chrome.storage.sync.get({ vintedDarkMode: false }, (stored) => {
      banner.classList.toggle('is-dark', Boolean(stored && stored.vintedDarkMode));
    });

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--lens">
            <span class="vinted-portal-banner__icon">
              <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
                <rect width="20" height="20" rx="5" fill="#007782"/>
                <path d="M5.5 10.4 8.4 13.3 14.7 7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
            <span>Wpisano na Vinted</span>
          </span>
        </div>
        <button type="button" class="vinted-portal-banner__close" title="Zamknij" aria-label="Zamknij">×</button>
      </div>
      <div class="vinted-portal-banner__detected-name"></div>
    `;

    const nameBox = banner.querySelector('.vinted-portal-banner__detected-name');
    if (nameBox) {
      nameBox.textContent = bestName;
    }

    const closeBtn = banner.querySelector('.vinted-portal-banner__close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        dismissed = true;
        banner.remove();
      });
    }
  }

  function isVintedPhotoMode() {
    if (photoSession && photoSession.mode === 'vintedPhotoLens') {
      return true;
    }
    const q = (params.get('q') || '').toLowerCase();
    return /site:vinted\.[a-z.]+/i.test(q);
  }

  function extractPriceFromCard(card, defaultCurrency) {
    if (!card || typeof parsePriceText !== 'function') {
      return null;
    }

    const leafNodes = card.querySelectorAll('span, div, b, strong, p');
    for (const el of leafNodes) {
      if (el.children.length > 1) continue;
      const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!raw || raw.length > 36) continue;
      const parsed = parsePriceText(raw, defaultCurrency, true);
      if (parsed) {
        return parsed;
      }
    }

    const fullText = (card.textContent || '').replace(/\s+/g, ' ').trim();
    const inlineMatch = fullText.match(
      /(?:(?:US|CA|AU|C|A)?\s*[$€£]\s*\d[\d\s.,]*|\d[\d\s.,]*\s*(?:zł|pln|eur|gbp|usd|€|£|\$))/i
    );
    if (inlineMatch) {
      return parsePriceText(inlineMatch[0], defaultCurrency, true);
    }

    return null;
  }

  function collectVintedPhotoPrices() {
    const scope =
      document.querySelector('#search, #rso, [role="main"], main') || document.body;
    if (!scope) {
      return [];
    }

    const defaultCurrency = (photoSession && photoSession.defaultCurrency) || 'PLN';
    const excludeItemId = (photoSession && photoSession.currentItemId) || '';
    const links = scope.querySelectorAll('a[href^="http"]');
    const prices = [];
    const seenKeys = new Set();

    for (const link of links) {
      if (prices.length >= 30) break;
      const href = link.getAttribute('href') || '';
      const host = getDomainHost(href);
      if (!/(^|\.)vinted\.[a-z.]+$/i.test(host)) {
        continue;
      }

      if (excludeItemId && href.includes(`/items/${excludeItemId}`)) {
        continue;
      }

      const itemIdMatch = href.match(/\/items\/(\d+)/i);
      const dedupeKey = itemIdMatch ? `item:${itemIdMatch[1]}` : href.split('?')[0];
      if (seenKeys.has(dedupeKey)) {
        continue;
      }

      const card = link.closest('li, article, [data-hveid], [jscontroller]') || link;
      const parsed = extractPriceFromCard(card, defaultCurrency);
      if (parsed) {
        seenKeys.add(dedupeKey);
        prices.push(parsed);
      }
    }

    return prices;
  }

  function renderVintedPhotoBanner(stats) {
    if (dismissed || !stats || typeof formatPln !== 'function') {
      return;
    }

    let banner = document.getElementById(PHOTO_BANNER_ID);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = PHOTO_BANNER_ID;
      banner.className = 'vinted-portal-banner';
      document.documentElement.appendChild(banner);
    }

    chrome.storage.sync.get({ vintedDarkMode: false }, (stored) => {
      banner.classList.toggle('is-dark', Boolean(stored && stored.vintedDarkMode));
    });

    const portal = Array.isArray(PRICE_PORTALS)
      ? PRICE_PORTALS.find((p) => p.id === 'vintedPhoto')
      : null;
    const iconHtml = portal && portal.iconSvg ? portal.iconSvg : '';
    const minStr = Math.round(stats.min).toLocaleString('pl-PL');
    const maxStr = Math.round(stats.max).toLocaleString('pl-PL');

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--vinted-photo">
            <span class="vinted-portal-banner__icon">${iconHtml}</span>
            <span>Vinted Foto</span>
          </span>
          <span class="vinted-portal-banner__count">${stats.count} ofert</span>
        </div>
        <button type="button" class="vinted-portal-banner__close" title="Zamknij podsumowanie" aria-label="Zamknij">×</button>
      </div>
      <div class="vinted-portal-banner__hero">
        <span class="vinted-portal-banner__hero-label">Średnia rynkowa</span>
        <strong class="vinted-portal-banner__avg">~${formatPln(stats.average)}</strong>
      </div>
      <div class="vinted-portal-banner__stats">
        <span class="vinted-portal-banner__stat">Zakres cen</span>
        <span class="vinted-portal-banner__stat"><strong>${minStr}–${maxStr} zł</strong></span>
      </div>
    `;

    const closeBtn = banner.querySelector('.vinted-portal-banner__close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        dismissed = true;
        banner.remove();
      });
    }
  }

  function runVintedPhotoScan() {
    if (location.hostname === 'lens.google.com') {
      return;
    }

    // Ensure Google preserved the site:vinted.* multimodal filter after uploadbyurl redirect
    if (photoSession && photoSession.targetHost) {
      const currentQ = (params.get('q') || '').toLowerCase();
      if (!currentQ.includes(photoSession.targetHost.toLowerCase())) {
        const vsrid = params.get('vsrid') || location.pathname;
        const guardKey = `vh_vinted_photo_q_${vsrid}`;
        try {
          if (!sessionStorage.getItem(guardKey)) {
            sessionStorage.setItem(guardKey, '1');
            const nextUrl = new URL(location.href);
            nextUrl.searchParams.set('q', `site:${photoSession.targetHost}`);
            nextUrl.searchParams.set('lns_mode', 'mu');
            location.replace(nextUrl.toString());
            return;
          }
        } catch {
          // Ignore sessionStorage errors
        }
      }
    }

    const prices = collectVintedPhotoPrices();
    if (prices.length === 0 || Math.abs(prices.length - lastPhotoPriceCount) < 1) {
      return;
    }
    if (lastPhotoPriceCount > 0 && Math.abs(prices.length - lastPhotoPriceCount) < 2) {
      return;
    }

    lastPhotoPriceCount = prices.length;
    const reportQuery = (photoSession && photoSession.itemPath) || `site:${(photoSession && photoSession.targetHost) || 'vinted.pl'}`;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'REPORT_PORTAL_PRICES',
          portalId: 'vintedPhoto',
          query: reportQuery,
          prices
        },
        (response) => {
          void chrome.runtime.lastError;
          if (response && response.ok && response.stats) {
            renderVintedPhotoBanner(response.stats);
          }
        }
      );
    } catch {
      // Ignore if extension context reloaded
    }
  }

  function runScan() {
    scanTimer = null;

    if (!photoSessionResolved) {
      return;
    }

    if (isVintedPhotoMode()) {
      runVintedPhotoScan();
      return;
    }

    const candidates = collectLensCandidates();
    if (candidates.length === 0) {
      return;
    }

    // Wait briefly if fewer than 3 matches loaded yet so consensus ranking is accurate
    if (candidates.length < 3 && Date.now() - PAGE_START_TS < 2000) {
      scheduleScan(500);
      return;
    }

    const { bestName, suggestions } = rankLensCandidates(candidates);
    if (!bestName || bestName === lastReportedBest) {
      return;
    }

    lastReportedBest = bestName;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'REPORT_LENS_IDENTIFICATION',
          bestName,
          suggestions
        },
        (response) => {
          void chrome.runtime.lastError;
          if (response && response.ok && response.linkedToVinted && !response.autoClosed) {
            renderDetectedBanner(bestName);
          }
        }
      );
    } catch {
      // Ignore if extension context reloaded
    }
  }

  function scheduleScan(delay = 450) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, delay);
  }

  function startScanning() {
    if (photoSessionResolved) {
      return;
    }
    photoSessionResolved = true;

    if (isVintedPhotoMode()) {
      runVintedPhotoScan();
    }

    scheduleScan(500);
    setTimeout(() => scheduleScan(0), 1500);
    setTimeout(() => scheduleScan(0), 3200);

    const observer = new MutationObserver(() => {
      scheduleScan(550);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  try {
    chrome.runtime.sendMessage({ type: 'GET_PHOTO_SEARCH_SESSION' }, (resp) => {
      void chrome.runtime.lastError;
      if (resp && resp.ok && resp.session) {
        photoSession = resp.session;
      }
      startScanning();
    });
  } catch {
    startScanning();
  }
})();
