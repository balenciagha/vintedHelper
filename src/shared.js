(function initShared(root) {
  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    openMode: 'popup', // 'popup' | 'tab-active' | 'tab-background'
    popupWidth: 560,
    reusePopup: true,
    autoCloseOnReturn: true,
    showOnFeed: true,
    showOnGallery: true,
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
    if (!['subtle', 'hover'].includes(merged.buttonVisibility)) {
      merged.buttonVisibility = DEFAULT_SETTINGS.buttonVisibility;
    }
    return merged;
  }

  function buildLensUrl(imageUrl) {
    return `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`;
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
    DEFAULT_SETTINGS,
    VINTED_URL_PATTERNS,
    normalizeSettings,
    buildLensUrl,
    isValidHttpUrl
  });
})(typeof self !== 'undefined' ? self : window);
