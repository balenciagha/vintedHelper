(function initShared(root) {
  const PRICE_PORTALS = Object.freeze([
    Object.freeze({
      id: 'ebaySold',
      label: 'eBay Sold',
      title: 'Sprawdź sprzedane oferty na eBay (realne ceny)',
      accent: 'ebay-sold',
      buildUrl: (q) =>
        `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&LH_Sold=1&LH_Complete=1`
    }),
    Object.freeze({
      id: 'ebay',
      label: 'eBay',
      title: 'Sprawdź aktywne oferty na eBay',
      accent: 'ebay',
      buildUrl: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'grailed',
      label: 'Grailed',
      title: 'Sprawdź oferty na Grailed',
      accent: 'grailed',
      buildUrl: (q) => `https://www.grailed.com/shop?query=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'depop',
      label: 'Depop',
      title: 'Sprawdź oferty na Depop',
      accent: 'depop',
      buildUrl: (q) => `https://www.depop.com/search/?q=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'vestiaire',
      label: 'Vestiaire',
      title: 'Sprawdź oferty na Vestiaire Collective',
      accent: 'vestiaire',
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
    openMode: 'popup', // 'popup' | 'tab-active' | 'tab-background'
    popupWidth: 560,
    reusePopup: true,
    autoCloseOnReturn: true,
    showOnFeed: true,
    showOnGallery: true,
    showPriceBar: true,
    enabledPortals: DEFAULT_ENABLED_PORTALS,
    buttonVisibility: 'subtle' // 'subtle' | 'hover'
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
    const width = Number(merged.popupWidth);
    merged.popupWidth = Number.isFinite(width) && width >= 380 && width <= 1000
      ? Math.round(width)
      : DEFAULT_SETTINGS.popupWidth;
    merged.enabled = Boolean(merged.enabled);
    merged.reusePopup = Boolean(merged.reusePopup);
    merged.autoCloseOnReturn = Boolean(merged.autoCloseOnReturn);
    merged.showOnFeed = Boolean(merged.showOnFeed);
    merged.showOnGallery = Boolean(merged.showOnGallery);
    merged.showPriceBar = Boolean(merged.showPriceBar);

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

  function buildLensUrl(imageUrl) {
    return `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`;
  }

  function buildPortalUrl(portalId, query) {
    const cleaned = typeof query === 'string' ? query.trim() : '';
    if (!cleaned) {
      return null;
    }
    const portal = PRICE_PORTALS.find((item) => item.id === portalId);
    if (!portal) {
      return null;
    }
    return portal.buildUrl(cleaned);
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

  root.VintedLensShared = Object.freeze({
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    VINTED_URL_PATTERNS,
    normalizeSettings,
    buildLensUrl,
    buildPortalUrl,
    isValidHttpUrl
  });
})(typeof self !== 'undefined' ? self : window);
