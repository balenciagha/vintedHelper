(function initLensReader() {
  if (window.__vintedLensReaderInitialized) {
    return;
  }

  const params = new URLSearchParams(location.search);
  const isLensUrl =
    location.hostname === 'lens.google.com' ||
    params.has('vsrid') ||
    params.has('vsint') ||
    params.has('lns_surface') ||
    params.has('lns_mode') ||
    params.has('lns_vfs') ||
    ['24', '26', '44', '48', '50'].includes(params.get('udm') || '');

  window.__vintedLensReaderInitialized = true;

  const BANNER_ID = 'vinted-lens-detect-banner';
  const PAGE_START_TS = Date.now();
  const { isGenericBrandName, t } = window.VintedLensShared || {};
  let scanTimer = null;
  let lastReportedBest = '';
  let dismissed = false;
  let sessionHintBrand = '';
  let sessionResolved = false;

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
    /\s*[\|\-–—]\s*(?:size\s+\S+|sz\s+\S+|rozmiar\s+\S+|nwt|bnwt|nwot|used|pre-?owned|authentic|free\s+shipping|buy\s+now|men'?s|women'?s|(?:black|white|grey|gray|brown|beige|red|blue|green|pink|navy|silver|gold|multi)\s+(?:hats?|bags?|shoes?|boots?|sneakers?|jackets?|coats?|tops?|shirts?|pants?|jeans?|dresses?|skirts?|sweaters?|hoodies?|clothing|accessories|jewelry|belts?|caps?|beanies?)).*$/i;

  const NOISE_WORDS_RE =
    /\b(?:bnwt|nwt|nwot|vnds|deadstock|100%\s*authentic|authentic|pre-?owned|brand\s+new|free\s+shipping|fast\s+shipping|mens?\s+size\s+\S+|size\s+(?:xxs|xs|s|m|l|xl|xxl|xxxl|\d{1,2}(?:\.\d)?)|sz\s+(?:xxs|xs|s|m|l|xl|xxl|\d{1,2}(?:\.\d)?))\b/gi;

  const KNOWN_FASHION_BRANDS = [
    'gucci', 'prada', 'balenciaga', 'louis vuitton', 'dior', 'christian dior', 'chanel',
    'fendi', 'burberry', 'versace', 'saint laurent', 'yves saint laurent', 'ysl',
    'bottega veneta', 'celine', 'loewe', 'miu miu', 'valentino', 'givenchy', 'hermes',
    'hermès', 'goyard', 'moncler', 'alexander mcqueen', 'rick owens', 'maison margiela',
    'acne studios', 'off-white', 'off white', 'palm angels', 'vetements', 'chrome hearts',
    'stone island', 'cp company', 'c.p. company', 'ami paris', 'jacquemus', 'isabel marant',
    'kenzo', 'moschino', 'dolce gabbana', 'dolce & gabbana', 'arman', 'emporio armani',
    'giorgio armani', 'furla', 'coach', 'michael kors', 'kate spade', 'tory burch',
    'marc jacobs', 'vivienne westwood', 'comme des garcons', 'comme des garçons',
    'yohji yamamoto', 'issey miyake', 'undercover', 'number nine', 'kapital', 'visvim',
    'supreme', 'palace', 'bape', 'a bathing ape', 'stussy', 'stüssy', 'kith', 'corteiz',
    'trapstar', 'corteiz', 'fear of god', 'essentials', 'rhude', 'amiri', 'gallery dept',
    'represent', 'misbhv', 'diesel', 'true religion', 'evisu', 'ed hardy', 'affliction',
    'carhartt', 'carhartt wip', 'dickies', 'the north face', 'north face', 'patagonia',
    'arc\'teryx', 'arcteryx', 'salomon', 'columbia', 'helly hansen', 'napapijri',
    'nike', 'jordan', 'air jordan', 'adidas', 'new balance', 'asics', 'puma', 'reebok',
    'vans', 'converse', 'timberland', 'dr. martens', 'dr martens', 'doc martens', 'ugg',
    'birkenstock', 'crocs', 'lacoste', 'ralph lauren', 'polo ralph lauren', 'tommy hilfiger',
    'calvin klein', 'hugo boss', 'boss', 'fred perry', 'barbour', 'gant', 'levi\'s', 'levis',
    'wrangler', 'lee', 'guess', 'g-star', 'replay', 'superdry', 'hollister', 'abercrombie',
    'champion', 'fila', 'kappa', 'umbro', 'ellesse', 'kangol', 'new era', 'brixton',
    'zara', 'h&m', 'bershka', 'pull&bear', 'pull & bear', 'stradivarius', 'mango',
    'massimo dutti', 'cos', 'arket', 'uniqlo', 'asos', 'shein', 'boohoo', 'prettylittlething',
    'urban outfitters', 'topshop', 'river island', 'primark', 'reserved', 'cropp', 'house',
    'sinsay', 'mohito', 'medicine', '4f', 'c&a', 'forever 21', 'gap', 'old navy', 'banana republic',
    'all saints', 'allsaints', 'sandro', 'maje', 'zadig & voltaire', 'zadig et voltaire',
    'the kooples', 'jw anderson', 'our legacy', 'stella mccartney', 'chloe', 'chloé',
    'ferragamo', 'salvatore ferragamo', 'tod\'s', 'tods', 'jimmy choo', 'christian louboutin',
    'manolo blahnik', 'golden goose', 'autry', 'veja', 'on running', 'hoka', 'merrell',
    'ruslan baginskiy', 'ganni', 'courreges', 'courrèges', 'coperni', 'marine serre',
    'mugler', 'dries van noten', 'ann demeulemeester', 'raf simons', 'helmut lang',
    'jean paul gaultier', 'roberto cavalli', 'just cavalli', 'dsquared2', 'philipp plein',
    'karl lagerfeld', 'dkny', 'armani exchange', 'pinko', 'liu jo', 'twin set', 'patrizia pepe'
  ];

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function brandMatchesText(text, brand) {
    if (!text || !brand) return false;
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(brand.toLowerCase())}(?:$|[^a-z0-9])`, 'i');
    return re.test(text);
  }

  function findConflictingBrand(text, hintBrand) {
    if (!text || !hintBrand) return '';
    const hintLower = hintBrand.toLowerCase().trim();
    for (const known of KNOWN_FASHION_BRANDS) {
      if (known === hintLower || hintLower.includes(known) || known.includes(hintLower)) {
        continue;
      }
      if (brandMatchesText(text, known)) {
        return known;
      }
    }
    return '';
  }

  function applyBrandCorrection(title, hintBrand) {
    if (!title || !hintBrand) return title;
    if (brandMatchesText(title, hintBrand)) return title;

    let corrected = title;
    const conflicting = findConflictingBrand(corrected, hintBrand);
    if (conflicting) {
      const stripRe = new RegExp(`(?:^|\\b)${escapeRegex(conflicting)}\\b\\s*['’]?s?\\s*[-–—:,|]*\\s*`, 'ig');
      corrected = corrected.replace(stripRe, ' ').replace(/\s+/g, ' ').trim();
    }
    corrected = corrected.replace(/^[\s\-–—:,|]+|[\s\-–—:,|]+$/g, '').trim();
    if (!corrected || corrected.length < 3) {
      return `${hintBrand} ${title}`.trim();
    }
    return `${hintBrand} ${corrected}`.trim();
  }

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
    text = text.replace(/\s*(?:\.{3}|…)\s*$/, '').trim();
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

  function resolveExternalMatchUrl(link) {
    const rawHref = link.getAttribute('href') || '';
    if (!rawHref) return '';

    let targetUrl = rawHref;
    if (rawHref.startsWith('/url?')) {
      try {
        const parsed = new URL(rawHref, location.origin);
        targetUrl = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
      } catch {
        return '';
      }
    }

    if (!targetUrl.startsWith('http')) {
      return '';
    }
    try {
      const host = new URL(targetUrl).hostname.toLowerCase();
      if (
        host.endsWith('google.com') ||
        host.endsWith('google.pl') ||
        host.endsWith('gstatic.com') ||
        host.endsWith('googleusercontent.com') ||
        host.endsWith('googleapis.com')
      ) {
        return '';
      }
      return targetUrl;
    } catch {
      return '';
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

    const links = scope.querySelectorAll('a[href^="http"], a[href^="/url?"]');
    let order = 1;
    for (const link of links) {
      if (candidates.length >= 18) break;
      const resolvedUrl = resolveExternalMatchUrl(link);
      if (!resolvedUrl) continue;

      const hasVisualContext =
        Boolean(link.querySelector('img, h3, h2, [role="heading"]')) ||
        Boolean(link.closest('[data-hveid], li, article') && link.closest('[data-hveid], li, article').querySelector('img'));
      if (!hasVisualContext) continue;

      const title = extractTitleFromMatchElement(link);
      if (!title) continue;

      const key = title.toLowerCase();
      if (seenNormalized.has(key)) continue;
      seenNormalized.add(key);

      candidates.push({
        title,
        host: getDomainHost(resolvedUrl),
        isEntity: false,
        order: order++
      });
    }

    // Fallback: if Google renders visual match cards with JS click handlers instead of standard <a> tags
    if (candidates.length < 2) {
      const headings = scope.querySelectorAll('h3, [role="heading"]');
      for (const h of headings) {
        if (candidates.length >= 12) break;
        const card = h.closest('[data-hveid], li, article, [jscontroller]');
        if (!card || !card.querySelector('img')) continue;
        const cleaned = cleanLensTitle(h.textContent || '');
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (seenNormalized.has(key)) continue;
        seenNormalized.add(key);
        candidates.push({
          title: cleaned,
          host: 'google-lens-card',
          isEntity: false,
          order: order++
        });
      }
    }

    return candidates;
  }

  function getEffectiveHintBrand() {
    const raw = sessionHintBrand || (params.get('q') || '').trim();
    if (!raw || (typeof isGenericBrandName === 'function' && isGenericBrandName(raw))) {
      return '';
    }
    return raw;
  }

  function rankLensCandidates(candidates) {
    if (!candidates || candidates.length === 0) {
      return { bestName: '', suggestions: [] };
    }

    const hintBrand = getEffectiveHintBrand();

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

      // Brand-aware ranking using the real brand from the Vinted listing
      if (hintBrand) {
        if (brandMatchesText(item.title, hintBrand)) {
          score += 75;
        } else if (findConflictingBrand(item.title, hintBrand)) {
          score -= 60;
        }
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

    const suggestions = [];
    for (const item of scored) {
      if (suggestions.length >= 4) break;
      const title = hintBrand ? applyBrandCorrection(item.title, hintBrand) : item.title;
      const norm = title.toLowerCase();
      if (title && !suggestions.some((s) => s.toLowerCase() === norm)) {
        suggestions.push(title);
      }
    }

    const bestName = suggestions[0] || '';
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

    chrome.storage.sync.get({ vintedDarkMode: false, uiLanguage: 'pl' }, (stored) => {
      banner.classList.toggle('is-dark', Boolean(stored && stored.vintedDarkMode));
      const lang = stored && stored.uiLanguage === 'en' ? 'en' : 'pl';
      const badgeSpan = banner.querySelector('.vinted-portal-banner__pill--lens span:last-child');
      if (badgeSpan) {
        badgeSpan.textContent = lang === 'en' ? 'Applied to Vinted' : 'Wpisano na Vinted';
      }
      const closeBtnEl = banner.querySelector('.vinted-portal-banner__close');
      if (closeBtnEl && typeof t === 'function') {
        closeBtnEl.title = t(lang, 'bannerCloseAria');
        closeBtnEl.setAttribute('aria-label', t(lang, 'bannerCloseAria'));
      }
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

  function runScan() {
    scanTimer = null;

    if (!sessionResolved) {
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
    if (sessionResolved) return;
    sessionResolved = true;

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
    chrome.runtime.sendMessage({ type: 'GET_LENS_IDENTIFY_SESSION' }, (resp) => {
      void chrome.runtime.lastError;
      const hasActiveSession = Boolean(resp && resp.ok && resp.session);
      if (!isLensUrl && !hasActiveSession) {
        return;
      }
      if (hasActiveSession && typeof resp.session.hintBrand === 'string') {
        sessionHintBrand = resp.session.hintBrand.trim();
      }
      startScanning();
    });
  } catch {
    if (isLensUrl) {
      startScanning();
    }
  }
})();
