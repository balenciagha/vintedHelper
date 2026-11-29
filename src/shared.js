(function initShared(root) {
  const VINTED_DOMAIN_LOCALES = Object.freeze({
    'vinted.pl': { hl: 'pl', gl: 'pl', currency: 'PLN' },
    'vinted.de': { hl: 'de', gl: 'de', currency: 'EUR' },
    'vinted.fr': { hl: 'fr', gl: 'fr', currency: 'EUR' },
    'vinted.co.uk': { hl: 'en', gl: 'gb', currency: 'GBP' },
    'vinted.com': { hl: 'en', gl: 'us', currency: 'USD' },
    'vinted.it': { hl: 'it', gl: 'it', currency: 'EUR' },
    'vinted.es': { hl: 'es', gl: 'es', currency: 'EUR' },
    'vinted.nl': { hl: 'nl', gl: 'nl', currency: 'EUR' },
    'vinted.be': { hl: 'fr', gl: 'be', currency: 'EUR' },
    'vinted.at': { hl: 'de', gl: 'at', currency: 'EUR' },
    'vinted.cz': { hl: 'cs', gl: 'cz', currency: 'CZK' },
    'vinted.sk': { hl: 'sk', gl: 'sk', currency: 'EUR' },
    'vinted.lt': { hl: 'lt', gl: 'lt', currency: 'EUR' },
    'vinted.pt': { hl: 'pt', gl: 'pt', currency: 'EUR' },
    'vinted.se': { hl: 'sv', gl: 'se', currency: 'SEK' },
    'vinted.dk': { hl: 'da', gl: 'dk', currency: 'DKK' },
    'vinted.fi': { hl: 'fi', gl: 'fi', currency: 'EUR' },
    'vinted.hu': { hl: 'hu', gl: 'hu', currency: 'HUF' },
    'vinted.ro': { hl: 'ro', gl: 'ro', currency: 'RON' },
    'vinted.gr': { hl: 'el', gl: 'gr', currency: 'EUR' },
    'vinted.hr': { hl: 'hr', gl: 'hr', currency: 'EUR' },
    'vinted.ie': { hl: 'en', gl: 'ie', currency: 'EUR' },
    'vinted.lu': { hl: 'fr', gl: 'lu', currency: 'EUR' },
    'vinted.si': { hl: 'sl', gl: 'si', currency: 'EUR' }
  });

  function getVintedDomainInfo(origin) {
    let host = 'vinted.pl';
    if (typeof origin === 'string' && origin) {
      try {
        const parsed = new URL(origin);
        const cleanHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (/^vinted\.[a-z.]+$/i.test(cleanHost)) {
          host = cleanHost;
        }
      } catch {
        // Fallback to vinted.pl
      }
    }
    const locale = VINTED_DOMAIN_LOCALES[host] || { hl: 'pl', gl: 'pl', currency: 'PLN' };
    return {
      host,
      origin: `https://www.${host}`,
      hl: locale.hl,
      gl: locale.gl,
      currency: locale.currency
    };
  }

  function buildVintedPhotoLensUrl(imageUrl, vintedOrigin) {
    if (!isValidHttpUrl(imageUrl)) {
      return null;
    }
    const info = getVintedDomainInfo(vintedOrigin);
    return (
      `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}` +
      `&q=${encodeURIComponent(`site:${info.host}`)}` +
      `&hl=${encodeURIComponent(info.hl)}&gl=${encodeURIComponent(info.gl)}`
    );
  }

  const PRICE_PORTALS = Object.freeze([
    Object.freeze({
      id: 'vinted',
      label: 'Vinted',
      title: 'Sprawdź podobne oferty i ceny na Vinted (po nazwie)',
      accent: 'vinted',
      searchType: 'text',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#007782"/><path d="M5.7 5.8 9.2 14.3c.3.7 1.3.7 1.6 0l3.5-8.5" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      buildUrl: (q, origin) => {
        const base = origin && /^https:\/\/[^/]*vinted\.[a-z.]+$/i.test(origin)
          ? origin
          : 'https://www.vinted.pl';
        return `${base}/catalog?search_text=${encodeURIComponent(q)}&vh_cmp=1`;
      }
    }),
    Object.freeze({
      id: 'vintedPhoto',
      label: 'Vinted Foto',
      title: 'Szukaj podobnych ofert na Vinted przez zdjęcie',
      accent: 'vinted-photo',
      searchType: 'photo',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#007782"/><path d="M5 7.4c0-.66.54-1.2 1.2-1.2h1.05l.62-.95c.2-.3.53-.45.88-.45h2.5c.35 0 .68.15.88.45l.62.95h1.05c.66 0 1.2.54 1.2 1.2v5.7c0 .66-.54 1.2-1.2 1.2H6.2c-.66 0-1.2-.54-1.2-1.2V7.4Z" fill="none" stroke="#ffffff" stroke-width="1.55" stroke-linejoin="round"/><circle cx="10" cy="10.2" r="2.05" fill="none" stroke="#ffffff" stroke-width="1.55"/></svg>',
      buildUrl: (imageUrl, origin) => buildVintedPhotoLensUrl(imageUrl, origin)
    }),
    Object.freeze({
      id: 'ebaySold',
      label: 'eBay Sold',
      title: 'Sprawdź sprzedane oferty na eBay (realne ceny)',
      accent: 'ebay-sold',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#15803d"/><path d="M5.5 10.4 8.4 13.3 14.7 7" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      buildUrl: (q) =>
        `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&LH_Sold=1&LH_Complete=1`
    }),
    Object.freeze({
      id: 'ebay',
      label: 'eBay',
      title: 'Sprawdź aktywne oferty na eBay',
      accent: 'ebay',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#ffffff" stroke="#d5e2f7"/><circle cx="6.2" cy="7.2" r="2.3" fill="#e53238"/><circle cx="13.8" cy="7.2" r="2.3" fill="#0064d2"/><circle cx="6.2" cy="13.2" r="2.3" fill="#f5af02"/><circle cx="13.8" cy="13.2" r="2.3" fill="#86b817"/></svg>',
      buildUrl: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'grailed',
      label: 'Grailed',
      title: 'Sprawdź oferty na Grailed',
      accent: 'grailed',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#111111"/><text x="10" y="14.2" text-anchor="middle" fill="#ffffff" font-family="V-Inter,Inter,Helvetica Neue,Arial,sans-serif" font-size="12.5" font-weight="800">G</text></svg>',
      buildUrl: (q) => `https://www.grailed.com/shop?query=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'depop',
      label: 'Depop',
      title: 'Sprawdź oferty na Depop',
      accent: 'depop',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#ff2300"/><text x="10" y="14.4" text-anchor="middle" fill="#ffffff" font-family="V-Inter,Inter,Helvetica Neue,Arial,sans-serif" font-size="13" font-weight="800">d</text></svg>',
      buildUrl: (q) => `https://www.depop.com/search/?q=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'vestiaire',
      label: 'Vestiaire',
      title: 'Sprawdź oferty na Vestiaire Collective',
      accent: 'vestiaire',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#d97706"/><text x="10" y="14.2" text-anchor="middle" fill="#ffffff" font-family="Georgia,serif" font-size="12.5" font-weight="700">V</text></svg>',
      buildUrl: (q) => `https://www.vestiairecollective.com/search/?q=${encodeURIComponent(q)}`
    })
  ]);

  const DEFAULT_ENABLED_PORTALS = Object.freeze(
    PRICE_PORTALS.reduce((acc, portal) => {
      acc[portal.id] = true;
      return acc;
    }, {})
  );

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    vintedDarkMode: false,
    openMode: 'popup', // 'popup' | 'tab-active' | 'tab-background'
    lensLanguage: 'en', // 'en' | 'pl' | 'auto'
    popupWidth: 560,
    reusePopup: true,
    autoCloseOnReturn: true,
    showOnFeed: true,
    showOnGallery: true,
    showPriceBar: true,
    autoIdentifyWithLens: true,
    autoFetchPrices: true,
    enabledPortals: DEFAULT_ENABLED_PORTALS,
    buttonVisibility: 'subtle' // 'subtle' | 'hover'
  });

  const FALLBACK_PLN_RATES = Object.freeze({
    PLN: 1,
    USD: 4.0,
    EUR: 4.3,
    GBP: 5.05,
    CAD: 2.9,
    AUD: 2.6,
    CHF: 4.5
  });

  const VINTED_URL_PATTERNS = Object.freeze([
    'https://*.vinted.pl/*',
    'https://*.vinted.com/*',
    'https://*.vinted.de/*',
    'https://*.vinted.fr/*',
    'https://*.vinted.co.uk/*',
    'https://*.vinted.it/*',
    'https://*.vinted.es/*',
    'https://*.vinted.nl/*',
    'https://*.vinted.be/*',
    'https://*.vinted.at/*',
    'https://*.vinted.cz/*',
    'https://*.vinted.sk/*',
    'https://*.vinted.lt/*',
    'https://*.vinted.pt/*',
    'https://*.vinted.se/*',
    'https://*.vinted.dk/*',
    'https://*.vinted.fi/*',
    'https://*.vinted.hu/*',
    'https://*.vinted.ro/*',
    'https://*.vinted.gr/*',
    'https://*.vinted.hr/*',
    'https://*.vinted.ie/*',
    'https://*.vinted.lu/*',
    'https://*.vinted.si/*'
  ]);

  function normalizeSettings(raw) {
    const merged = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    if (!['popup', 'tab-active', 'tab-background'].includes(merged.openMode)) {
      merged.openMode = DEFAULT_SETTINGS.openMode;
    }
    if (!['en', 'pl', 'auto'].includes(merged.lensLanguage)) {
      merged.lensLanguage = DEFAULT_SETTINGS.lensLanguage;
    }
    const width = Number(merged.popupWidth);
    merged.popupWidth = Number.isFinite(width) && width >= 380 && width <= 1000
      ? Math.round(width)
      : DEFAULT_SETTINGS.popupWidth;
    merged.enabled = Boolean(merged.enabled);
    merged.vintedDarkMode = Boolean(merged.vintedDarkMode);
    merged.reusePopup = Boolean(merged.reusePopup);
    merged.autoCloseOnReturn = Boolean(merged.autoCloseOnReturn);
    merged.showOnFeed = Boolean(merged.showOnFeed);
    merged.showOnGallery = Boolean(merged.showOnGallery);
    merged.showPriceBar = Boolean(merged.showPriceBar);
    merged.autoIdentifyWithLens = Boolean(merged.autoIdentifyWithLens);
    merged.autoFetchPrices = Boolean(merged.autoFetchPrices);

    const rawPortals = raw && typeof raw.enabledPortals === 'object' && raw.enabledPortals
      ? raw.enabledPortals
      : {};
    const normalizedPortals = {};
    for (const portal of PRICE_PORTALS) {
      normalizedPortals[portal.id] =
        typeof rawPortals[portal.id] === 'boolean' ? rawPortals[portal.id] : true;
    }
    merged.enabledPortals = normalizedPortals;

    if (!['subtle', 'hover'].includes(merged.buttonVisibility)) {
      merged.buttonVisibility = DEFAULT_SETTINGS.buttonVisibility;
    }
    return merged;
  }

  function normalizeQueryKey(query) {
    return typeof query === 'string'
      ? query.toLowerCase().replace(/\s+/g, ' ').trim()
      : '';
  }

  function buildLensUrl(imageUrl, lensLanguage = 'en') {
    const base = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`;
    if (lensLanguage === 'en') {
      return `${base}&hl=en&gl=us`;
    }
    if (lensLanguage === 'pl') {
      return `${base}&hl=pl&gl=pl`;
    }
    return base;
  }

  const RESALE_STOP_WORDS = new Set([
    'x',
    'by',
    'for',
    'the',
    'and',
    'with',
    'in',
    'of',
    'men',
    'mens',
    'women',
    'womens',
    'unisex',
    'kids',
    'youth',
    'gs',
    'ps',
    'td',
    'adult',
    'authentic',
    'original',
    'official',
    'limited',
    'edition',
    'special',
    'anniversary',
    'collab',
    'collaboration',
    'rare',
    'deadstock',
    'ds',
    'vnds',
    'nwt',
    'bnwt',
    'nwot',
    'brand',
    'new',
    'used',
    'pre-owned',
    'preowned',
    'size',
    'sz'
  ]);

  const COLOR_WORDS = new Set([
    'white',
    'black',
    'grey',
    'gray',
    'red',
    'blue',
    'green',
    'pink',
    'brown',
    'beige',
    'cream',
    'sail',
    'navy',
    'yellow',
    'orange',
    'purple',
    'silver',
    'gold',
    'tan',
    'olive',
    'khaki',
    'burgundy',
    'multicolor',
    'multi'
  ]);

  function isSkuCode(word) {
    // Matches style/SKU codes like IG1115, DZ5485-612, CW2288, FQ8127-100
    return /^[a-z]{1,4}\d{3,6}(?:-[a-z0-9]{2,4})?$/i.test(word);
  }

  function isOrdinalYearWord(word) {
    return /^(?:\d{1,2}(?:st|nd|rd|th)|19\d{2}|20\d{2})$/i.test(word);
  }

  function simplifyQueryForPortal(portalId, rawQuery) {
    if (typeof rawQuery !== 'string') {
      return '';
    }

    // Remove quotes, pipes, slashes, brackets that break strict Algolia/portal search
    let cleaned = rawQuery
      .replace(/["'“”‘’`()\[\]{}|/\\]+/g, ' ')
      .replace(/\s+[-–—:]+\s+/g, ' ')
      .replace(/[,;!?]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) {
      return '';
    }

    // eBay handles full detailed queries well
    if (portalId === 'ebay' || portalId === 'ebaySold') {
      return cleaned;
    }

    // Grailed, Depop, Vestiaire, and Vinted use strict AND matching: keep core brand + model words
    const maxWords = portalId === 'grailed' ? 5 : 4;
    const rawWords = cleaned.split(/\s+/);
    const deduped = [];
    const seen = new Set();

    for (const word of rawWords) {
      const lower = word.toLowerCase().replace(/^['’]|['’]s$/g, '');
      if (!lower || seen.has(lower)) continue;
      if (RESALE_STOP_WORDS.has(lower)) continue;
      if (isSkuCode(word) || isOrdinalYearWord(word)) continue;
      seen.add(lower);
      deduped.push(word);
    }

    // If still longer than maxWords, drop trailing/generic color words first
    let pruned = deduped;
    if (pruned.length > maxWords) {
      const withoutColors = pruned.filter((w, idx) => {
        const lower = w.toLowerCase();
        // Keep color word if it's part of a brand name at start (e.g. "Off-White", "Black Scale")
        if (idx === 0) return true;
        return !COLOR_WORDS.has(lower);
      });
      if (withoutColors.length >= 2) {
        pruned = withoutColors;
      }
    }

    const finalWords = (pruned.length >= 2 ? pruned : rawWords).slice(0, maxWords);
    return finalWords.join(' ').trim();
  }

  function broadenQueryOneStep(query) {
    const words = typeof query === 'string' ? query.trim().split(/\s+/).filter(Boolean) : [];
    if (words.length <= 2) {
      return null;
    }
    return words.slice(0, words.length - 1).join(' ');
  }

  function buildPortalUrl(portalId, query, origin) {
    const portal = PRICE_PORTALS.find((item) => item.id === portalId);
    if (!portal) {
      return null;
    }
    if (portal.searchType === 'photo') {
      return portal.buildUrl(query, origin);
    }
    const cleaned = simplifyQueryForPortal(portalId, query);
    if (!cleaned) {
      return null;
    }
    return portal.buildUrl(cleaned, origin);
  }

  function isValidHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) {
      return false;
    }
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function detectCurrency(text) {
    if (!text) {
      return null;
    }
    const upper = text.toUpperCase();
    if (/ZŁ|ZL\b|PLN\b/.test(upper)) return 'PLN';
    if (/(CA|C)\s*\$|CAD\b/.test(upper)) return 'CAD';
    if (/(AU|A)\s*\$|AUD\b/.test(upper)) return 'AUD';
    if (/£|GBP\b/.test(upper)) return 'GBP';
    if (/€|EUR\b/.test(upper)) return 'EUR';
    if (/CHF\b/.test(upper)) return 'CHF';
    if (/US\s*\$|\$|USD\b/.test(upper)) return 'USD';
    return null;
  }

  function parseNumericAmount(numStr) {
    if (!numStr) {
      return null;
    }
    const cleaned = numStr.replace(/[\s\u00A0\u202F]/g, '');
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');

    let normalized = cleaned;
    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        // European: 1.234,56
        normalized = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        // US: 1,234.56
        normalized = cleaned.replace(/,/g, '');
      }
    } else if (lastComma !== -1) {
      const afterComma = cleaned.length - lastComma - 1;
      normalized = afterComma === 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
    } else if (lastDot !== -1) {
      const afterDot = cleaned.length - lastDot - 1;
      if (afterDot === 3 && cleaned.split('.').length === 2 && cleaned.length >= 5) {
        normalized = cleaned.replace(/\./g, '');
      }
    }

    const value = parseFloat(normalized);
    return Number.isFinite(value) && value > 1 && value < 250000 ? value : null;
  }

  function parsePriceText(rawText, defaultCurrency = 'USD', requireCurrency = false) {
    if (typeof rawText !== 'string') {
      return null;
    }
    const compact = rawText.replace(/\s+/g, ' ').trim();
    if (
      !compact ||
      compact.length > 48 ||
      /shipping|dostawa|wysyłka|free|%|off\b|size\b|rozmiar/i.test(compact)
    ) {
      return null;
    }

    const detected = detectCurrency(compact);
    if (requireCurrency && !detected) {
      return null;
    }

    const currency = detected || defaultCurrency;
    const matches = compact.match(/\d[\d\s\u00A0\u202F.,]*/g);
    if (!matches || matches.length === 0) {
      return null;
    }

    const nums = matches
      .slice(0, 2)
      .map(parseNumericAmount)
      .filter((n) => n !== null);

    if (nums.length === 0) {
      return null;
    }
    const amount = nums.length === 2 && /\bto\b|\-|–|do/i.test(compact)
      ? (nums[0] + nums[1]) / 2
      : nums[0];

    return { amount, currency };
  }

  function computePriceStats(plnValues) {
    const valid = (plnValues || [])
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 250000)
      .sort((a, b) => a - b);

    if (valid.length === 0) {
      return null;
    }

    // Trim extreme 10% tails when sample is large enough to avoid outlier skew
    let working = valid;
    if (valid.length >= 6) {
      const trimCount = Math.max(1, Math.floor(valid.length * 0.1));
      if (valid.length - trimCount * 2 >= 3) {
        working = valid.slice(trimCount, valid.length - trimCount);
      }
    }

    const sum = working.reduce((acc, v) => acc + v, 0);
    const average = Math.round(sum / working.length);
    const mid = Math.floor(working.length / 2);
    const median = Math.round(
      working.length % 2 === 0
        ? (working[mid - 1] + working[mid]) / 2
        : working[mid]
    );

    return {
      average,
      median,
      min: Math.round(working[0]),
      max: Math.round(working[working.length - 1]),
      count: valid.length,
      updatedAt: Date.now()
    };
  }

  function formatPln(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      return '';
    }
    return `${Math.round(amount).toLocaleString('pl-PL')} zł`;
  }

  root.VintedLensShared = Object.freeze({
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    FALLBACK_PLN_RATES,
    VINTED_URL_PATTERNS,
    normalizeSettings,
    normalizeQueryKey,
    getVintedDomainInfo,
    buildVintedPhotoLensUrl,
    buildLensUrl,
    buildPortalUrl,
    simplifyQueryForPortal,
    broadenQueryOneStep,
    isValidHttpUrl,
    parsePriceText,
    computePriceStats,
    formatPln
  });
})(typeof self !== 'undefined' ? self : window);
