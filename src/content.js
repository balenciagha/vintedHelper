(function initVintedLensContent() {
  if (window.__vintedLensHelperInitialized) {
    return;
  }
  window.__vintedLensHelperInitialized = true;

  const {
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    FALLBACK_PLN_RATES,
    t,
    getPortalTitle,
    normalizeSettings,
    normalizeQueryKey,
    isGenericBrandName,
    simplifyQueryForPortal,
    isValidHttpUrl,
    parsePriceText,
    formatPln
  } = window.VintedLensShared;

  const tr = (key, vars) => t(settings.uiLanguage, key, vars);

  const BTN_ATTR = 'data-vinted-lens-btn';
  const HOST_ATTR = 'data-vinted-lens-host';
  const IMG_BOUND_ATTR = 'data-vinted-lens-bound';
  const OWN_IMG_ATTR = 'data-vinted-lens-own';
  const PRICE_BAR_ATTR = 'data-vinted-lens-price-bar';
  const RELIST_UI_ATTR = 'data-vinted-relist-ui';
  const INBOX_UI_ATTR = 'data-vinted-inbox-ui';
  const MIN_PHOTO_EDGE = 88;
  const LOGO_ICON_URL = chrome.runtime.getURL('icons/h-mark.png');

  const GENERIC_BRANDS = new Set([
    'bez marki',
    'no brand',
    'unbranded',
    'sans marque',
    'ohne marke',
    'senza marca',
    'sin marca',
    'inne',
    'other',
    'sonstiges',
    'autre'
  ]);

  const LENS_SVG = `
    <svg class="vinted-lens-btn__icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M7.5 3.75A3.75 3.75 0 0 0 3.75 7.5v2a.75.75 0 0 1-1.5 0v-2A5.25 5.25 0 0 1 7.5 2.25h2a.75.75 0 0 1 0 1.5h-2Zm9 0h-2a.75.75 0 0 1 0-1.5h2A5.25 5.25 0 0 1 21.75 7.5v2a.75.75 0 0 1-1.5 0v-2a3.75 3.75 0 0 0-3.75-3.75ZM3 14.25a.75.75 0 0 1 .75.75v1.5a3.75 3.75 0 0 0 3.75 3.75h2a.75.75 0 0 1 0 1.5h-2a5.25 5.25 0 0 1-5.25-5.25V15a.75.75 0 0 1 .75-.75Z"/>
      <circle cx="12" cy="12" r="3.4" fill="currentColor"/>
      <circle cx="18.25" cy="18.25" r="2.25" fill="currentColor"/>
    </svg>
  `;

  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let scanScheduled = false;
  let lastUrl = location.href;
  let priceInputDebounce = null;
  let activeFetchToken = 0;
  const localPriceStats = new Map();

  function applyRootClasses() {
    const root = document.documentElement;
    if (!root) {
      return;
    }
    root.classList.toggle('vinted-lens--hover-only', settings.buttonVisibility === 'hover');
    root.classList.toggle('vinted-lens--disabled', !settings.enabled);
    root.classList.toggle('vinted-lens--dark-mode', Boolean(settings.vintedDarkMode));
  }

  function isItemDetailPage() {
    return /^\/items\/\d+/i.test(location.pathname);
  }

  function isVintedCdnUrl(url) {
    if (!isValidHttpUrl(url)) {
      return false;
    }
    try {
      const parsed = new URL(url);
      return /(^|\.)vinted\.net$/i.test(parsed.hostname);
    } catch {
      return false;
    }
  }

  function parseSrcsetBestUrl(srcset) {
    if (!srcset || typeof srcset !== 'string') {
      return null;
    }
    const candidates = srcset
      .split(/,\s+(?=https?:\/\/)/)
      .map((entry) => {
        const parts = entry.trim().split(/\s+/);
        const url = parts[0];
        const descriptor = parts[1] || '';
        let score = 0;
        if (descriptor.endsWith('w')) {
          score = parseFloat(descriptor) || 0;
        } else if (descriptor.endsWith('x')) {
          score = (parseFloat(descriptor) || 1) * 1000;
        }
        return { url, score };
      })
      .filter((item) => isValidHttpUrl(item.url));

    if (!candidates.length) {
      return null;
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  function extractBestImageUrl(img) {
    if (!img) {
      return null;
    }
    const fromSrcset = parseSrcsetBestUrl(img.getAttribute('srcset'));
    if (fromSrcset) {
      return fromSrcset;
    }
    const candidates = [
      img.currentSrc,
      img.src,
      img.getAttribute('src'),
      img.dataset ? img.dataset.src : null
    ];
    for (const candidate of candidates) {
      if (isValidHttpUrl(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function isAvatarOrUiImage(img, url) {
    if (!img) {
      return true;
    }
    if (url && /\/(24x24|32x32|40x40|48x48|50x50|64x64|70x70|100x100)\//i.test(url)) {
      return true;
    }

    const avatarSelector = [
      '[data-testid*="avatar" i]',
      '[class*="avatar" i]',
      '[class*="Avatar"]',
      '[data-testid*="user-photo" i]',
      '[class*="badge" i]',
      '[class*="icon" i]',
      'header',
      'nav',
      'footer'
    ].join(',');

    if (img.closest(avatarSelector)) {
      return true;
    }

    const alt = (img.getAttribute('alt') || '').toLowerCase();
    if (alt.includes('avatar') || alt.includes('profile picture')) {
      return true;
    }

    return false;
  }

  function classifyPhotoContext(img) {
    const feedCardAncestor = img.closest([
      '[data-testid*="product-item" i]',
      '[data-testid*="grid-item" i]',
      '[data-testid*="item-box" i]',
      '.feed-grid__item',
      '[class*="new-item-box"]',
      '[class*="ItemBox"]'
    ].join(','));

    if (feedCardAncestor) {
      return 'feed';
    }

    const overlayLink = img.closest('a[href*="/items/"]');
    if (overlayLink) {
      return 'feed';
    }

    const galleryAncestor = img.closest([
      '[data-testid*="item-photo" i]',
      '[data-testid*="photo-gallery" i]',
      '[class*="item-photo" i]',
      '[class*="ItemPhoto"]',
      '[class*="item-photos" i]',
      '[class*="gallery" i]',
      '[class*="lightbox" i]',
      '[role="dialog"]'
    ].join(','));

    if (galleryAncestor) {
      return 'gallery';
    }

    if (isItemDetailPage()) {
      return 'gallery';
    }

    return 'feed';
  }

  function isEligibleProductImage(img) {
    if (!img || !img.isConnected) {
      return false;
    }

    // Never show Google Lens H button on the create/edit listing form (avoids covering photo delete ×)
    if (/^\/items\/(?:new|\d+\/edit)\b/i.test(location.pathname)) {
      return false;
    }

    const url = extractBestImageUrl(img);
    if (!url || !isVintedCdnUrl(url)) {
      return false;
    }

    if (isAvatarOrUiImage(img, url)) {
      return false;
    }

    const rect = img.getBoundingClientRect();
    if (rect.width < MIN_PHOTO_EDGE || rect.height < MIN_PHOTO_EDGE) {
      return false;
    }

    const aspect = rect.width / rect.height;
    if (aspect > 3.2 || aspect < 0.25) {
      return false;
    }

    const context = classifyPhotoContext(img);
    if (context === 'feed' && !settings.showOnFeed) {
      return false;
    }
    if (context === 'gallery' && !settings.showOnGallery) {
      return false;
    }

    // Do not cover small gallery thumbnails (keeps thumbnail switching effortless)
    if (context === 'gallery') {
      if (rect.width < 130 || rect.height < 130) {
        return false;
      }
      if (img.closest('[class*="thumb" i], [data-testid*="thumb" i]')) {
        return false;
      }
    }

    return true;
  }

  function hasOtherProductImagesOrNavControls(container) {
    if (!container) {
      return false;
    }
    const imgs = container.querySelectorAll(`img:not([${OWN_IMG_ATTR}="1"])`);
    if (imgs.length > 1) {
      return true;
    }
    // Never hijack a carousel/gallery container that owns prev/next arrow buttons
    const navButtons = container.querySelectorAll(
      `button:not([${BTN_ATTR}="1"])`
    );
    for (const btn of navButtons) {
      if (!btn.querySelector(`img:not([${OWN_IMG_ATTR}="1"])`)) {
        // Ignore Vinted's favourite heart button on feed cards
        const isFav =
          btn.matches('[data-testid*="favourite" i], [class*="favourite" i], [aria-label*="ulubion" i], [aria-label*="favourite" i], [aria-label*="favorite" i]');
        if (!isFav) {
          return true;
        }
      }
    }
    return false;
  }

  function findHostContainer(img, context) {
    const imgRect = img.getBoundingClientRect();

    // On feed cards, prefer the container that also holds the clickable overlay link
    // so our button sits above the overlay link in the same stacking context.
    if (context === 'feed') {
      const imageContainer = img.closest(
        '.new-item-box__image, .new-item-box__image-container, [data-testid*="image-container" i]'
      );
      if (imageContainer && !hasOtherProductImagesOrNavControls(imageContainer)) {
        return imageContainer;
      }
    }

    // Walk up a few levels to find the tightest single-photo wrapper without touching carousel containers
    let candidate = img.parentElement;
    if (candidate && candidate.tagName === 'PICTURE') {
      candidate = candidate.parentElement;
    }
    let best = candidate;

    for (let depth = 0; depth < 4 && candidate && candidate !== document.body; depth++) {
      const tag = candidate.tagName;
      if (tag === 'PICTURE') {
        candidate = candidate.parentElement;
        continue;
      }

      if (hasOtherProductImagesOrNavControls(candidate)) {
        break;
      }

      const rect = candidate.getBoundingClientRect();
      const fitsTightly =
        Math.abs(rect.width - imgRect.width) <= 24 &&
        Math.abs(rect.height - imgRect.height) <= 24;

      if (tag === 'BUTTON' || tag === 'A') {
        const parent = candidate.parentElement;
        if (parent && !hasOtherProductImagesOrNavControls(parent)) {
          const pRect = parent.getBoundingClientRect();
          const parentFits =
            Math.abs(pRect.width - imgRect.width) <= 28 &&
            Math.abs(pRect.height - imgRect.height) <= 28;
          if (parentFits && parent.tagName !== 'BUTTON' && parent.tagName !== 'A') {
            return parent;
          }
        }
        best = candidate;
        break;
      }

      if (fitsTightly) {
        best = candidate;
        if (context === 'feed' && candidate.querySelector(':scope > a[href*="/items/"]')) {
          return candidate;
        }
      } else {
        break;
      }

      candidate = candidate.parentElement;
    }

    if (best && hasOtherProductImagesOrNavControls(best)) {
      return img.parentElement && img.parentElement.tagName !== 'PICTURE'
        ? img.parentElement
        : null;
    }

    return best;
  }

  function triggerLensSearch(btn, img, host, event) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const activeImg = img && img.isConnected ? img : host.querySelector(`img:not([${OWN_IMG_ATTR}="1"])`);
    const imageUrl = extractBestImageUrl(activeImg);
    if (!imageUrl) {
      return;
    }

    btn.classList.add('vinted-lens-btn--loading');

    const modeOverride = event.ctrlKey || event.metaKey
      ? 'tab-background'
      : event.shiftKey
        ? 'tab-active'
        : undefined;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'OPEN_GOOGLE_LENS',
          imageUrl,
          modeOverride,
          itemPath: isItemDetailPage() ? location.pathname : '',
          hintBrand: isItemDetailPage() ? extractItemBrand() : ''
        },
        () => {
          void chrome.runtime.lastError;
          setTimeout(() => {
            btn.classList.remove('vinted-lens-btn--loading');
          }, 320);
        }
      );
    } catch {
      btn.classList.remove('vinted-lens-btn--loading');
    }
  }

  function isInsidePhotoLightbox(img, host) {
    const el = img || host;
    if (!el) {
      return false;
    }
    if (
      el.closest(
        '[role="dialog"], [aria-modal="true"], [class*="lightbox" i], [data-testid*="lightbox" i], [class*="modal" i], [data-testid*="modal" i], [class*="fullscreen" i]'
      )
    ) {
      return true;
    }
    let node = el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      if (window.getComputedStyle(node).position === 'fixed') {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  }

  function createLensButton(img, host, context) {
    const insideInteractive = Boolean(host.closest('button, a'));
    const btn = document.createElement(insideInteractive ? 'span' : 'button');

    if (!insideInteractive) {
      btn.type = 'button';
    } else {
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
    }

    const inLightbox = isInsidePhotoLightbox(img, host);
    btn.className = `vinted-lens-btn vinted-lens-btn--${context}${inLightbox ? ' vinted-lens-btn--lightbox' : ''}`;
    btn.setAttribute(BTN_ATTR, '1');
    btn.setAttribute('aria-label', tr('lensBtnAria'));
    btn.title = tr('lensBtnTitle');
    btn.innerHTML = `<img class="vinted-lens-btn__logo" src="${LOGO_ICON_URL}" alt="" draggable="false" ${OWN_IMG_ATTR}="1" />`;

    const swallow = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    btn.addEventListener('pointerdown', swallow, true);
    btn.addEventListener('mousedown', swallow, true);
    btn.addEventListener('mouseup', swallow, true);

    btn.addEventListener(
      'click',
      (e) => triggerLensSearch(btn, img, host, e),
      true
    );

    btn.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          triggerLensSearch(btn, img, host, e);
        }
      },
      true
    );

    return btn;
  }

  function removeAllButtons() {
    document.querySelectorAll(`[${BTN_ATTR}="1"]`).forEach((btn) => btn.remove());
    document.querySelectorAll(`[${HOST_ATTR}="1"]`).forEach((host) => {
      host.removeAttribute(HOST_ATTR);
      host.classList.remove('vinted-lens-host');
    });
    document.querySelectorAll(`[${IMG_BOUND_ATTR}="1"]`).forEach((img) => {
      img.removeAttribute(IMG_BOUND_ATTR);
    });
    removePriceBar();
    removeRelistUi();
    removeInboxUi();
  }

  function removeRelistUi() {
    document.querySelectorAll(`[${RELIST_UI_ATTR}="1"]`).forEach((el) => el.remove());
  }

  function removeInboxUi() {
    document.querySelectorAll(`[${INBOX_UI_ATTR}="1"]`).forEach((el) => el.remove());
    document.querySelectorAll('.vinted-inbox-header-row').forEach((el) => {
      el.classList.remove('vinted-inbox-header-row');
    });
  }

  function removePriceBar() {
    document.querySelectorAll(`[${PRICE_BAR_ATTR}="1"]`).forEach((bar) => bar.remove());
    clearVintedPriceStyling();
  }

  function clearVintedPriceStyling() {
    document
      .querySelectorAll('.vinted-helper-price-base, .vinted-helper-price-fee, .vinted-helper-price--good, .vinted-helper-price--expensive')
      .forEach((el) => {
        el.classList.remove(
          'vinted-helper-price-base',
          'vinted-helper-price-fee',
          'vinted-helper-price--good',
          'vinted-helper-price--expensive'
        );
      });
  }

  function findVintedItemPriceElements() {
    if (!isItemDetailPage()) {
      return { baseEl: null, feeEl: null, totalPricePln: null };
    }

    const walletRe = /portfel|wallet|saldo|balance|kredyt/i;
    const feeLabelRe = /opłat|protection|käuferschutz|acheteur|protección|protezione|incl\.|łącznie/i;
    const purePriceRe = /^(?:[€£$]\s*\d[\d\s.,]*|\d[\d\s.,]*\s*(?:zł|pln|€|eur|£|gbp|\$|usd))$/i;

    let baseEl = document.querySelector('[data-testid="item-price"]');
    let feeEl = document.querySelector(
      '[data-testid="item-price-with-buyer-protection"], [data-testid="item-sidebar-price-with-buyer-protection"]'
    );

    const searchRoot =
      document.querySelector('[data-testid="item-sidebar-price-container"]') ||
      (baseEl && baseEl.parentElement && baseEl.parentElement.parentElement) ||
      document.querySelector('[data-testid="item-page-summary-plugin"]') ||
      document.querySelector('main');

    if (searchRoot) {
      const candidates = Array.from(searchRoot.querySelectorAll('p, span, div, button, h2, h3'));
      for (const el of candidates) {
        if (el.closest(`[${PRICE_BAR_ATTR}="1"]`)) continue;
        const text = cleanText(el.textContent || '');
        if (!text || text.length > 70 || walletRe.test(text)) continue;

        if (!baseEl && el.children.length <= 1 && purePriceRe.test(text)) {
          baseEl = el;
        }
      }

      // Find the innermost element for the "łącznie z opłatą Vinted" line (never wrapping baseEl)
      for (const el of candidates) {
        if (el.closest(`[${PRICE_BAR_ATTR}="1"]`)) continue;
        if (baseEl && (el === baseEl || el.contains(baseEl))) continue;
        const text = cleanText(el.textContent || '');
        if (!text || text.length > 75 || walletRe.test(text)) continue;
        if (!feeLabelRe.test(text) || !parsePriceText(text, 'PLN', true)) continue;

        if (!feeEl || feeEl.contains(el)) {
          feeEl = el;
        }
      }
    }

    // Extract numeric price in PLN (preferring total price with Vinted fee)
    let parsed = null;
    if (feeEl) {
      parsed = parsePriceText(cleanText(feeEl.textContent || ''), 'PLN', true);
    }
    if (!parsed && baseEl) {
      parsed = parsePriceText(cleanText(baseEl.textContent || ''), 'PLN', true);
    }

    let totalPricePln = null;
    if (parsed && typeof parsed.amount === 'number') {
      const rate = FALLBACK_PLN_RATES[parsed.currency] || 1;
      totalPricePln = parsed.amount * rate;
    }

    return { baseEl, feeEl, totalPricePln };
  }

  function applyVintedPriceStyling(verdict) {
    const { baseEl, feeEl } = findVintedItemPriceElements();
    if (!baseEl && !feeEl) {
      return;
    }

    const targets = [];
    if (baseEl) {
      baseEl.classList.add('vinted-helper-price-base');
      targets.push(baseEl);
    }
    if (feeEl && feeEl !== baseEl) {
      feeEl.classList.add('vinted-helper-price-fee');
      targets.push(feeEl);
    }

    for (const el of targets) {
      el.classList.remove('vinted-helper-price--good', 'vinted-helper-price--expensive');
      if (verdict === 'good') {
        el.classList.add('vinted-helper-price--good');
      } else if (verdict === 'expensive') {
        el.classList.add('vinted-helper-price--expensive');
      }
    }
  }

  function extractJsonLdProduct() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      try {
        const parsed = JSON.parse(script.textContent || '');
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && item['@type'] === 'Product') {
            const name = typeof item.name === 'string' ? item.name.trim() : '';
            let brand = '';
            if (typeof item.brand === 'string') {
              brand = item.brand.trim();
            } else if (item.brand && typeof item.brand.name === 'string') {
              brand = item.brand.name.trim();
            }
            if (name || brand) {
              return { name, brand };
            }
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }
    return { name: '', brand: '' };
  }

  function cleanText(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }

  function extractItemBrand() {
    const jsonLd = extractJsonLdProduct();
    const brandSelectors = [
      '[data-testid="item-attributes-brand"] [itemprop="name"]',
      '[data-testid="item-attributes-brand"] a',
      '[data-testid="item-page-summary-plugin"] a[href*="/brand/"]',
      'main a[href*="/brand/"]',
      '[itemprop="brand"] [itemprop="name"]',
      '[itemprop="brand"]'
    ];
    for (const sel of brandSelectors) {
      const el = document.querySelector(sel);
      const text = cleanText(el ? el.textContent : '');
      if (text && !isGenericBrandName(text)) {
        return text;
      }
    }
    if (jsonLd.brand && !isGenericBrandName(jsonLd.brand)) {
      return cleanText(jsonLd.brand);
    }
    return '';
  }

  function extractItemQuery() {
    const jsonLd = extractJsonLdProduct();

    // 1. Title from DOM (preferring Vinted summary plugin h1)
    let title = '';
    const titleSelectors = [
      '[data-testid="item-page-summary-plugin"] h1',
      '[data-testid="item-title"]',
      'h1[itemprop="name"]',
      'main h1',
      'h1'
    ];
    for (const sel of titleSelectors) {
      const el = document.querySelector(sel);
      const text = cleanText(el ? el.textContent : '');
      if (text && text.length >= 2) {
        title = text;
        break;
      }
    }
    if (!title && jsonLd.name) {
      title = cleanText(jsonLd.name);
    }
    if (!title) {
      const ogTitle = document.querySelector('meta[property="og:title"]');
      const rawOg = cleanText(ogTitle ? ogTitle.getAttribute('content') : document.title);
      title = rawOg.replace(/\s*[\|\-–]\s*Vinted.*$/i, '').trim();
    }

    // 2. Brand from structured DOM or JSON-LD (never from broad category breadcrumbs)
    const brand = extractItemBrand();

    // Strip noisy trailing size/condition fragments like "| Rozmiar L"
    title = title.replace(/\s*\|\s*(?:rozmiar|size|stan|nowa|używana).*$/i, '').trim();

    if (brand && title) {
      if (title.toLowerCase().includes(brand.toLowerCase())) {
        return title;
      }
      return `${brand} ${title}`;
    }

    return title || brand || '';
  }

  function findGalleryPhotoUrls() {
    const images = Array.from(document.querySelectorAll('img'));
    const entries = [];
    const seen = new Set();

    for (const img of images) {
      if (!img.isConnected) continue;
      const url = extractBestImageUrl(img);
      if (!url || seen.has(url) || !isVintedCdnUrl(url) || isAvatarOrUiImage(img, url)) continue;
      if (classifyPhotoContext(img) !== 'gallery') continue;

      const rect = img.getBoundingClientRect();
      if (rect.width < MIN_PHOTO_EDGE || rect.height < MIN_PHOTO_EDGE) continue;
      seen.add(url);
      entries.push({ url, area: rect.width * rect.height });
    }

    entries.sort((a, b) => b.area - a.area);
    return entries.map((item) => item.url);
  }

  function findPrimaryItemPhotoUrl(attemptIndex = 0) {
    const urls = findGalleryPhotoUrls();
    if (urls.length === 0) {
      return null;
    }
    // Retry #0 and #1 use primary photo; subsequent retries cycle other gallery photos
    const idx = attemptIndex <= 1 ? 0 : (attemptIndex - 1) % urls.length;
    return urls[idx];
  }

  function getBarSelectedQuery(bar) {
    return bar ? cleanText(bar.dataset.selectedQuery || '') : '';
  }

  function setBarSelectedQuery(bar, value, placeholderText) {
    if (!bar) {
      return;
    }
    const cleaned = cleanText(value || '');
    bar.dataset.selectedQuery = cleaned;
    const labelEl = bar.querySelector('.vinted-price-bar__select-label');
    const selectBtn = bar.querySelector('.vinted-price-bar__select');
    if (labelEl) {
      if (cleaned) {
        labelEl.textContent = cleaned;
        labelEl.classList.remove('is-placeholder');
      } else {
        labelEl.textContent = placeholderText || tr('readingName');
        labelEl.classList.add('is-placeholder');
      }
    }
    if (selectBtn) {
      selectBtn.title = cleaned || placeholderText || '';
    }
  }

  function renderNameDropdown(bar, names, activeValue) {
    const selectBtn = bar.querySelector('.vinted-price-bar__select');
    const chevronEl = bar.querySelector('.vinted-price-bar__select-chevron');
    const dropdownMenu = bar.querySelector('.vinted-price-bar__dropdown-menu');
    if (!selectBtn || !dropdownMenu) {
      return;
    }

    const uniqueNames = [];
    const seen = new Set();
    for (const raw of names || []) {
      const cleaned = cleanText(raw);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueNames.push(cleaned);
    }

    dropdownMenu.innerHTML = '';
    bar.dataset.lensNamesJson = JSON.stringify(uniqueNames);

    if (uniqueNames.length <= 1) {
      selectBtn.disabled = true;
      selectBtn.setAttribute('aria-expanded', 'false');
      dropdownMenu.classList.add('is-hidden');
      if (chevronEl) chevronEl.classList.add('is-hidden');
      return;
    }

    selectBtn.disabled = false;
    if (chevronEl) chevronEl.classList.remove('is-hidden');

    const activeLower = cleanText(activeValue || getBarSelectedQuery(bar)).toLowerCase();
    for (const name of uniqueNames) {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'vinted-price-bar__dropdown-item';
      const isSelected = name.toLowerCase() === activeLower;
      if (isSelected) {
        itemBtn.classList.add('is-selected');
      }
      itemBtn.title = name;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'vinted-price-bar__dropdown-item-text';
      labelSpan.textContent = name;

      const checkSpan = document.createElement('span');
      checkSpan.className = 'vinted-price-bar__dropdown-item-check';
      checkSpan.textContent = isSelected ? '✓' : '';

      itemBtn.appendChild(labelSpan);
      itemBtn.appendChild(checkSpan);

      itemBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setBarSelectedQuery(bar, name);
        dropdownMenu.classList.add('is-hidden');
        selectBtn.setAttribute('aria-expanded', 'false');
        renderNameDropdown(bar, uniqueNames, name);
        requestPriceEstimates(bar, name, false);
      });

      dropdownMenu.appendChild(itemBtn);
    }
  }

  function applyLensIdentificationToBar(bar, payload) {
    if (!bar || !payload || !payload.bestName) {
      return;
    }
    const statusChip = bar.querySelector('.vinted-price-bar__status');
    const retryBtn = bar.querySelector('.vinted-price-bar__retry');

    bar.dataset.autoIdentifyStarted = '1';
    setBarSelectedQuery(bar, payload.bestName);

    if (statusChip) {
      statusChip.classList.add('is-hidden');
      statusChip.classList.remove('is-loading');
    }

    if (retryBtn) {
      retryBtn.classList.add('is-hidden');
    }

    const vintedTitleFallback = extractItemQuery();
    const allNames = [payload.bestName, ...(payload.suggestions || [])];
    if (vintedTitleFallback) {
      allNames.push(vintedTitleFallback);
    }
    renderNameDropdown(bar, allNames.slice(0, 6), payload.bestName);

    requestPriceEstimates(bar, payload.bestName, false);
  }

  function showLensRetryButton(bar) {
    if (!bar || !bar.isConnected) {
      return;
    }
    const statusChip = bar.querySelector('.vinted-price-bar__status');
    const retryBtn = bar.querySelector('.vinted-price-bar__retry');

    if (statusChip) {
      statusChip.classList.add('is-hidden');
      statusChip.classList.remove('is-loading');
    }
    if (retryBtn) {
      retryBtn.classList.remove('is-hidden');
    }
    if (!getBarSelectedQuery(bar)) {
      const fallbackTitle = cleanText(bar.dataset.detectedQuery || extractItemQuery());
      if (fallbackTitle) {
        setBarSelectedQuery(bar, fallbackTitle);
        renderNameDropdown(bar, [fallbackTitle], fallbackTitle);
        requestPriceEstimates(bar, fallbackTitle, false);
      } else {
        setBarSelectedQuery(bar, '', tr('failedReadName'));
      }
    }
  }

  function startAutoLensIdentify(bar, force = false) {
    if (!bar || !bar.isConnected) {
      return;
    }
    if (!force && bar.dataset.autoIdentifyStarted === '1') {
      return;
    }
    if (!settings.enabled || (!force && !settings.autoIdentifyWithLens)) {
      return;
    }

    const statusChip = bar.querySelector('.vinted-price-bar__status');
    const retryBtn = bar.querySelector('.vinted-price-bar__retry');

    if (!force && getBarSelectedQuery(bar)) {
      bar.dataset.autoIdentifyStarted = '1';
      return;
    }

    const attemptIndex = Number(bar.dataset.lensAttempts || '0');
    const photoUrl = findPrimaryItemPhotoUrl(attemptIndex);
    if (!photoUrl) {
      if (force) {
        showLensRetryButton(bar);
      }
      return;
    }

    bar.dataset.autoIdentifyStarted = '1';
    bar.dataset.lensAttempts = String(attemptIndex + 1);

    if (retryBtn) {
      retryBtn.classList.add('is-hidden');
    }
    if (!getBarSelectedQuery(bar)) {
      setBarSelectedQuery(bar, '', tr('readingName'));
    }
    if (statusChip) {
      statusChip.textContent = '';
      statusChip.title = tr('readingName');
      statusChip.setAttribute('aria-label', tr('readingName'));
      statusChip.classList.remove('is-hidden');
      statusChip.classList.add('is-loading');
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'AUTO_IDENTIFY_WITH_LENS',
          imageUrl: photoUrl,
          itemPath: bar.dataset.itemPath || location.pathname,
          hintBrand: extractItemBrand(),
          force
        },
        (response) => {
          void chrome.runtime.lastError;
          if (!bar.isConnected) {
            return;
          }
          if (response && response.ok && response.cached && response.cached.bestName) {
            applyLensIdentificationToBar(bar, response.cached);
          } else if (!response || !response.ok) {
            showLensRetryButton(bar);
          }
        }
      );
    } catch {
      showLensRetryButton(bar);
    }
  }

  function getActivePortals() {
    const enabledMap = settings.enabledPortals || {};
    return PRICE_PORTALS.filter((portal) => enabledMap[portal.id] !== false);
  }

  function findPriceBarAnchor() {
    const summaryPlugin = document.querySelector('[data-testid="item-page-summary-plugin"]');
    if (summaryPlugin && summaryPlugin.parentElement) {
      return { node: summaryPlugin, position: 'afterend' };
    }

    const priceContainer = document.querySelector(
      '[data-testid="item-sidebar-price-container"], [data-testid="item-price"]'
    );
    if (priceContainer && priceContainer.parentElement) {
      return { node: priceContainer, position: 'afterend' };
    }

    const heading = document.querySelector('main h1, h1');
    if (heading && heading.parentElement) {
      return { node: heading.parentElement, position: 'afterend' };
    }

    return null;
  }

  function triggerPortalSearch(portalId, query, buttonEl, event) {
    const trimmed = cleanText(query);
    if (!trimmed) {
      return;
    }

    const modeOverride = event && (event.ctrlKey || event.metaKey)
      ? 'tab-background'
      : event && event.shiftKey
        ? 'tab-active'
        : undefined;

    if (buttonEl) {
      buttonEl.classList.add('vinted-price-pill--loading');
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'OPEN_PORTAL_SEARCH',
          portalId,
          query: trimmed,
          vintedOrigin: location.origin,
          modeOverride
        },
        () => {
          void chrome.runtime.lastError;
          if (buttonEl) {
            setTimeout(() => {
              buttonEl.classList.remove('vinted-price-pill--loading');
            }, 300);
          }
        }
      );
    } catch {
      if (buttonEl) {
        buttonEl.classList.remove('vinted-price-pill--loading');
      }
    }
  }

  function getStatsCacheKey(portalId, query) {
    return `${portalId}::${normalizeQueryKey(query)}`;
  }

  function updatePriceBarSummary(bar, query, portals) {
    const summaryEl = bar.querySelector('.vinted-price-bar__summary');
    if (!summaryEl) {
      return;
    }

    const validEntries = [];
    let needsEbayLogin = false;
    let wasBlocked = false;

    for (const portal of portals) {
      const stats = localPriceStats.get(getStatsCacheKey(portal.id, query));
      if (!stats) {
        continue;
      }
      if (stats.status === 'ok' && typeof stats.average === 'number') {
        validEntries.push({ portal, stats });
      } else if (stats.status === 'login_required' && portal.id === 'ebaySold') {
        needsEbayLogin = true;
      } else if (stats.status === 'blocked') {
        wasBlocked = true;
      }
    }

    if (validEntries.length > 0) {
      const combinedAvg = Math.round(
        validEntries.reduce((sum, entry) => sum + entry.stats.average, 0) / validEntries.length
      );
      const sourceNames = validEntries.map((entry) => entry.portal.label).join(', ');

      const { totalPricePln } = findVintedItemPriceElements();
      let verdict = null;
      let verdictHtml = '';

      if (typeof totalPricePln === 'number' && combinedAvg > 0) {
        const diffPct = Math.round(((totalPricePln - combinedAvg) / combinedAvg) * 100);
        if (totalPricePln <= combinedAvg) {
          verdict = 'good';
          const pctLabel = diffPct < 0 ? `${diffPct}%` : '0%';
          verdictHtml = `<span class="vinted-price-verdict vinted-price-verdict--good" title="${tr('summaryGoodOffer')}">${pctLabel}</span>`;
        } else {
          verdict = 'expensive';
          verdictHtml = `<span class="vinted-price-verdict vinted-price-verdict--expensive" title="${tr('summaryExpensive')}">+${diffPct}%</span>`;
        }
      }

      applyVintedPriceStyling(verdict);

      summaryEl.classList.remove('is-placeholder');
      summaryEl.innerHTML =
        `<span class="vinted-price-bar__summary-text">` +
        `${sourceNames}: <strong>~${formatPln(combinedAvg)}</strong>` +
        `</span>${verdictHtml}`;
      return;
    }

    applyVintedPriceStyling(null);

    if (needsEbayLogin) {
      summaryEl.classList.remove('is-placeholder');
      summaryEl.textContent = tr('summaryEbayLogin');
      return;
    }

    if (wasBlocked) {
      summaryEl.classList.remove('is-placeholder');
      summaryEl.textContent = tr('summaryBlocked');
      return;
    }

    summaryEl.classList.add('is-placeholder');
    summaryEl.textContent = tr('summaryPlaceholder');
  }

  function applyPriceBadgesToBar(bar, query, loadingPortalIds = new Set()) {
    const pillsWrap = bar.querySelector('.vinted-price-bar__pills');
    if (!pillsWrap) {
      return;
    }
    const portals = getActivePortals();

    for (const pill of pillsWrap.querySelectorAll('.vinted-price-pill')) {
      const portalId = pill.dataset.portalId;
      const portal = PRICE_PORTALS.find((p) => p.id === portalId);
      const priceSpan = pill.querySelector('.vinted-price-pill__price');
      if (!portal || !priceSpan) {
        continue;
      }

      const stats = localPriceStats.get(getStatsCacheKey(portalId, query));
      const portalTitle = getPortalTitle(portal, settings.uiLanguage);
      if (stats && stats.status === 'ok' && typeof stats.average === 'number') {
        pill.classList.add('has-price');
        priceSpan.textContent = `~${formatPln(stats.average)}`;
        priceSpan.className = 'vinted-price-pill__price is-visible';
        pill.title =
          `${portalTitle}\n` +
          `${tr('pillAvg')}: ${formatPln(stats.average)} | ` +
          `${tr('pillRange')}: ${formatPln(stats.min)}-${formatPln(stats.max)} (${tr('pillOffersCount', { count: stats.count })})\n` +
          `${tr('pillClickDetails')}`;
      } else if (loadingPortalIds.has(portalId)) {
        pill.classList.remove('has-price');
        priceSpan.textContent = '…';
        priceSpan.className = 'vinted-price-pill__price is-loading';
        pill.title = `${portalTitle} (${tr('pillLoadingAvg')})`;
      } else if (stats && stats.status === 'login_required') {
        pill.classList.remove('has-price');
        priceSpan.textContent = tr('pillLoginShort');
        priceSpan.className = 'vinted-price-pill__price is-visible';
        pill.title = tr('pillLoginTitle');
      } else {
        pill.classList.remove('has-price');
        priceSpan.textContent = '';
        priceSpan.className = 'vinted-price-pill__price';
        pill.title = `${portalTitle} (${tr('pillClickToCheck')})`;
      }
    }

    updatePriceBarSummary(bar, query, portals);
  }

  function getCurrentVintedItemId() {
    const match = location.pathname.match(/^\/items\/(\d+)/i);
    return match ? match[1] : '';
  }

  async function fetchSimilarVintedPricesSameOrigin(bar, fullQuery, token) {
    const simplified = simplifyQueryForPortal('vinted', fullQuery);
    if (!simplified || simplified.length < 2) {
      return;
    }

    const currentItemId = getCurrentVintedItemId();
    const apiUrl = `${location.origin}/api/v2/catalog/items?search_text=${encodeURIComponent(simplified)}&per_page=24`;

    try {
      const resp = await fetch(apiUrl, {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json, text/plain, */*'
        }
      });
      if (!resp.ok) {
        return;
      }
      const data = await resp.json();
      const items = data && Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        return;
      }

      const parsedPrices = [];
      for (const item of items) {
        if (!item) continue;
        if (currentItemId && String(item.id) === currentItemId) continue;

        let amount = null;
        let currency = 'PLN';

        if (item.price && typeof item.price === 'object') {
          amount = parseFloat(item.price.amount);
          currency = (item.price.currency_code || 'PLN').toUpperCase();
        } else if (typeof item.price === 'string' || typeof item.price === 'number') {
          amount = parseFloat(item.price);
          currency = (item.currency || 'PLN').toUpperCase();
        }

        if (Number.isFinite(amount) && amount > 1 && amount < 250000) {
          parsedPrices.push({ amount, currency });
        }
      }

      if (parsedPrices.length === 0 || token !== activeFetchToken || !bar.isConnected) {
        return;
      }

      chrome.runtime.sendMessage(
        {
          type: 'REPORT_PORTAL_PRICES',
          portalId: 'vinted',
          query: fullQuery,
          prices: parsedPrices
        },
        (response) => {
          void chrome.runtime.lastError;
          if (token !== activeFetchToken || !bar.isConnected) {
            return;
          }
          if (response && response.ok && response.stats) {
            localPriceStats.set(getStatsCacheKey('vinted', fullQuery), response.stats);
            applyPriceBadgesToBar(bar, fullQuery);
          }
        }
      );
    } catch {
      // Silently ignore if Vinted blocks or changes API; clicking Vinted pill still reads catalog DOM
    }
  }

  function requestPriceEstimates(bar, query, force = false) {
    const cleaned = cleanText(query);
    if (!cleaned || cleaned.length < 2) {
      applyPriceBadgesToBar(bar, '');
      return;
    }

    const portals = getActivePortals();
    const portalIds = portals.map((p) => p.id);
    if (portalIds.length === 0) {
      return;
    }

    const token = ++activeFetchToken;
    bar.dataset.lastFetchedQuery = normalizeQueryKey(cleaned);

    const loadingSet = new Set();
    if (force || settings.autoFetchPrices) {
      for (const p of portals) {
        if (p.supportsBackgroundFetch && (force || !localPriceStats.has(getStatsCacheKey(p.id, cleaned)))) {
          loadingSet.add(p.id);
        }
      }
    }
    applyPriceBadgesToBar(bar, cleaned, loadingSet);

    const shouldFetchVinted =
      portalIds.includes('vinted') &&
      (force || settings.autoFetchPrices) &&
      (force || !localPriceStats.has(getStatsCacheKey('vinted', cleaned)));

    if (shouldFetchVinted) {
      fetchSimilarVintedPricesSameOrigin(bar, cleaned, token).finally(() => {
        if (token === activeFetchToken && bar.isConnected) {
          applyPriceBadgesToBar(bar, cleaned);
        }
      });
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'FETCH_PRICE_ESTIMATES',
          query: cleaned,
          portalIds,
          force
        },
        (response) => {
          void chrome.runtime.lastError;
          if (token !== activeFetchToken || !bar.isConnected) {
            return;
          }
          if (response && response.ok && response.results) {
            for (const [portalId, stats] of Object.entries(response.results)) {
              localPriceStats.set(getStatsCacheKey(portalId, cleaned), stats);
            }
          }
          applyPriceBadgesToBar(bar, cleaned);
        }
      );
    } catch {
      applyPriceBadgesToBar(bar, cleaned);
    }
  }

  function renderPriceBarPortals(pillsWrap, bar, portals) {
    pillsWrap.innerHTML = '';
    for (const portal of portals) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `vinted-price-pill vinted-price-pill--${portal.accent}`;
      pill.title = `${getPortalTitle(portal, settings.uiLanguage)} (${tr('pillClickToCheck')})`;
      pill.dataset.portalId = portal.id;

      const iconSpan = document.createElement('span');
      iconSpan.className = 'vinted-price-pill__icon';
      iconSpan.innerHTML = portal.iconSvg || '';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'vinted-price-pill__name';
      nameSpan.textContent = portal.label;

      const priceSpan = document.createElement('span');
      priceSpan.className = 'vinted-price-pill__price';

      pill.appendChild(iconSpan);
      pill.appendChild(nameSpan);
      pill.appendChild(priceSpan);

      pill.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const query = getBarSelectedQuery(bar) || extractItemQuery();
        triggerPortalSearch(portal.id, query, pill, e);
      });
      pillsWrap.appendChild(pill);
    }
  }

  function syncPriceBar() {
    if (!settings.enabled || !settings.showPriceBar || !isItemDetailPage()) {
      removePriceBar();
      return;
    }

    const activePortals = getActivePortals();
    if (activePortals.length === 0) {
      removePriceBar();
      return;
    }

    const portalSignature = activePortals.map((p) => p.id).join(',');
    const currentPath = location.pathname;
    const detectedQuery = extractItemQuery();
    const existing = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);

    if (existing) {
      const sameItem = existing.dataset.itemPath === currentPath;
      if (sameItem) {
        const pillsWrap = existing.querySelector('.vinted-price-bar__pills');
        const currentQuery = getBarSelectedQuery(existing);
        existing.dataset.detectedQuery = detectedQuery;
        if (pillsWrap && existing.dataset.portalSig !== portalSignature) {
          renderPriceBarPortals(pillsWrap, existing, activePortals);
          existing.dataset.portalSig = portalSignature;
          if (currentQuery) {
            requestPriceEstimates(existing, currentQuery, false);
          }
        }
        if (existing.dataset.autoIdentifyStarted !== '1') {
          startAutoLensIdentify(existing);
        }
        applyPriceBadgesToBar(existing, currentQuery);
        return;
      }
      existing.remove();
      clearVintedPriceStyling();
    }

    const anchor = findPriceBarAnchor();
    if (!anchor) {
      return;
    }

    applyVintedPriceStyling(null);

    const bar = document.createElement('section');
    bar.className = 'vinted-price-bar';
    bar.setAttribute(PRICE_BAR_ATTR, '1');
    bar.dataset.itemPath = currentPath;
    bar.dataset.portalSig = portalSignature;
    bar.dataset.detectedQuery = detectedQuery;
    bar.dataset.selectedQuery = '';
    bar.dataset.autoIdentifyStarted = '0';

    bar.innerHTML = `
      <div class="vinted-price-bar__header">
        <span class="vinted-price-bar__title">
          <svg class="vinted-price-bar__icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path fill="currentColor" d="M21 20.25 16.65 15.9a7.5 7.5 0 1 0-1.06 1.06L19.94 21.3a.75.75 0 0 0 1.06-1.05ZM10.5 16.5a6 6 0 1 1 0-12 6 6 0 0 1 0 12Z"/>
          </svg>
          <span class="vinted-price-bar__title-text">${tr('priceBarTitle')}</span>
        </span>
        <div class="vinted-price-bar__actions">
          <span class="vinted-price-bar__status is-hidden"></span>
          <button type="button" class="vinted-price-bar__retry is-hidden" title="${tr('retryTitle')}">${tr('retryLabel')}</button>
        </div>
      </div>
      <div class="vinted-price-bar__input-wrap">
        <button type="button" class="vinted-price-bar__select" aria-haspopup="listbox" aria-expanded="false" disabled>
          <span class="vinted-price-bar__select-label is-placeholder">${tr('readingName')}</span>
          <span class="vinted-price-bar__select-chevron is-hidden" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="14" height="14">
              <path d="M5.5 7.75 10 12.25l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
        </button>
        <div class="vinted-price-bar__dropdown-menu is-hidden" role="listbox"></div>
      </div>
      <div class="vinted-price-bar__pills"></div>
      <div class="vinted-price-bar__summary is-placeholder">${tr('summaryPlaceholder')}</div>
    `;

    const retryBtn = bar.querySelector('.vinted-price-bar__retry');
    const selectBtn = bar.querySelector('.vinted-price-bar__select');
    const dropdownMenu = bar.querySelector('.vinted-price-bar__dropdown-menu');
    const pillsWrap = bar.querySelector('.vinted-price-bar__pills');

    const closeDropdown = () => {
      dropdownMenu.classList.add('is-hidden');
      selectBtn.setAttribute('aria-expanded', 'false');
    };

    retryBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      startAutoLensIdentify(bar, true);
    });

    selectBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (selectBtn.disabled) {
        return;
      }
      const willOpen = dropdownMenu.classList.contains('is-hidden');
      dropdownMenu.classList.toggle('is-hidden', !willOpen);
      selectBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    selectBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDropdown();
      }
    });

    renderPriceBarPortals(pillsWrap, bar, activePortals);
    anchor.node.insertAdjacentElement(anchor.position, bar);

    // Check cache first; if not cached yet, automatically identify via Google Lens
    try {
      chrome.runtime.sendMessage(
        { type: 'GET_CACHED_LENS_NAME', itemPath: currentPath },
        (response) => {
          void chrome.runtime.lastError;
          if (!bar.isConnected) {
            return;
          }
          if (response && response.ok && response.cached && response.cached.bestName) {
            applyLensIdentificationToBar(bar, response.cached);
          } else if (settings.autoIdentifyWithLens) {
            startAutoLensIdentify(bar);
          } else {
            setBarSelectedQuery(bar, detectedQuery, tr('noDetectedName'));
          }
        }
      );
    } catch {
      startAutoLensIdentify(bar);
    }
  }

  function cleanupButtonsBySettings() {
    document.querySelectorAll(`[${BTN_ATTR}="1"]`).forEach((btn) => {
      const host = btn.parentElement;
      const img = host ? host.querySelector(`img:not([${OWN_IMG_ATTR}="1"])`) : null;
      if (!img || !isEligibleProductImage(img)) {
        btn.remove();
        if (host) {
          host.removeAttribute(HOST_ATTR);
          host.classList.remove('vinted-lens-host');
        }
      }
    });
  }

  function attachButtonToImage(img) {
    if (!isEligibleProductImage(img)) {
      return;
    }

    const context = classifyPhotoContext(img);
    const host = findHostContainer(img, context);
    if (!host) {
      return;
    }

    const existingBtn = host.querySelector(`:scope > [${BTN_ATTR}="1"]`);
    if (existingBtn) {
      img.setAttribute(IMG_BOUND_ATTR, '1');
      return;
    }

    const computedPosition = window.getComputedStyle(host).position;
    if (computedPosition === 'static') {
      host.classList.add('vinted-lens-host');
    }
    host.setAttribute(HOST_ATTR, '1');
    img.setAttribute(IMG_BOUND_ATTR, '1');

    const btn = createLensButton(img, host, context);
    host.appendChild(btn);
  }

  const VINTED_CATALOG_BANNER_ID = 'vinted-portal-price-banner';
  let catalogBannerDismissed = false;
  let lastCatalogReportKey = '';
  let lastCatalogReportCount = 0;

  function isVintedCompCatalogPage() {
    if (!/^\/catalog/i.test(location.pathname)) {
      return false;
    }
    const params = new URLSearchParams(location.search);
    return params.get('vh_cmp') === '1' && Boolean((params.get('search_text') || '').trim());
  }

  function renderVintedCatalogSummaryBanner(stats) {
    if (catalogBannerDismissed || !stats || !settings.enabled || !settings.showPriceBar) {
      return;
    }

    let banner = document.getElementById(VINTED_CATALOG_BANNER_ID);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = VINTED_CATALOG_BANNER_ID;
      banner.className = 'vinted-portal-banner';
      document.documentElement.appendChild(banner);
    }

    banner.classList.toggle('is-dark', Boolean(settings.vintedDarkMode));

    const vintedPortal = PRICE_PORTALS.find((p) => p.id === 'vinted');
    const iconHtml = vintedPortal && vintedPortal.iconSvg ? vintedPortal.iconSvg : '';
    const minStr = Math.round(stats.min).toLocaleString('pl-PL');
    const maxStr = Math.round(stats.max).toLocaleString('pl-PL');

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--vinted">
            <span class="vinted-portal-banner__icon">${iconHtml}</span>
            <span>Vinted</span>
          </span>
          <span class="vinted-portal-banner__count">${tr('bannerOffers', { count: stats.count })}</span>
        </div>
        <button type="button" class="vinted-portal-banner__close" title="${tr('bannerCloseTitle')}" aria-label="${tr('bannerCloseAria')}">×</button>
      </div>
      <div class="vinted-portal-banner__hero">
        <span class="vinted-portal-banner__hero-label">${tr('bannerMarketAvg')}</span>
        <strong class="vinted-portal-banner__avg">~${formatPln(stats.average)}</strong>
      </div>
      <div class="vinted-portal-banner__stats">
        <span class="vinted-portal-banner__stat">${tr('bannerPriceRange')}</span>
        <span class="vinted-portal-banner__stat"><strong>${minStr}-${maxStr} zł</strong></span>
      </div>
    `;

    const closeBtn = banner.querySelector('.vinted-portal-banner__close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        catalogBannerDismissed = true;
        banner.remove();
      });
    }
  }

  function syncVintedCatalogCompBanner() {
    if (!isVintedCompCatalogPage()) {
      const existing = document.getElementById(VINTED_CATALOG_BANNER_ID);
      if (existing) existing.remove();
      return;
    }

    const params = new URLSearchParams(location.search);
    const searchText = cleanText(params.get('search_text') || '');
    if (!searchText) {
      return;
    }

    const cards = document.querySelectorAll(
      '[data-testid*="product-item" i], [data-testid*="grid-item" i], .feed-grid__item, [class*="new-item-box"]'
    );
    const prices = [];
    const seenCards = new Set();

    for (const card of cards) {
      if (prices.length >= 30) break;
      const root = card.closest('.feed-grid__item') || card;
      if (seenCards.has(root)) continue;
      seenCards.add(root);

      const priceEl =
        root.querySelector('[data-testid*="price-text" i]') ||
        root.querySelector('[data-testid*="price" i]');
      const raw = cleanText(priceEl ? priceEl.textContent : '');
      const parsed = parsePriceText(raw, 'PLN', true);
      if (parsed) {
        prices.push(parsed);
      }
    }

    if (prices.length === 0) {
      return;
    }

    const key = searchText.toLowerCase();
    if (key === lastCatalogReportKey && Math.abs(prices.length - lastCatalogReportCount) < 2) {
      return;
    }

    lastCatalogReportKey = key;
    lastCatalogReportCount = prices.length;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'REPORT_PORTAL_PRICES',
          portalId: 'vinted',
          query: searchText,
          prices
        },
        (response) => {
          void chrome.runtime.lastError;
          if (response && response.ok && response.stats) {
            renderVintedCatalogSummaryBanner(response.stats);
          }
        }
      );
    } catch {
      // Ignore
    }
  }

  // =========================================================
  // Relist ("Wystaw ponownie") for own closet & own listings
  // =========================================================
  const RELIST_PANEL_ID = 'vinted-relist-assistant';
  const RELIST_DELETE_BANNER_ID = 'vinted-relist-delete-banner';
  let relistAutofillStartedForUrl = '';
  let relistDeleteBannerDismissed = false;
  let relistPendingDeleteDraft = null;
  let relistDraftQueryInFlight = false;
  let relistLastDraftCheckTs = 0;
  let relistDeleteHighlightAppliedForUrl = '';
  let armedDeleteCloseItemId = '';

  const RELIST_ICON_SVG =
    '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M16.2 10a6.2 6.2 0 1 1-1.5-4.05M16.2 3.8v2.9h-2.9"/></svg>';

  function isNewItemPage() {
    return /^\/items\/new\/?$/i.test(location.pathname);
  }

  function isOwnItemPage() {
    if (!isItemDetailPage()) {
      return false;
    }
    const itemId = getCurrentVintedItemId();
    if (itemId && document.querySelector(`a[href*="/items/${itemId}/edit"]`)) {
      return true;
    }
    if (
      document.querySelector(
        'a[href*="/items/"][href*="/edit"], [data-testid*="edit-item" i], [data-testid*="delete-item" i], [data-testid*="bump-item" i]'
      )
    ) {
      return true;
    }
    return false;
  }

  function isOwnProfilePage() {
    if (!/^\/member\//i.test(location.pathname)) {
      return false;
    }
    if (/^\/member\/(?:register|login|signup)/i.test(location.pathname)) {
      return false;
    }
    if (
      document.querySelector(
        'a[href*="/settings/profile"], a[href*="/member/general/settings"], [data-testid*="edit-profile" i]'
      )
    ) {
      return true;
    }
    const main = document.querySelector('main') || document.body;
    if (!main) {
      return false;
    }
    const actionEls = main.querySelectorAll('a, button');
    for (const el of actionEls) {
      const text = cleanText(el.textContent || '').toLowerCase();
      if (
        text === 'edytuj profil' ||
        text === 'edit profile' ||
        text === 'podbij szafę' ||
        text === 'dodaj przedmiot'
      ) {
        return true;
      }
    }
    return false;
  }

  function extractItemIdFromHref(href) {
    if (!href) return '';
    const match = href.match(/\/items\/(\d+)/i);
    return match ? match[1] : '';
  }

  function normalizePriceInputValue(rawPrice) {
    if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) {
      return Number.isInteger(rawPrice) ? String(rawPrice) : rawPrice.toFixed(2);
    }
    if (typeof rawPrice === 'string') {
      const cleaned = rawPrice.replace(/[^\d.,]/g, '').replace(',', '.');
      const num = parseFloat(cleaned);
      if (Number.isFinite(num) && num > 0) {
        return Number.isInteger(num) ? String(num) : num.toFixed(2);
      }
    }
    return '';
  }

  function getVintedCdnPhotoToken(url) {
    if (typeof url !== 'string') return '';
    const match = url.match(/\/t\/([^/?#]+)/i);
    return match ? match[1].toLowerCase() : '';
  }

  function collectBlockedAvatarTokens() {
    const tokens = new Set();
    const avatarImgs = document.querySelectorAll(
      [
        'header img',
        'nav img',
        '[class*="avatar" i] img',
        '[class*="Avatar"] img',
        '[data-testid*="avatar" i] img',
        '[data-testid*="user-photo" i] img',
        '[data-testid*="profile" i] img',
        'img[alt*="avatar" i]',
        'img[alt*="profile" i]'
      ].join(',')
    );
    for (const img of avatarImgs) {
      const url = extractBestImageUrl(img);
      const token = getVintedCdnPhotoToken(url);
      if (token) tokens.add(token);
    }
    return tokens;
  }

  function dedupeHighResVintedPhotos(urls, blockedTokens = new Set()) {
    const out = [];
    const seen = new Set();
    for (const raw of urls || []) {
      if (!isValidHttpUrl(raw) || !isVintedCdnUrl(raw)) continue;
      if (/\/(24x24|32x32|40x40|48x48|50x50|64x64|70x70|100x100)\//i.test(raw)) continue;
      const token = getVintedCdnPhotoToken(raw);
      if (token && blockedTokens.has(token)) continue;
      // Deduplicate by CDN image token (or normalized base URL) while keeping full signed URL
      const baseKey = token || raw.split('?')[0].replace(/\/f800\//i, '/full/');
      if (seen.has(baseKey)) continue;
      seen.add(baseKey);
      out.push(raw);
      if (out.length >= 20) break;
    }
    return out;
  }

  function findStrictItemGalleryPhotos(blockedTokens) {
    const galleryContainers = document.querySelectorAll(
      [
        '[data-testid*="item-photo" i]',
        '[data-testid*="photo-gallery" i]',
        '[class*="item-photo" i]',
        '[class*="item-photos" i]',
        '[class*="ItemPhoto"]',
        '[class*="gallery" i]'
      ].join(',')
    );
    const urls = [];
    for (const container of galleryContainers) {
      for (const img of container.querySelectorAll('img')) {
        if (!img.isConnected) continue;
        if (img.closest('[data-testid*="seller" i], [data-testid*="user" i], [class*="avatar" i]')) {
          continue;
        }
        const url = extractBestImageUrl(img);
        if (!url || !isVintedCdnUrl(url) || isAvatarOrUiImage(img, url)) continue;
        urls.push(url);
      }
    }
    return dedupeHighResVintedPhotos(urls, blockedTokens);
  }

  function extractCleanCategoryPathFromDoc(docRoot, brandName = '') {
    const categoryPath = [];
    const brandLower = cleanText(brandName).toLowerCase();

    const pushCrumb = (rawText, href = '') => {
      const txt = cleanText(rawText);
      if (!txt || /^(?:strona główna|home|vinted|katalog|catalog|catalogue)$/i.test(txt)) return;
      if (href && /brand_ids|\/brand\//i.test(href)) return;
      if (brandLower && txt.toLowerCase().startsWith(`${brandLower} `)) return;
      if (!categoryPath.includes(txt)) {
        categoryPath.push(txt);
      }
    };

    // 1. DOM breadcrumb links (most reliable for full localized category tree)
    const domCrumbs = Array.from(
      docRoot.querySelectorAll(
        'nav[aria-label*="breadcrumb" i] a, [class*="breadcrumb" i] a, [data-testid*="breadcrumb" i] a, [itemtype*="BreadcrumbList"] a'
      )
    );
    for (const a of domCrumbs) {
      pushCrumb(a.textContent || '', a.getAttribute('href') || '');
    }

    // 2. JSON-LD BreadcrumbList (always present in Vinted SSR HTML even when DOM breadcrumbs differ)
    if (categoryPath.length === 0) {
      const scripts = docRoot.querySelectorAll('script[type="application/ld+json"]');
      for (const s of scripts) {
        try {
          const parsed = JSON.parse(s.textContent || '');
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const entry of list) {
            if (entry && entry['@type'] === 'BreadcrumbList' && Array.isArray(entry.itemListElement)) {
              for (const item of entry.itemListElement) {
                const name =
                  (item && typeof item.name === 'string' && item.name) ||
                  (item && item.item && typeof item.item.name === 'string' && item.item.name) ||
                  '';
                const href =
                  (item && typeof item.item === 'string' && item.item) ||
                  (item && item.item && typeof item.item['@id'] === 'string' && item.item['@id']) ||
                  '';
                pushCrumb(name, href);
              }
            }
          }
        } catch {
          // Ignore malformed JSON-LD
        }
      }
    }

    return categoryPath;
  }

  function scrapeCurrentItemDomForRelist(itemId, blockedTokens) {
    const jsonLd = extractJsonLdProduct();
    const titleEl =
      document.querySelector('[data-testid="item-page-summary-plugin"] h1') ||
      document.querySelector('[data-testid="item-title"]') ||
      document.querySelector('h1[itemprop="name"]') ||
      document.querySelector('main h1, h1');
    const title = cleanText(titleEl ? titleEl.textContent : jsonLd.name || '');

    const descEl =
      document.querySelector('[itemprop="description"]') ||
      document.querySelector('[data-testid="item-description"]') ||
      document.querySelector('[data-testid*="description" i]');
    const description = descEl ? (descEl.textContent || '').trim() : '';

    const { baseEl } = findVintedItemPriceElements();
    let price = '';
    if (baseEl) {
      const parsed = parsePriceText(cleanText(baseEl.textContent || ''), 'PLN', true);
      if (parsed && parsed.amount) {
        price = normalizePriceInputValue(parsed.amount);
      }
    }

    const getAttrText = (testIdPart) => {
      const el = document.querySelector(
        `[data-testid="item-attributes-${testIdPart}"] [itemprop="name"], [data-testid="item-attributes-${testIdPart}"] a, [data-testid="item-attributes-${testIdPart}"]`
      );
      if (!el) return '';
      const raw = cleanText(el.textContent || '');
      return raw.replace(/^(?:marka|brand|rozmiar|size|stan|condition|kolor|color)\s*:?\s*/i, '').trim();
    };

    const brand = getAttrText('brand') || jsonLd.brand || '';
    const size = getAttrText('size');
    const condition = getAttrText('status');
    const colorRaw = getAttrText('color');
    const materialRaw = getAttrText('material');

    const colors = colorRaw
      ? colorRaw.split(/[,/•]+/).map((c) => cleanText(c)).filter(Boolean)
      : [];
    const materials = materialRaw
      ? materialRaw.split(/[,/•]+/).map((m) => cleanText(m)).filter(Boolean)
      : [];

    const categoryPath = extractCleanCategoryPathFromDoc(document, brand);
    const category = categoryPath.length > 0 ? categoryPath[categoryPath.length - 1] : '';

    return {
      itemId,
      sourceUrl: `${location.origin}/items/${itemId}`,
      title,
      description,
      price,
      currency: 'PLN',
      photoUrls: findStrictItemGalleryPhotos(blockedTokens),
      brand,
      category,
      categoryPath,
      size,
      condition,
      colors,
      materials
    };
  }

  function extractPhotosArrayFromSerializedHtml(html) {
    const photos = [];
    const normalized = html.replace(/\\"/g, '"').replace(/\\u0026/g, '&');
    const markerRe = /"photos"\s*:\s*\[/g;
    let match;

    while ((match = markerRe.exec(normalized)) !== null) {
      const startIdx = match.index + match[0].length - 1;
      let depth = 0;
      let endIdx = -1;
      const limit = Math.min(normalized.length, startIdx + 60000);
      for (let i = startIdx; i < limit; i++) {
        const ch = normalized[i];
        if (ch === '[') depth++;
        else if (ch === ']') {
          depth--;
          if (depth === 0) {
            endIdx = i + 1;
            break;
          }
        }
      }
      if (endIdx === -1) continue;

      const slice = normalized.slice(startIdx, endIdx);
      const urlRe = /"(?:full_size_url|url)"\s*:\s*"(https:\/\/images\d*\.vinted\.net\/t\/[^"]+)"/gi;
      let uMatch;
      const foundInArray = [];
      while ((uMatch = urlRe.exec(slice)) !== null) {
        if (/\/f800\/|\/full\//i.test(uMatch[1])) {
          foundInArray.push(uMatch[1]);
        }
      }
      if (foundInArray.length > 0) {
        photos.push(...foundInArray);
        break;
      }
    }
    return photos;
  }

  async function fetchItemHtmlFallbackForRelist(itemId, blockedTokens) {
    try {
      const resp = await fetch(`${location.origin}/items/${itemId}`, {
        method: 'GET',
        credentials: 'same-origin'
      });
      if (!resp.ok) {
        return null;
      }
      const html = await resp.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');

      let title = '';
      let description = '';
      let price = '';
      let brand = '';
      const photos = [];

      const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
      for (const s of scripts) {
        try {
          const parsed = JSON.parse(s.textContent || '');
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const entry of list) {
            if (entry && entry['@type'] === 'Product') {
              if (!title && typeof entry.name === 'string') title = cleanText(entry.name);
              if (!description && typeof entry.description === 'string') description = entry.description.trim();
              if (!brand) {
                if (typeof entry.brand === 'string') brand = cleanText(entry.brand);
                else if (entry.brand && typeof entry.brand.name === 'string') brand = cleanText(entry.brand.name);
              }
              if (!price && entry.offers && entry.offers.price) {
                price = normalizePriceInputValue(entry.offers.price);
              }
              if (Array.isArray(entry.image)) {
                photos.push(...entry.image);
              } else if (typeof entry.image === 'string') {
                photos.push(entry.image);
              }
            }
          }
        } catch {
          // Ignore malformed JSON-LD
        }
      }

      // Extract ONLY the item's own serialized "photos":[...] array (never user.photo or similar items)
      const arrayPhotos = extractPhotosArrayFromSerializedHtml(html);
      if (arrayPhotos.length > 0) {
        photos.push(...arrayPhotos);
      }

      if (photos.length === 0) {
        const ogImg = doc.querySelector('meta[property="og:image"]');
        if (ogImg && ogImg.getAttribute('content')) {
          photos.push(ogImg.getAttribute('content'));
        }
      }

      const getDocAttr = (testIdPart) => {
        const el = doc.querySelector(
          `[data-testid="item-attributes-${testIdPart}"] [itemprop="name"], [data-testid="item-attributes-${testIdPart}"] a, [data-testid="item-attributes-${testIdPart}"]`
        );
        if (!el) return '';
        const raw = cleanText(el.textContent || '');
        return raw
          .replace(/^(?:marka|brand|rozmiar|size|stan|condition|kolor|color|tworzywo|materiał|material)\s*:?\s*/i, '')
          .trim();
      };

      const normalizedHtml = html.replace(/\\"/g, '"');
      const matchJsonField = (fieldName) => {
        const re = new RegExp(`"${fieldName}"\\s*:\\s*"([^"\\\\]{1,80})"`);
        const m = normalizedHtml.match(re);
        return m ? cleanText(m[1]) : '';
      };

      if (!brand) brand = getDocAttr('brand') || matchJsonField('brand_title');
      const size = getDocAttr('size') || matchJsonField('size_title');
      const condition = getDocAttr('status') || matchJsonField('status');
      const colorText = getDocAttr('color');
      const colors = colorText
        ? colorText.split(/[,/•]+/).map((c) => cleanText(c)).filter(Boolean)
        : [matchJsonField('color1'), matchJsonField('color2')].filter(Boolean);
      const materialText = getDocAttr('material');
      const materials = materialText
        ? materialText.split(/[,/•]+/).map((m) => cleanText(m)).filter(Boolean)
        : [];

      const categoryPath = extractCleanCategoryPathFromDoc(doc, brand);
      const category =
        (categoryPath.length > 0 ? categoryPath[categoryPath.length - 1] : '') ||
        matchJsonField('catalog_title');

      return {
        itemId,
        sourceUrl: `${location.origin}/items/${itemId}`,
        title,
        description,
        price,
        currency: 'PLN',
        photoUrls: dedupeHighResVintedPhotos(photos, blockedTokens),
        brand,
        category,
        categoryPath,
        size,
        condition,
        colors,
        materials
      };
    } catch {
      return null;
    }
  }

  async function collectItemRelistData(itemId) {
    const isCurrent = isItemDetailPage() && getCurrentVintedItemId() === String(itemId);
    const blockedTokens = collectBlockedAvatarTokens();
    const merged = {
      itemId: String(itemId),
      sourceUrl: `${location.origin}/items/${itemId}`,
      title: '',
      description: '',
      price: '',
      currency: 'PLN',
      photoUrls: [],
      brand: '',
      category: '',
      categoryPath: [],
      size: '',
      condition: '',
      colors: [],
      materials: []
    };

    // 1. Same-origin Vinted item API (most complete: description, all full-res photos, attributes)
    try {
      const resp = await fetch(`${location.origin}/api/v2/items/${encodeURIComponent(itemId)}`, {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json, text/plain, */*' }
      });
      if (resp.ok) {
        const json = await resp.json();
        const item = (json && json.item) || json;
        if (item && typeof item === 'object') {
          if (item.user && item.user.photo) {
            const uTok1 = getVintedCdnPhotoToken(item.user.photo.full_size_url || '');
            const uTok2 = getVintedCdnPhotoToken(item.user.photo.url || '');
            if (uTok1) blockedTokens.add(uTok1);
            if (uTok2) blockedTokens.add(uTok2);
          }

          if (typeof item.title === 'string') merged.title = cleanText(item.title);
          if (typeof item.description === 'string') merged.description = item.description.trim();

          if (item.price && typeof item.price === 'object') {
            merged.price = normalizePriceInputValue(item.price.amount);
            if (item.price.currency_code) merged.currency = String(item.price.currency_code).toUpperCase();
          } else if (item.price !== undefined) {
            merged.price = normalizePriceInputValue(item.price);
          } else if (item.price_numeric !== undefined) {
            merged.price = normalizePriceInputValue(item.price_numeric);
          }

          if (Array.isArray(item.photos)) {
            const apiPhotos = item.photos
              .map((p) => (p && (p.full_size_url || p.url || (p.high_resolution && p.high_resolution.url))) || '')
              .filter(Boolean);
            merged.photoUrls = dedupeHighResVintedPhotos(apiPhotos, blockedTokens);
          }

          merged.brand = cleanText(
            item.brand_title ||
              (item.brand && typeof item.brand === 'object' ? item.brand.title : item.brand) ||
              ''
          );
          merged.category = cleanText(
            item.catalog_title ||
              (item.catalog && typeof item.catalog === 'object' ? item.catalog.title : '') ||
              ''
          );
          merged.size = cleanText(
            item.size_title ||
              (item.size && typeof item.size === 'object' ? item.size.title : item.size) ||
              ''
          );
          merged.condition = cleanText(item.status || '');
          const cols = [item.color1, item.color2].filter((c) => typeof c === 'string' && c.trim());
          merged.colors = cols.map((c) => cleanText(c));
        }
      }
    } catch {
      // Fall back to DOM / HTML scrape
    }

    // 2. Fill any missing fields from current page DOM or fetched item HTML
    const needsFallback =
      !merged.title ||
      !merged.description ||
      merged.photoUrls.length === 0 ||
      !merged.size ||
      !merged.condition ||
      merged.colors.length === 0 ||
      merged.categoryPath.length === 0;
    const fallback = isCurrent
      ? scrapeCurrentItemDomForRelist(itemId, blockedTokens)
      : needsFallback
        ? await fetchItemHtmlFallbackForRelist(itemId, blockedTokens)
        : null;

    if (fallback) {
      if (!merged.title && fallback.title) merged.title = fallback.title;
      if (!merged.description && fallback.description) merged.description = fallback.description;
      if (!merged.price && fallback.price) merged.price = fallback.price;
      if (merged.photoUrls.length === 0 && fallback.photoUrls.length > 0) {
        merged.photoUrls = dedupeHighResVintedPhotos(fallback.photoUrls, blockedTokens);
      }
      if (!merged.brand && fallback.brand) merged.brand = fallback.brand;
      if (!merged.category && fallback.category) merged.category = fallback.category;
      if (merged.categoryPath.length === 0 && Array.isArray(fallback.categoryPath) && fallback.categoryPath.length > 0) {
        merged.categoryPath = fallback.categoryPath;
      }
      if (!merged.size && fallback.size) merged.size = fallback.size;
      if (!merged.condition && fallback.condition) merged.condition = fallback.condition;
      if (merged.colors.length === 0 && Array.isArray(fallback.colors) && fallback.colors.length > 0) {
        merged.colors = fallback.colors;
      }
      if (merged.materials.length === 0 && Array.isArray(fallback.materials) && fallback.materials.length > 0) {
        merged.materials = fallback.materials;
      }
    }

    return merged;
  }

  async function handleRelistClick(itemId, btn, event) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (!itemId || btn.dataset.busy === '1') {
      return;
    }

    btn.dataset.busy = '1';
    const labelEl = btn.querySelector('.vinted-relist-btn__label');
    const originalText = labelEl ? labelEl.textContent : tr('relistLabel');
    if (labelEl) labelEl.textContent = tr('relistLoading');
    btn.classList.add('is-loading');

    try {
      const draft = await collectItemRelistData(itemId);
      chrome.runtime.sendMessage(
        {
          type: 'START_RELIST_ITEM',
          draft,
          vintedOrigin: location.origin
        },
        () => {
          void chrome.runtime.lastError;
          btn.dataset.busy = '0';
          btn.classList.remove('is-loading');
          if (labelEl) labelEl.textContent = originalText;
        }
      );
    } catch {
      btn.dataset.busy = '0';
      btn.classList.remove('is-loading');
      if (labelEl) labelEl.textContent = originalText;
    }
  }

  function createRelistButton(itemId, variant) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vinted-relist-btn vinted-relist-btn--${variant}`;
    btn.setAttribute(RELIST_UI_ATTR, '1');
    btn.dataset.relistItemId = String(itemId);
    btn.title = tr('relistBtnTitle');
    btn.innerHTML = `<span class="vinted-relist-btn__icon">${RELIST_ICON_SVG}</span><span class="vinted-relist-btn__label">${tr('relistLabel')}</span>`;

    const swallow = (e) => {
      e.stopPropagation();
    };
    btn.addEventListener('pointerdown', swallow, true);
    btn.addEventListener('mousedown', swallow, true);
    btn.addEventListener('click', (e) => handleRelistClick(itemId, btn, e), true);
    return btn;
  }

  function syncOwnItemRelistButton() {
    if (!isOwnItemPage()) {
      document.querySelectorAll('.vinted-relist-btn--item').forEach((el) => el.remove());
      return;
    }

    const itemId = getCurrentVintedItemId();
    if (!itemId) return;

    const existing = document.querySelector('.vinted-relist-btn--item');
    if (existing && existing.dataset.relistItemId === itemId) {
      return;
    }
    if (existing) {
      existing.remove();
    }

    const editLink =
      document.querySelector(`a[href*="/items/${itemId}/edit"]`) ||
      document.querySelector('a[href*="/items/"][href*="/edit"]') ||
      document.querySelector('[data-testid*="edit-item" i]');

    const btn = createRelistButton(itemId, 'item');

    if (editLink && editLink.parentElement) {
      editLink.parentElement.insertAdjacentElement('afterend', btn);
      return;
    }

    const priceBar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
    if (priceBar) {
      priceBar.insertAdjacentElement('beforebegin', btn);
      return;
    }

    const anchor = findPriceBarAnchor();
    if (anchor) {
      anchor.node.insertAdjacentElement(anchor.position, btn);
    }
  }

  function findOuterClosetItemCard(link, itemId) {
    let cur = link.parentElement;
    let best = null;

    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
      const allLinks = cur.querySelectorAll('a[href*="/items/"]');
      let hasOtherItem = false;
      for (const a of allLinks) {
        const id = extractItemIdFromHref(a.getAttribute('href') || '');
        if (id && id !== itemId) {
          hasOtherItem = true;
          break;
        }
      }
      if (hasOtherItem) {
        break;
      }

      const hasImg = Boolean(cur.querySelector(`img:not([${OWN_IMG_ATTR}="1"])`));
      const hasDetailsOrBump =
        Boolean(
          cur.querySelector(
            `button:not([${BTN_ATTR}="1"]):not([${RELIST_UI_ATTR}="1"]):not([data-testid*="favourite" i])`
          )
        ) || /zł|pln|€|£|\$|wyświetl|views|polub/i.test(cur.textContent || '');

      if (hasImg && hasDetailsOrBump) {
        best = cur;
        if (cur.matches('.feed-grid__item, [data-testid*="grid-item" i], [class*="grid__item" i]')) {
          break;
        }
      }

      cur = cur.parentElement;
    }

    return best;
  }

  function syncOwnProfileRelistButtons() {
    if (!isOwnProfilePage()) {
      document.querySelectorAll('.vinted-relist-btn--card').forEach((el) => el.remove());
      return;
    }

    const main = document.querySelector('main') || document.body;
    if (!main) return;

    const itemLinks = main.querySelectorAll('a[href*="/items/"]');
    const handledCards = new Set();

    for (const link of itemLinks) {
      const itemId = extractItemIdFromHref(link.getAttribute('href') || '');
      if (!itemId) continue;

      const card = findOuterClosetItemCard(link, itemId);
      if (!card || handledCards.has(card)) continue;
      handledCards.add(card);

      if (card.querySelector('.vinted-relist-btn--card')) {
        continue;
      }

      const bumpBtn = Array.from(card.querySelectorAll('button, a')).find((el) => {
        if (el.closest(`[${BTN_ATTR}="1"]`) || el.closest(`[${RELIST_UI_ATTR}="1"]`)) {
          return false;
        }
        return /^(?:podbij|bump|boost|push|mettre en avant|hervorheben)$/i.test(
          cleanText(el.textContent || '')
        );
      });

      const btn = createRelistButton(itemId, 'card');
      if (bumpBtn && bumpBtn.parentElement) {
        const bumpCs = window.getComputedStyle(bumpBtn);
        const bumpHeight = parseFloat(bumpCs.height);
        if (Number.isFinite(bumpHeight) && bumpHeight >= 28 && bumpHeight <= 48) {
          btn.style.height = `${Math.round(bumpHeight)}px`;
        }
        if (bumpCs.borderRadius && bumpCs.borderRadius !== '0px') {
          btn.style.borderRadius = bumpCs.borderRadius;
        }
        const parentCs = window.getComputedStyle(bumpBtn.parentElement);
        const isHorizontalFlex =
          parentCs.display.includes('flex') && parentCs.flexDirection.startsWith('row');
        if (!isHorizontalFlex) {
          bumpBtn.insertAdjacentElement('afterend', btn);
        } else {
          bumpBtn.parentElement.insertAdjacentElement('afterend', btn);
        }
      } else {
        card.appendChild(btn);
      }
    }
  }

  function setReactFormValue(el, value, shouldBlur = true) {
    if (!el || value === undefined || value === null || value === '') {
      return false;
    }
    const strVal = String(value);

    // 1. Prefer native browser text insertion (execCommand 'insertText') so React 18 & masked
    //    inputs (like Vinted's Price field) receive real beforeinput/InputEvent just like typing.
    let applied = false;
    try {
      el.focus();
      if (typeof el.select === 'function') {
        el.select();
      }
      if (typeof document.execCommand === 'function') {
        applied = Boolean(document.execCommand('insertText', false, strVal));
      }
    } catch {
      applied = false;
    }

    // 2. Fallback to native prototype value setter + InputEvent if execCommand was blocked/noop
    const currentNorm = String(el.value || '').replace(/\s+/g, '');
    const targetNorm = strVal.replace(/\s+/g, '');
    if (!applied || !currentNorm || (!currentNorm.includes(targetNorm) && !currentNorm.includes(targetNorm.replace('.', ',')))) {
      const proto =
        el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value');
      const lastValue = el.value;
      if (setter && typeof setter.set === 'function') {
        setter.set.call(el, strVal);
      } else {
        el.value = strVal;
      }
      if (el._valueTracker) {
        el._valueTracker.setValue(lastValue === strVal ? '' : lastValue);
      }
      try {
        el.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: true,
            inputType: 'insertText',
            data: strVal
          })
        );
      } catch {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (shouldBlur) {
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    }
    return true;
  }

  function dataUrlToFileObj(dataUrl, filename, mimeType) {
    const parts = dataUrl.split(',');
    const byteString = atob(parts[1] || '');
    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) {
      bytes[i] = byteString.charCodeAt(i);
    }
    return new File([bytes], filename, { type: mimeType || 'image/jpeg', lastModified: Date.now() });
  }

  function fetchRelistPhotoViaBg(imageUrl) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'FETCH_RELIST_PHOTO', imageUrl }, (resp) => {
          void chrome.runtime.lastError;
          resolve(resp && resp.ok && resp.dataUrl ? resp : null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRelistAssistantPanel(draft, statusState) {
    let panel = document.getElementById(RELIST_PANEL_ID);
    if (!panel) {
      panel = document.createElement('aside');
      panel.id = RELIST_PANEL_ID;
      panel.className = 'vinted-relist-panel';
      panel.setAttribute(RELIST_UI_ATTR, '1');
      document.documentElement.appendChild(panel);
    }
    panel.classList.toggle('is-dark', Boolean(settings.vintedDarkMode));

    const paramRows = [];
    if (draft.category) paramRows.push([tr('relistParamCategory'), draft.category]);
    if (draft.brand) paramRows.push([tr('relistParamBrand'), draft.brand]);
    if (draft.size) paramRows.push([tr('relistParamSize'), draft.size]);
    if (draft.condition) paramRows.push([tr('relistParamCondition'), draft.condition]);
    if (Array.isArray(draft.colors) && draft.colors.length > 0) {
      paramRows.push([tr('relistParamColor'), draft.colors.join(', ')]);
    }
    if (Array.isArray(draft.materials) && draft.materials.length > 0) {
      paramRows.push([tr('relistParamMaterial'), draft.materials.join(', ')]);
    }

    const totalPhotos = Array.isArray(draft.photoUrls) ? draft.photoUrls.length : 0;
    const photoStatusLabel =
      totalPhotos === 0
        ? tr('relistNoPhotos')
        : statusState.photosUploaded > 0
          ? tr('relistPhotosCount', { uploaded: statusState.photosUploaded, total: totalPhotos })
          : tr('relistPhotosLoading', { total: totalPhotos });

    const checkItems = [
      { ok: statusState.photosUploaded > 0, label: photoStatusLabel },
      { ok: statusState.titleFilled, label: tr('relistCheckTitle') },
      { ok: statusState.descFilled, label: tr('relistCheckDesc') },
      { ok: statusState.priceFilled, label: draft.price ? `${tr('relistCheckPrice')} (${draft.price})` : tr('relistCheckPrice') }
    ];
    if (draft.category || (draft.categoryPath && draft.categoryPath.length > 0)) {
      checkItems.push({ ok: Boolean(statusState.categoryFilled), label: tr('relistParamCategory') });
    }
    if (draft.brand) {
      checkItems.push({ ok: Boolean(statusState.brandFilled), label: tr('relistParamBrand') });
    }
    if (draft.size) {
      checkItems.push({ ok: Boolean(statusState.sizeFilled), label: tr('relistParamSize') });
    }
    if (draft.condition) {
      checkItems.push({ ok: Boolean(statusState.conditionFilled), label: tr('relistParamCondition') });
    }
    if (Array.isArray(draft.colors) && draft.colors.length > 0) {
      checkItems.push({ ok: Boolean(statusState.colorFilled), label: tr('relistParamColor') });
    }

    const checksHtml = checkItems
      .map(
        (c) =>
          `<span class="vinted-relist-panel__chip ${c.ok ? 'is-ok' : ''}">${c.ok ? '✓' : '…'} ${escapeHtml(c.label)}</span>`
      )
      .join('');

    const paramsHtml =
      paramRows.length > 0
        ? `<div class="vinted-relist-panel__params">
            <div class="vinted-relist-panel__params-title">${tr('relistPanelParamsTitle')}</div>
            ${paramRows
              .map(
                ([k, v]) =>
                  `<div class="vinted-relist-panel__param-row"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`
              )
              .join('')}
          </div>`
        : '';

    panel.innerHTML = `
      <div class="vinted-relist-panel__header">
        <div class="vinted-relist-panel__brand">
          <span class="vinted-relist-panel__badge">${RELIST_ICON_SVG}<span>${tr('relistLabel')}</span></span>
        </div>
        <button type="button" class="vinted-portal-banner__close" data-relist-close="1" title="${tr('bannerCloseAria')}" aria-label="${tr('bannerCloseAria')}">×</button>
      </div>
      <div class="vinted-relist-panel__checks">${checksHtml}</div>
      ${paramsHtml}
      <div class="vinted-relist-panel__footer">
        <button type="button" class="vinted-relist-panel__btn" data-relist-refill="1">${tr('relistRefillBtn')}</button>
        <a class="vinted-relist-panel__link" href="${escapeHtml(draft.sourceUrl)}" target="_blank" rel="noopener">${tr('relistOriginalLink')}</a>
      </div>
      <div class="vinted-relist-panel__hint">${tr('relistPanelHint')}</div>
    `;

    const closeBtn = panel.querySelector('[data-relist-close="1"]');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => panel.remove());
    }
    const refillBtn = panel.querySelector('[data-relist-refill="1"]');
    if (refillBtn) {
      refillBtn.addEventListener('click', () => {
        runRelistFormAutofill(draft, true);
      });
    }
  }

  function sleepMs(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findRelistFormInput(selectors, placeholderPatterns) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (isElementVisible(el)) return el;
    }
    const inputs = Array.from(document.querySelectorAll('main input, form input'));
    for (const input of inputs) {
      if (input.type === 'hidden' || input.type === 'file' || !isElementVisible(input)) continue;
      const ph = (input.getAttribute('placeholder') || '').toLowerCase();
      const aria = (input.getAttribute('aria-label') || '').toLowerCase();
      const id = (input.id || '').toLowerCase();
      const name = (input.name || '').toLowerCase();
      for (const re of placeholderPatterns) {
        if (re.test(ph) || re.test(aria) || re.test(id) || re.test(name)) {
          return input;
        }
      }
    }
    return null;
  }

  function triggerRealClick(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    } catch {
      // Ignore
    }
    const opts = { bubbles: true, cancelable: true, view: window };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', opts));
    } catch {
      // Ignore
    }
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    try {
      el.dispatchEvent(new PointerEvent('pointerup', opts));
    } catch {
      // Ignore
    }
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function findFieldWrapper(inputEl) {
    let node = inputEl ? inputEl.parentElement : null;
    for (let i = 0; i < 6 && node && node !== document.body; i++) {
      const parent = node.parentElement;
      if (!parent || parent === document.body || parent.tagName === 'FORM' || parent.tagName === 'MAIN') {
        break;
      }
      const otherTextInputs = Array.from(parent.querySelectorAll('input')).filter(
        (inp) =>
          inp !== inputEl &&
          !['hidden', 'file', 'checkbox', 'radio'].includes(inp.type) &&
          isElementVisible(inp)
      );
      if (otherTextInputs.length > 0) {
        break;
      }
      node = parent;
    }
    return node;
  }

  async function openAndCaptureDropdown(inputEl) {
    if (!inputEl) return null;
    const fieldRow = findFieldWrapper(inputEl);

    const beforeVisible = new WeakSet();
    if (fieldRow) {
      fieldRow.querySelectorAll('div, ul, section').forEach((el) => {
        if (isElementVisible(el)) beforeVisible.add(el);
      });
    }
    const beforeBodyChildren = new Set(Array.from(document.body.children));

    try {
      inputEl.scrollIntoView({ behavior: 'instant', block: 'center' });
    } catch {
      // Ignore
    }
    inputEl.focus();
    triggerRealClick(inputEl);

    await sleepMs(320);

    // 1. Newly mounted portal under document.body
    for (const child of Array.from(document.body.children)) {
      if (
        !beforeBodyChildren.has(child) &&
        isElementVisible(child) &&
        !child.closest(`[${RELIST_UI_ATTR}="1"]`)
      ) {
        return child;
      }
    }

    // 2. Newly visible dropdown panel inside this field's wrapper
    if (fieldRow) {
      const newlyVisible = [];
      fieldRow.querySelectorAll('div, ul, section').forEach((el) => {
        if (!beforeVisible.has(el) && !el.contains(inputEl) && isElementVisible(el)) {
          const r = el.getBoundingClientRect();
          if (r.height >= 40 && r.width >= 110) {
            newlyVisible.push({ el, area: r.width * r.height });
          }
        }
      });
      if (newlyVisible.length > 0) {
        newlyVisible.sort((a, b) => b.area - a.area);
        return newlyVisible[0].el;
      }

      // 3. Already-mounted positioned dropdown panel inside fieldRow
      const floating = [];
      fieldRow.querySelectorAll('div, ul, section').forEach((el) => {
        if (!isElementVisible(el) || el.contains(inputEl)) return;
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (
          (st.position === 'absolute' || st.position === 'fixed' || Number(st.zIndex) > 0) &&
          r.height >= 40 &&
          r.width >= 110
        ) {
          floating.push({ el, area: r.width * r.height });
        }
      });
      if (floating.length > 0) {
        floating.sort((a, b) => b.area - a.area);
        return floating[0].el;
      }
    }

    return findOpenDropdownScope(inputEl);
  }

  function findOpenDropdownScope(inputEl) {
    if (inputEl) {
      const fieldRow = findFieldWrapper(inputEl);
      if (fieldRow) {
        const floating = [];
        fieldRow.querySelectorAll('div, ul, section').forEach((el) => {
          if (!isElementVisible(el) || el.contains(inputEl)) return;
          const st = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (
            (st.position === 'absolute' || st.position === 'fixed' || Number(st.zIndex) > 0) &&
            r.height >= 40 &&
            r.width >= 110
          ) {
            floating.push({ el, area: r.width * r.height });
          }
        });
        if (floating.length > 0) {
          floating.sort((a, b) => b.area - a.area);
          return floating[0].el;
        }
      }
    }

    const globalMenus = document.querySelectorAll(
      '[role="listbox"], [role="menu"], [class*="InputDropdown__menu" i], [class*="Dropdown__menu" i], [class*="Popper" i]'
    );
    for (const menu of globalMenus) {
      if (isElementVisible(menu) && !menu.closest(`[${RELIST_UI_ATTR}="1"]`)) {
        return menu;
      }
    }
    return null;
  }

  function resolveClickableOptionTarget(leafEl, scope) {
    if (!leafEl) return null;
    const clickable = leafEl.closest(
      'label, button, [role="option"], [role="menuitem"], [role="button"], li, [tabindex], [class*="Cell__cell" i]'
    );
    if (clickable && scope.contains(clickable) && clickable !== scope) {
      return clickable;
    }
    // Walk up 1–2 levels in case a styled div row wraps the leaf span + checkbox/radio
    let cur = leafEl;
    for (let i = 0; i < 3 && cur && cur.parentElement && cur.parentElement !== scope; i++) {
      const parent = cur.parentElement;
      if (parent.querySelector('input[type="checkbox"], input[type="radio"]')) {
        return parent;
      }
      if (window.getComputedStyle(parent).cursor === 'pointer') {
        return parent;
      }
      cur = parent;
    }
    return leafEl;
  }

  function normalizeSizeToken(raw) {
    const base = cleanText(raw || '')
      .toLowerCase()
      .split(/\s*\/\s*|\s*\(/)[0]
      .trim();
    const stripped = base.replace(/^(?:eu|uk|us|pl|fr|it|rozmiar|size)\s+/i, '').trim();
    return { base, stripped };
  }

  function findMatchingDropdownOptions(scope, targetText, allowSizePrefix = false) {
    if (!scope || !targetText) return [];
    const target = cleanText(targetText).toLowerCase();
    if (!target) return [];

    const targetNorm = allowSizePrefix ? normalizeSizeToken(target) : null;

    const nodes = Array.from(
      scope.querySelectorAll(
        'button, label, [role="option"], [role="menuitem"], [role="button"], li, span, div, p, h2, h3, h4, strong, a'
      )
    ).filter((el) => isElementVisible(el) && !el.closest(`[${RELIST_UI_ATTR}="1"]`));

    const exactList = [];
    const sizeBaseList = [];
    const sizeStrippedList = [];
    const startsWithList = [];

    for (const el of nodes) {
      if (el.querySelector('ul, ol')) continue;
      if (el.querySelectorAll('li, [role="option"], input[type="radio"], input[type="checkbox"]').length > 1) {
        continue;
      }
      if (
        el.tagName !== 'BUTTON' &&
        el.tagName !== 'LABEL' &&
        el.tagName !== 'LI' &&
        el.children.length > 2
      ) {
        continue;
      }

      const text = cleanText(el.textContent || '').toLowerCase();
      if (!text || text.length > 90) continue;

      if (text === target) {
        exactList.push(el);
        continue;
      }

      if (allowSizePrefix && targetNorm) {
        const optNorm = normalizeSizeToken(text);
        if (optNorm.base && targetNorm.base && optNorm.base === targetNorm.base) {
          sizeBaseList.push(el);
          continue;
        }
        if (optNorm.stripped && targetNorm.stripped && optNorm.stripped === targetNorm.stripped) {
          sizeStrippedList.push(el);
          continue;
        }
      }

      if (text.startsWith(`${target} `) || text.startsWith(`${target}/`)) {
        startsWithList.push(el);
      }
    }

    const orderedLeaves = [...exactList, ...sizeBaseList, ...sizeStrippedList, ...startsWithList];
    const resolved = [];
    const seen = new Set();
    for (const leaf of orderedLeaves) {
      const targetEl = resolveClickableOptionTarget(leaf, scope);
      if (targetEl && !seen.has(targetEl)) {
        seen.add(targetEl);
        resolved.push(targetEl);
      }
    }
    return resolved;
  }

  function findMatchingDropdownOption(scope, targetText, allowSizePrefix = false) {
    const list = findMatchingDropdownOptions(scope, targetText, allowSizePrefix);
    return list[0] || null;
  }

  async function clickOptionElement(optEl) {
    if (!optEl) return false;
    try {
      optEl.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    } catch {
      // Ignore
    }
    const checkOrRadio = optEl.querySelector('input[type="checkbox"], input[type="radio"]');
    if (checkOrRadio) {
      if (checkOrRadio.checked) {
        return true;
      }
      // Single clean click so we never double-toggle a checkbox/radio
      checkOrRadio.click();
      await sleepMs(120);
      if (!checkOrRadio.checked) {
        optEl.click();
        await sleepMs(120);
      }
      return Boolean(checkOrRadio.checked);
    }
    optEl.click();
    await sleepMs(140);
    return true;
  }

  function isSingleInputFilled(input, targetValue, allowSizePrefix = false) {
    if (!input) return false;
    const val = cleanText(input.value || '').toLowerCase();
    if (!val) return false;
    if (!targetValue) return true;
    const target = cleanText(targetValue).toLowerCase();
    if (val === target || val.includes(target)) return true;
    if (allowSizePrefix) {
      const a = normalizeSizeToken(val);
      const b = normalizeSizeToken(target);
      if ((a.base && b.base && a.base === b.base) || (a.stripped && b.stripped && a.stripped === b.stripped)) {
        return true;
      }
    }
    return false;
  }

  async function closeOpenDropdown(inputEl) {
    try {
      if (inputEl) {
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        inputEl.blur();
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const neutralTarget =
        document.querySelector('main h1, main h2, header') || document.body;
      const opts = { bubbles: true, cancelable: true, view: window };
      try {
        neutralTarget.dispatchEvent(new PointerEvent('pointerdown', opts));
      } catch {
        // Ignore
      }
      neutralTarget.dispatchEvent(new MouseEvent('mousedown', opts));
      neutralTarget.dispatchEvent(new MouseEvent('mouseup', opts));
      neutralTarget.dispatchEvent(new MouseEvent('click', opts));
    } catch {
      // Ignore
    }
    await sleepMs(200);
  }

  async function selectVintedCategoryDropdown(draft) {
    const steps =
      Array.isArray(draft.categoryPath) && draft.categoryPath.length > 0
        ? draft.categoryPath
        : draft.category
          ? [draft.category]
          : [];
    if (steps.length === 0) return false;

    const catInput = findRelistFormInput(
      [
        'input[name="category"]',
        'input#category',
        'input[name="catalog"]',
        'input#catalog',
        '[data-testid*="catalog" i] input',
        '[data-testid*="category" i] input'
      ],
      [/wybierz kategori/i, /select a category/i, /category/i, /catalog/i]
    );
    if (!catInput) return false;

    const currentVal = cleanText(catInput.value || '').toLowerCase();
    const leafTarget = cleanText(steps[steps.length - 1]).toLowerCase();
    if (currentVal && (currentVal === leafTarget || currentVal.includes(leafTarget))) {
      return true;
    }

    let scope = await openAndCaptureDropdown(catInput);
    if (!scope) {
      await closeOpenDropdown(catInput);
      return false;
    }

    // First check if Vinted already lists the exact target leaf under "Sugerowane" at the top
    const directLeaf = findMatchingDropdownOption(scope, steps[steps.length - 1], false);
    if (directLeaf) {
      await clickOptionElement(directLeaf);
      await sleepMs(320);
      if (cleanText(catInput.value || '')) {
        if (findOpenDropdownScope(catInput)) {
          await closeOpenDropdown(catInput);
        }
        return true;
      }
    }

    let clickedAny = false;
    for (const stepText of steps) {
      // Stop immediately once Vinted accepted a leaf category and closed the dropdown
      if (clickedAny && cleanText(catInput.value || '') && !findOpenDropdownScope(catInput)) {
        return true;
      }

      scope = findOpenDropdownScope(catInput) || scope;
      if (!scope || !isElementVisible(scope)) {
        if (cleanText(catInput.value || '')) {
          return true;
        }
        scope = await openAndCaptureDropdown(catInput);
        if (!scope) break;
      }

      const opt = findMatchingDropdownOption(scope, stepText, false);
      if (!opt) {
        if (stepText !== steps[steps.length - 1]) {
          const leafOpt = findMatchingDropdownOption(scope, steps[steps.length - 1], false);
          if (leafOpt) {
            await clickOptionElement(leafOpt);
            clickedAny = true;
            await sleepMs(340);
            if (cleanText(catInput.value || '')) {
              break;
            }
          }
        }
        continue;
      }
      await clickOptionElement(opt);
      clickedAny = true;
      await sleepMs(360);
    }

    if (findOpenDropdownScope(catInput)) {
      await closeOpenDropdown(catInput);
    }
    return Boolean(cleanText(catInput.value || ''));
  }

  async function selectVintedSingleDropdown(selectors, placeholderPatterns, targetValue, options = {}) {
    if (!targetValue) return false;
    const input = findRelistFormInput(selectors, placeholderPatterns);
    if (!input) return false;

    if (isSingleInputFilled(input, targetValue, Boolean(options.allowSizePrefix))) {
      return true;
    }

    let scope = await openAndCaptureDropdown(input);
    if (!scope) {
      await closeOpenDropdown(input);
      return false;
    }

    if (options.searchable) {
      const searchBox =
        scope.querySelector(
          'input[type="text"], input[type="search"], input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'
        ) || (!input.readOnly ? input : null);
      if (searchBox) {
        searchBox.focus();
        // Do NOT blur searchable dropdown input (blur closes the brand menu!)
        setReactFormValue(searchBox, targetValue, false);
        await sleepMs(750);
      }
      scope = findOpenDropdownScope(input) || scope;
    }

    let candidates = [];
    const maxOptionChecks = options.allowSizePrefix || options.searchable ? 6 : 2;
    for (let check = 0; check < maxOptionChecks; check++) {
      scope = findOpenDropdownScope(input) || scope;
      candidates = findMatchingDropdownOptions(scope, targetValue, Boolean(options.allowSizePrefix));
      if (candidates.length > 0) break;
      await sleepMs(260);
    }

    let verified = false;
    for (const opt of candidates.slice(0, 4)) {
      await clickOptionElement(opt);
      await sleepMs(220);
      if (isSingleInputFilled(input, targetValue, Boolean(options.allowSizePrefix))) {
        verified = true;
        break;
      }
      // If clicking the element didn't register, try a full mouse sequence on it
      triggerRealClick(opt);
      await sleepMs(220);
      if (isSingleInputFilled(input, targetValue, Boolean(options.allowSizePrefix))) {
        verified = true;
        break;
      }
      // Re-open dropdown if it closed without setting the value
      if (!findOpenDropdownScope(input)) {
        scope = await openAndCaptureDropdown(input);
        if (!scope) break;
      }
    }

    if (findOpenDropdownScope(input)) {
      await closeOpenDropdown(input);
    }
    return verified || isSingleInputFilled(input, targetValue, Boolean(options.allowSizePrefix));
  }

  async function selectVintedMultiDropdown(selectors, placeholderPatterns, targetValues, maxSelect = 2) {
    const list = (targetValues || []).filter(Boolean).slice(0, maxSelect);
    if (list.length === 0) return false;

    const input = findRelistFormInput(selectors, placeholderPatterns);
    if (!input) return false;

    const existingVal = cleanText(input.value || '').toLowerCase();
    if (existingVal && list.every((v) => existingVal.includes(cleanText(v).toLowerCase()))) {
      return true;
    }

    let scope = await openAndCaptureDropdown(input);
    if (!scope) {
      await closeOpenDropdown(input);
      return false;
    }

    for (const val of list) {
      scope = findOpenDropdownScope(input) || scope;
      if (!scope) break;
      const valLower = cleanText(val).toLowerCase();
      if (cleanText(input.value || '').toLowerCase().includes(valLower)) {
        continue;
      }
      const candidates = findMatchingDropdownOptions(scope, val, false);
      for (const opt of candidates.slice(0, 3)) {
        const beforeVal = cleanText(input.value || '').toLowerCase();
        await clickOptionElement(opt);
        await sleepMs(220);
        const afterVal = cleanText(input.value || '').toLowerCase();
        if (afterVal.includes(valLower) || (afterVal && afterVal !== beforeVal)) {
          break;
        }
        triggerRealClick(opt);
        await sleepMs(220);
        if (cleanText(input.value || '').toLowerCase().includes(valLower)) {
          break;
        }
      }
    }

    await closeOpenDropdown(input);
    const finalVal = cleanText(input.value || '').toLowerCase();
    return Boolean(finalVal) && list.some((v) => finalVal.includes(cleanText(v).toLowerCase()));
  }

  async function runRelistFormAutofill(draft, skipPhotosIfDone = false) {
    const statusState = {
      photosUploaded: skipPhotosIfDone ? (draft.photoUrls || []).length : 0,
      titleFilled: false,
      descFilled: false,
      priceFilled: false,
      categoryFilled: false,
      brandFilled: false,
      sizeFilled: false,
      conditionFilled: false,
      colorFilled: false
    };

    renderRelistAssistantPanel(draft, statusState);

    // Mark draft ready immediately so even if user clicks "Dodaj" quickly, post-publish delete prompt still triggers
    try {
      chrome.runtime.sendMessage({ type: 'UPDATE_RELIST_DRAFT', patch: { stage: 'filled' } }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore
    }

    const fillTextFields = () => {
      const titleInput =
        document.querySelector('input[name="title"]') ||
        document.querySelector('input#title') ||
        document.querySelector('[data-testid="title--input"]') ||
        document.querySelector('input[data-testid*="title" i]');
      if (titleInput && draft.title && !statusState.titleFilled) {
        statusState.titleFilled = setReactFormValue(titleInput, draft.title);
      }

      const descInput =
        document.querySelector('textarea[name="description"]') ||
        document.querySelector('textarea#description') ||
        document.querySelector('[data-testid="description--input"]') ||
        document.querySelector('textarea[data-testid*="description" i]');
      if (descInput && draft.description && !statusState.descFilled) {
        statusState.descFilled = setReactFormValue(descInput, draft.description);
      }

      const priceInput =
        document.querySelector('input[name="price"]') ||
        document.querySelector('input#price') ||
        document.querySelector('[data-testid="price--input"]') ||
        document.querySelector('input[data-testid*="price" i]');
      if (priceInput && draft.price && !statusState.priceFilled) {
        statusState.priceFilled = setReactFormValue(priceInput, draft.price);
      }

      renderRelistAssistantPanel(draft, statusState);
    };

    // Wait briefly for Vinted's /items/new form inputs to hydrate, then fill text fields
    for (let attempt = 0; attempt < 16; attempt++) {
      fillTextFields();
      if (
        (statusState.titleFilled || !draft.title) &&
        (statusState.descFilled || !draft.description) &&
        (statusState.priceFilled || !draft.price)
      ) {
        break;
      }
      await sleepMs(300);
    }

    // Upload photos into Vinted's photo <input type="file">
    if (!skipPhotosIfDone && Array.isArray(draft.photoUrls) && draft.photoUrls.length > 0) {
      let fileInput = null;
      for (let attempt = 0; attempt < 15; attempt++) {
        fileInput =
          document.querySelector('main input[type="file"][accept*="image" i]') ||
          document.querySelector('input[type="file"][accept*="image" i]') ||
          document.querySelector('main input[type="file"]');
        if (fileInput) break;
        await sleepMs(250);
      }

      if (fileInput) {
        const files = [];
        for (let i = 0; i < draft.photoUrls.length; i++) {
          const imgResp = await fetchRelistPhotoViaBg(draft.photoUrls[i]);
          if (imgResp && imgResp.dataUrl) {
            const ext = (imgResp.mimeType || '').includes('png')
              ? 'png'
              : (imgResp.mimeType || '').includes('webp')
                ? 'webp'
                : 'jpg';
            files.push(dataUrlToFileObj(imgResp.dataUrl, `vinted-relist-${i + 1}.${ext}`, imgResp.mimeType));
            statusState.photosUploaded = files.length;
            renderRelistAssistantPanel(draft, statusState);
          }
        }

        if (files.length > 0) {
          try {
            const dt = new DataTransfer();
            for (const f of files) {
              dt.items.add(f);
            }
            const filesDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
            if (filesDesc && typeof filesDesc.set === 'function') {
              filesDesc.set.call(fileInput, dt.files);
            } else {
              fileInput.files = dt.files;
            }
            fileInput.dispatchEvent(new Event('input', { bubbles: true }));
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          } catch {
            // Ignore DataTransfer errors
          }
        }
      }
    }

    // Wait briefly so Vinted can react to title/photos, then fill dropdown attributes sequentially
    await sleepMs(450);

    // 1. Category (must be selected first so Vinted mounts Size, Condition, Color, Material fields)
    try {
      statusState.categoryFilled = await selectVintedCategoryDropdown(draft);
      renderRelistAssistantPanel(draft, statusState);
    } catch {
      // Ignore
    }

    await sleepMs(450);

    // 2. Brand
    if (draft.brand) {
      try {
        statusState.brandFilled = await selectVintedSingleDropdown(
          ['input[name="brand"]', 'input#brand', '[data-testid*="brand" i] input'],
          [/wybierz mark/i, /select a brand/i, /brand/i],
          draft.brand,
          { searchable: true }
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    // 3. Size (wait briefly in case Size field mounts right after category selection)
    if (draft.size) {
      try {
        for (let i = 0; i < 6; i++) {
          const sizeEl = findRelistFormInput(
            ['input[name="size"]', 'input#size', '[data-testid*="size" i] input'],
            [/wybierz rozmiar/i, /select a size/i, /\bsize\b/i]
          );
          if (sizeEl) break;
          await sleepMs(250);
        }
        statusState.sizeFilled = await selectVintedSingleDropdown(
          ['input[name="size"]', 'input#size', '[data-testid*="size" i] input'],
          [/wybierz rozmiar/i, /select a size/i, /\bsize\b/i],
          draft.size,
          { allowSizePrefix: true }
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    // 4. Condition (Stan)
    if (draft.condition) {
      try {
        statusState.conditionFilled = await selectVintedSingleDropdown(
          ['input[name="status"]', 'input#status', '[data-testid*="status" i] input', '[data-testid*="condition" i] input'],
          [/wybierz stan/i, /select condition/i, /\bstatus\b/i, /condition/i],
          draft.condition,
          {}
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    // 5. Colors (Kolor — up to 2)
    if (Array.isArray(draft.colors) && draft.colors.length > 0) {
      try {
        statusState.colorFilled = await selectVintedMultiDropdown(
          ['input[name="color"]', 'input#color', '[data-testid*="color" i] input'],
          [/wybierz.*kolor/i, /select.*colou?r/i, /colou?r/i],
          draft.colors,
          2
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    // 6. Materials (Tworzywo — optional)
    if (Array.isArray(draft.materials) && draft.materials.length > 0) {
      try {
        await selectVintedMultiDropdown(
          ['input[name="material"]', 'input#material', '[data-testid*="material" i] input'],
          [/wybierz tworzywo/i, /wybierz materiał/i, /select.*material/i, /material/i],
          draft.materials,
          3
        );
      } catch {
        // Ignore
      }
    }

    // Re-ensure text fields weren't wiped during category/photo hydration + 2nd verification pass for any still-empty dropdown
    await sleepMs(500);
    fillTextFields();

    if (draft.brand && !statusState.brandFilled) {
      try {
        statusState.brandFilled = await selectVintedSingleDropdown(
          ['input[name="brand"]', 'input#brand', '[data-testid*="brand" i] input'],
          [/wybierz mark/i, /select a brand/i, /brand/i],
          draft.brand,
          { searchable: true }
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    if (draft.size && !statusState.sizeFilled) {
      try {
        statusState.sizeFilled = await selectVintedSingleDropdown(
          ['input[name="size"]', 'input#size', '[data-testid*="size" i] input'],
          [/wybierz rozmiar/i, /select a size/i, /\bsize\b/i],
          draft.size,
          { allowSizePrefix: true }
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    if (Array.isArray(draft.colors) && draft.colors.length > 0 && !statusState.colorFilled) {
      try {
        statusState.colorFilled = await selectVintedMultiDropdown(
          ['input[name="color"]', 'input#color', '[data-testid*="color" i] input'],
          [/wybierz.*kolor/i, /select.*colou?r/i, /colou?r/i],
          draft.colors,
          2
        );
        renderRelistAssistantPanel(draft, statusState);
      } catch {
        // Ignore
      }
    }

    // If category still wasn't auto-selected, watch for manual category selection and auto-fill remaining fields right away
    if (!statusState.categoryFilled) {
      const catInputWatch = findRelistFormInput(
        [
          'input[name="category"]',
          'input#category',
          'input[name="catalog"]',
          'input#catalog',
          '[data-testid*="catalog" i] input',
          '[data-testid*="category" i] input'
        ],
        [/wybierz kategori/i, /select a category/i, /category/i, /catalog/i]
      );
      if (catInputWatch && !catInputWatch.dataset.vhRelistCatWatched) {
        catInputWatch.dataset.vhRelistCatWatched = '1';
        let watchTicks = 0;
        const catPoll = setInterval(() => {
          watchTicks++;
          if (!isNewItemPage() || watchTicks > 120) {
            clearInterval(catPoll);
            return;
          }
          if (cleanText(catInputWatch.value || '')) {
            clearInterval(catPoll);
            setTimeout(() => {
              runRelistFormAutofill(draft, true);
            }, 450);
          }
        }, 500);
      }
    }

    try {
      chrome.runtime.sendMessage({ type: 'UPDATE_RELIST_DRAFT', patch: { stage: 'filled' } }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore
    }
  }

  function syncNewItemRelistAutofill() {
    if (!isNewItemPage()) {
      const existingPanel = document.getElementById(RELIST_PANEL_ID);
      if (existingPanel) existingPanel.remove();
      return;
    }

    const params = new URLSearchParams(location.search);
    if (params.get('vh_relist') !== '1') {
      return;
    }

    if (relistAutofillStartedForUrl === location.href) {
      return;
    }
    relistAutofillStartedForUrl = location.href;

    try {
      chrome.runtime.sendMessage({ type: 'GET_RELIST_DRAFT' }, (resp) => {
        void chrome.runtime.lastError;
        if (resp && resp.ok && resp.draft) {
          runRelistFormAutofill(resp.draft, false);
        }
      });
    } catch {
      // Ignore
    }
  }

  async function tryDeleteOldVintedListing(itemId) {
    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') || '' : '';
    const headers = {
      Accept: 'application/json, text/plain, */*',
      'X-Requested-With': 'XMLHttpRequest'
    };
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    try {
      const resp = await fetch(`${location.origin}/api/v2/items/${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  function renderPostPublishDeleteBanner(draft) {
    let banner = document.getElementById(RELIST_DELETE_BANNER_ID);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = RELIST_DELETE_BANNER_ID;
      banner.className = 'vinted-portal-banner vinted-relist-delete-banner';
      banner.setAttribute(RELIST_UI_ATTR, '1');
      document.documentElement.appendChild(banner);
    }
    banner.classList.toggle('is-dark', Boolean(settings.vintedDarkMode));

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--vinted">
            <span class="vinted-portal-banner__icon">${RELIST_ICON_SVG}</span>
            <span>${tr('relistPublishedBadge')}</span>
          </span>
        </div>
        <button type="button" class="vinted-portal-banner__close" data-relist-del-close="1" title="${tr('bannerCloseAria')}" aria-label="${tr('bannerCloseAria')}">×</button>
      </div>
      <div class="vinted-relist-delete__text">
        ${tr('relistDeletePrompt')}
      </div>
      ${draft.title ? `<div class="vinted-relist-delete__item">${escapeHtml(draft.title)}</div>` : ''}
      <div class="vinted-relist-delete__actions">
        <button type="button" class="vinted-relist-delete__btn vinted-relist-delete__btn--danger" data-relist-del-confirm="1">${tr('relistDeleteConfirmBtn')}</button>
        <button type="button" class="vinted-relist-delete__btn" data-relist-del-keep="1">${tr('relistDeleteKeepBtn')}</button>
      </div>
    `;

    const clearAndClose = () => {
      relistDeleteBannerDismissed = true;
      relistPendingDeleteDraft = null;
      try {
        chrome.runtime.sendMessage({ type: 'CLEAR_RELIST_DRAFT' }, () => {
          void chrome.runtime.lastError;
        });
      } catch {
        // Ignore
      }
      banner.remove();
    };

    const closeBtn = banner.querySelector('[data-relist-del-close="1"]');
    const keepBtn = banner.querySelector('[data-relist-del-keep="1"]');
    const deleteBtn = banner.querySelector('[data-relist-del-confirm="1"]');

    if (closeBtn) closeBtn.addEventListener('click', clearAndClose);
    if (keepBtn) keepBtn.addEventListener('click', clearAndClose);

    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        relistDeleteBannerDismissed = true;
        relistPendingDeleteDraft = null;
        const oldUrl = `${draft.sourceUrl}${draft.sourceUrl.includes('?') ? '&' : '?'}vh_delete_old=1`;
        const goToOld = () => {
          banner.remove();
          window.location.href = oldUrl;
        };
        try {
          chrome.runtime.sendMessage({ type: 'CLEAR_RELIST_DRAFT' }, () => {
            void chrome.runtime.lastError;
          });
          chrome.runtime.sendMessage(
            {
              type: 'WATCH_CLOSE_AFTER_DELETE',
              itemId: draft.itemId,
              sourceTabId: draft.sourceTabId,
              seenItemPage: false
            },
            () => {
              void chrome.runtime.lastError;
              goToOld();
            }
          );
        } catch {
          goToOld();
        }
      });
    }
  }

  function syncPostPublishRelistPrompt() {
    if (armedDeleteCloseItemId && !location.pathname.includes(`/items/${armedDeleteCloseItemId}`)) {
      armedDeleteCloseItemId = '';
      try {
        chrome.runtime.sendMessage({ type: 'CLOSE_TAB_AFTER_DELETE' }, () => {
          void chrome.runtime.lastError;
        });
      } catch {
        // Ignore
      }
      return;
    }

    if (isNewItemPage()) {
      const existingDel = document.getElementById(RELIST_DELETE_BANNER_ID);
      if (existingDel) existingDel.remove();
      return;
    }

    const params = new URLSearchParams(location.search);
    if (params.get('vh_delete_old') === '1' && isItemDetailPage()) {
      if (relistDeleteHighlightAppliedForUrl !== location.href) {
        relistDeleteHighlightAppliedForUrl = location.href;
        const itemId = getCurrentVintedItemId();
        if (itemId) {
          try {
            chrome.runtime.sendMessage({ type: 'ARM_CLOSE_AFTER_DELETE', itemId }, (resp) => {
              void chrome.runtime.lastError;
              if (resp && resp.ok && resp.armed) {
                armedDeleteCloseItemId = itemId;
              }
            });
          } catch {
            // Ignore
          }
        }
        const buttons = Array.from(document.querySelectorAll('button, a'));
        const deleteBtn =
          document.querySelector('[data-testid*="delete-item" i]') ||
          buttons.find((b) => /^(?:usuń|delete)$/i.test(cleanText(b.textContent || '')));
        if (deleteBtn) {
          deleteBtn.classList.add('vinted-relist-delete-highlight');
          deleteBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }

    if (relistDeleteBannerDismissed) {
      return;
    }

    if (!isItemDetailPage() && !/^\/member\//i.test(location.pathname)) {
      return;
    }

    // If banner is already mounted and visible, keep it intact
    if (document.getElementById(RELIST_DELETE_BANNER_ID)) {
      return;
    }

    const currentItemId = getCurrentVintedItemId();

    // If Vinted hydrated/re-rendered and removed our banner, immediately restore it from cached draft
    if (relistPendingDeleteDraft) {
      if (!currentItemId || String(currentItemId) !== String(relistPendingDeleteDraft.itemId)) {
        renderPostPublishDeleteBanner(relistPendingDeleteDraft);
      }
      return;
    }

    // Avoid spamming background storage; re-check at most every 700ms while waiting
    const now = Date.now();
    if (relistDraftQueryInFlight || now - relistLastDraftCheckTs < 700) {
      return;
    }
    relistDraftQueryInFlight = true;
    relistLastDraftCheckTs = now;

    try {
      chrome.runtime.sendMessage({ type: 'GET_RELIST_DRAFT' }, (resp) => {
        relistDraftQueryInFlight = false;
        void chrome.runtime.lastError;
        const draft = resp && resp.ok ? resp.draft : null;
        if (!draft || draft.stage !== 'filled') {
          return;
        }
        // Only show if we're in the relist tab OR on the user's own closet page right after publishing
        const isSameTab =
          typeof draft.relistTabId === 'number' && resp.senderTabId === draft.relistTabId;
        const isFreshCloset =
          /^\/member\//i.test(location.pathname) && Date.now() - (draft.createdAt || 0) < 10 * 60 * 1000;
        if (!isSameTab && !isFreshCloset) {
          return;
        }
        // Do not prompt if we're looking at the old item itself
        if (currentItemId && String(currentItemId) === String(draft.itemId)) {
          return;
        }
        relistPendingDeleteDraft = draft;
        renderPostPublishDeleteBanner(draft);
      });
    } catch {
      relistDraftQueryInFlight = false;
    }
  }

  function syncRelistFeature() {
    if (!settings.enabled || !settings.showRelistButton) {
      removeRelistUi();
      return;
    }
    syncOwnItemRelistButton();
    syncOwnProfileRelistButtons();
    syncNewItemRelistAutofill();
    syncPostPublishRelistPrompt();
  }

  // =========================================================
  // Inbox: "Odczytaj wszystkie" (Mark all unread messages read)
  // =========================================================
  const INBOX_READ_ALL_BTN_ID = 'vinted-inbox-read-all-btn';
  const DOUBLE_CHECK_SVG =
    '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M2.5 10.6 5.6 13.7 12.1 6.8M7.6 13.7 10.2 13.7 17.5 6.8"/></svg>';

  let inboxReadAllRunning = false;
  let inboxReadAllAbort = false;

  function isInboxPage() {
    return /^\/inbox(?:\/|$)/i.test(location.pathname);
  }

  function getHeaderInboxUnreadBadgeCount() {
    const inboxLink = document.querySelector('header a[href*="/inbox"], nav a[href*="/inbox"]');
    if (!inboxLink) return null;

    const parseDigits = (el) => {
      if (!el) return null;
      const raw = cleanText(el.textContent || '');
      const m = raw.match(/(\d+)\+?/);
      return m ? parseInt(m[1], 10) : null;
    };

    const direct = parseDigits(inboxLink);
    if (direct !== null) return direct;

    // Some Vinted layouts render the red badge as a sibling next to the <a> inside a tight wrapper
    const parent = inboxLink.parentElement;
    if (parent && parent.querySelectorAll('a, button').length <= 1) {
      const fromParent = parseDigits(parent);
      if (fromParent !== null) return fromParent;
    }

    return 0;
  }

  function findInboxHeadingAnchor() {
    const main = document.querySelector('main') || document.body;
    if (!main) return null;

    const titleRe =
      /^(?:wiadomości|messages|inbox|nachrichten|messagerie|messaggi|mensajes|berichten|zprávy|správy|žinutės)$/i;

    const candidates = main.querySelectorAll('h1, h2, h3, [role="heading"], span, div');
    let headingEl = null;

    for (const el of candidates) {
      if (el.closest('header, nav') || el.closest(`[${INBOX_UI_ATTR}="1"]`)) continue;
      if (el.children.length > 1) continue;
      const txt = cleanText(el.textContent || '');
      if (titleRe.test(txt) && isElementVisible(el)) {
        headingEl = el;
        break;
      }
    }

    if (!headingEl) return null;

    // 1. Check headingEl itself and up to 3 ancestors for a dedicated header box (no conversation links)
    let bestBar = null;
    let cur = headingEl;
    for (let i = 0; i < 4 && cur && cur !== main && cur !== document.body; i++) {
      if (cur.querySelector('a[href*="/inbox/"], ul, li')) {
        break;
      }
      const rect = cur.getBoundingClientRect();
      if (rect.height > 96) {
        break;
      }
      if (rect.width >= 160 && rect.height >= 24 && rect.height <= 96) {
        bestBar = cur;
      }
      cur = cur.parentElement;
    }

    if (bestBar) {
      return { host: bestBar, mode: 'center', headingEl };
    }

    // 2. Fallback: headingEl sits directly inside the sidebar column — anchor at heading's top offset
    if (headingEl.parentElement && headingEl.parentElement !== document.body) {
      return { host: headingEl.parentElement, mode: 'offset', headingEl };
    }

    return null;
  }

  function findInboxSidebarAndScrollBox() {
    const anchor = findInboxHeadingAnchor();
    const main = document.querySelector('main') || document.body;
    if (!main) return { sidebar: null, scrollBox: null };

    // Walk up from the "Wiadomości" header to find the left sidebar column
    let sidebar = null;
    if (anchor && anchor.host) {
      let cur = anchor.host;
      for (let i = 0; i < 6 && cur && cur !== document.body; i++) {
        const r = cur.getBoundingClientRect();
        if (r.height >= 240 && r.width >= 200 && r.width <= Math.max(540, window.innerWidth * 0.55)) {
          sidebar = cur;
        }
        if (r.width > window.innerWidth * 0.6) {
          break;
        }
        cur = cur.parentElement;
      }
    }

    const searchRoot = sidebar || main;

    // Pick the leftmost scrollable container inside the inbox sidebar (never the right chat pane)
    let scrollBox = null;
    const scrollCandidates = [];
    const nodesToCheck = [searchRoot, ...searchRoot.querySelectorAll('div, ul, section, aside')];
    nodesToCheck.forEach((el) => {
      if (!el || !isElementVisible(el) || el.closest(`[${INBOX_UI_ATTR}="1"]`)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 180 || r.width > Math.max(540, window.innerWidth * 0.55) || r.height < 160) {
        return;
      }
      if (r.left > window.innerWidth * 0.45) {
        return;
      }
      const st = window.getComputedStyle(el);
      const isScrollable =
        (st.overflowY === 'auto' || st.overflowY === 'scroll' || st.overflowY === 'overlay') &&
        el.scrollHeight > el.clientHeight + 5;
      const imgCount = el.querySelectorAll('img').length;
      if (isScrollable && imgCount >= 1) {
        scrollCandidates.push({ el, left: r.left, score: r.height + imgCount * 10 });
      }
    });

    if (scrollCandidates.length > 0) {
      scrollCandidates.sort((a, b) => a.left - b.left || b.score - a.score);
      scrollBox = scrollCandidates[0].el;
    } else if (sidebar) {
      scrollBox = sidebar.querySelector('ul') || sidebar;
    }

    return { sidebar: sidebar || scrollBox, scrollBox };
  }

  function pickSafeInboxClickTarget(row) {
    if (row.matches('a[href*="/inbox/"]')) return row;
    const inboxLink = row.querySelector('a[href*="/inbox/"]');
    if (inboxLink) return inboxLink;

    const interactive = row.querySelector('[role="button"], [tabindex="0"], button');
    if (interactive && !interactive.closest('a[href*="/member"], a[href*="/items"]')) {
      return interactive;
    }
    return row;
  }

  function collectInboxConversationRows(root) {
    if (!root) return [];

    const sortTopToBottom = (list) =>
      list.sort((a, b) => a.row.getBoundingClientRect().top - b.row.getBoundingClientRect().top);

    // 1. Direct inbox links (if Vinted renders <a> tags)
    const linkRows = Array.from(root.querySelectorAll('a[href*="/inbox/"]')).filter(isElementVisible);
    if (linkRows.length >= 1) {
      return sortTopToBottom(
        linkRows.map((a) => ({
          row: a.closest('li, [role="listitem"]') || a,
          clickTarget: a
        }))
      );
    }

    // 2. List items or clickable cell rows inside the left conversation list (React Vinted)
    const selectors = [
      'li',
      '[role="listitem"]',
      '[data-testid*="inbox" i]',
      '[data-testid*="conversation" i]',
      '[class*="inbox-list" i] > div',
      '[class*="Cell__cell" i]'
    ];

    for (const sel of selectors) {
      const matched = Array.from(root.querySelectorAll(sel)).filter((el) => {
        if (!isElementVisible(el) || el.closest(`[${INBOX_UI_ATTR}="1"]`)) return false;
        const r = el.getBoundingClientRect();
        if (r.height < 44 || r.height > 165 || r.width < 150) return false;
        if (!el.querySelector('img')) return false;
        return cleanText(el.textContent || '').length >= 3;
      });
      const unique = matched.filter((el) => !matched.some((other) => other !== el && other.contains(el)));
      if (unique.length >= 1) {
        return sortTopToBottom(
          unique.map((row) => ({
            row,
            clickTarget: pickSafeInboxClickTarget(row)
          }))
        );
      }
    }

    // 3. Generic fallback: find repeated image+text rows inside the left sidebar
    const imgs = Array.from(root.querySelectorAll('img')).filter((img) => {
      if (!isElementVisible(img)) return false;
      const r = img.getBoundingClientRect();
      return r.width >= 24 && r.width <= 84 && r.height >= 24 && r.height <= 96;
    });
    const rows = [];
    const seen = new Set();
    for (const img of imgs) {
      let cur = img.parentElement;
      for (let i = 0; i < 6 && cur && cur !== root; i++) {
        const r = cur.getBoundingClientRect();
        if (r.height >= 48 && r.height <= 160 && r.width >= 150) {
          const parent = cur.parentElement;
          if (parent && parent.children.length >= 2) {
            if (!seen.has(cur)) {
              seen.add(cur);
              rows.push({
                row: cur,
                clickTarget: pickSafeInboxClickTarget(cur)
              });
            }
            break;
          }
        }
        cur = cur.parentElement;
      }
    }
    return sortTopToBottom(rows);
  }

  function isColorTealUnreadTint(bg) {
    if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') return false;

    const rgbMatch = bg.match(
      /rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,\/]\s*([\d.]+%?))?\s*\)/i
    );
    if (rgbMatch) {
      const r = Number(rgbMatch[1]);
      const g = Number(rgbMatch[2]);
      const b = Number(rgbMatch[3]);
      let a = 1;
      if (rgbMatch[4] !== undefined) {
        a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : Number(rgbMatch[4]);
      }
      return a > 0.015 && g - r >= 2 && b - r >= 2;
    }

    const srgbMatch = bg.match(
      /color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i
    );
    if (srgbMatch) {
      const r = Number(srgbMatch[1]) * 255;
      const g = Number(srgbMatch[2]) * 255;
      const b = Number(srgbMatch[3]) * 255;
      let a = 1;
      if (srgbMatch[4] !== undefined) {
        a = srgbMatch[4].endsWith('%') ? parseFloat(srgbMatch[4]) / 100 : Number(srgbMatch[4]);
      }
      return a > 0.015 && g - r >= 2 && b - r >= 2;
    }

    return false;
  }

  function hasTealUnreadTint(el) {
    if (!el) return false;
    if (isColorTealUnreadTint(window.getComputedStyle(el).backgroundColor || '')) return true;
    if (isColorTealUnreadTint(window.getComputedStyle(el, '::before').backgroundColor || '')) return true;
    if (isColorTealUnreadTint(window.getComputedStyle(el, '::after').backgroundColor || '')) return true;
    return false;
  }

  function isInboxRowLikelyUnread(rowEl) {
    if (!rowEl) return false;
    const cls = (rowEl.className && typeof rowEl.className === 'string' ? rowEl.className : '').toLowerCase();
    if (cls.includes('unread') || cls.includes('highlighted')) return true;

    const aria = (rowEl.getAttribute('aria-label') || '').toLowerCase();
    if (/nieprzeczytan|nieodczytan|unread/.test(aria)) return true;

    if (
      rowEl.querySelector(
        '[class*="unread" i], [class*="highlighted" i], [data-testid*="unread" i], [class*="notification-dot" i]'
      )
    ) {
      return true;
    }

    if (hasTealUnreadTint(rowEl)) return true;

    const rowRect = rowEl.getBoundingClientRect();
    const parent = rowEl.parentElement;
    if (parent && parent.tagName !== 'UL' && parent.tagName !== 'MAIN') {
      const pr = parent.getBoundingClientRect();
      if (Math.abs(pr.height - rowRect.height) <= 16 && hasTealUnreadTint(parent)) {
        return true;
      }
    }

    const innerBoxes = rowEl.querySelectorAll('div, a, button, span, article, section');
    for (const box of innerBoxes) {
      const br = box.getBoundingClientRect();
      if (br.width < rowRect.width * 0.55 || br.height < rowRect.height * 0.55) continue;
      if (hasTealUnreadTint(box)) return true;
    }

    return false;
  }

  function getInboxRowKey(rowEl) {
    const a = rowEl.matches('a[href*="/inbox/"]') ? rowEl : rowEl.querySelector('a[href*="/inbox/"]');
    if (a) {
      const m = (a.getAttribute('href') || '').match(/\/inbox\/(\d+)/);
      if (m) return `id:${m[1]}`;
    }
    const img = rowEl.querySelector('img');
    const imgSrc = img ? (img.getAttribute('src') || '').split('?')[0].slice(-48) : '';
    const text = cleanText(rowEl.textContent || '').slice(0, 64).toLowerCase();
    return `${imgSrc}|${text}`;
  }

  function formatElapsedTimer(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function formatReadProgressLabel(clickedCount, elapsedMs, phase = 'read') {
    const timer = formatElapsedTimer(elapsedMs);
    if (phase === 'scroll' && clickedCount === 0) {
      return `Przewijam ${timer} • Stop`;
    }
    if (clickedCount === 0) {
      return `Odczytuję ${timer} • Stop`;
    }
    const badge = getHeaderInboxUnreadBadgeCount();
    if (typeof badge === 'number' && badge > 0 && badge < 99) {
      return `Odczytuję (${clickedCount} • zost. ${badge}) ${timer} • Stop`;
    }
    return `Odczytuję (${clickedCount}) ${timer} • Stop`;
  }

  function findInboxRightPane(sidebar) {
    const main = document.querySelector('main') || document.body;
    if (!main) return null;
    const sidebarRight = sidebar ? sidebar.getBoundingClientRect().right : window.innerWidth * 0.35;

    if (sidebar && sidebar.parentElement) {
      const sibling = Array.from(sidebar.parentElement.children).find((el) => {
        if (el === sidebar || !isElementVisible(el)) return false;
        const r = el.getBoundingClientRect();
        return r.left >= sidebarRight - 24 && r.width >= 240 && r.height >= 200;
      });
      if (sibling) return sibling;
    }

    const msgInput = main.querySelector(
      'textarea, input[placeholder*="wiadomo" i], input[placeholder*="message" i], [contenteditable="true"]'
    );
    if (msgInput) {
      let cur = msgInput.parentElement;
      for (let i = 0; i < 8 && cur && cur !== main && cur !== document.body; i++) {
        const r = cur.getBoundingClientRect();
        if (r.left >= sidebarRight - 24 && r.height >= 260 && r.width >= 260) {
          return cur;
        }
        cur = cur.parentElement;
      }
    }

    return null;
  }

  function getInboxRightPaneSignature(rightPane) {
    if (!rightPane || !rightPane.isConnected) return '';
    const txt = cleanText(rightPane.textContent || '');
    return `${txt.slice(0, 260)}|${txt.length}`;
  }

  function hasInboxRightPaneLoader(rightPane) {
    const scope = rightPane && rightPane.isConnected ? rightPane : document.querySelector('main');
    if (!scope) return false;
    const sidebarCutoff = rightPane ? 0 : window.innerWidth * 0.38;
    const loaders = scope.querySelectorAll(
      '[role="progressbar"], [aria-busy="true"], [class*="loader" i], [class*="spinner" i], [class*="loading" i], [class*="skeleton" i], [data-testid*="loader" i], [data-testid*="spinner" i]'
    );
    for (const el of loaders) {
      if (!isElementVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.left >= sidebarCutoff) {
        return true;
      }
    }
    return false;
  }

  function getInboxRowUsername(rowEl) {
    if (!rowEl) return '';
    const candidates = rowEl.querySelectorAll('h1, h2, h3, h4, strong, b, span, p, div');
    for (const el of candidates) {
      if (el.children.length > 0) continue;
      const txt = cleanText(el.textContent || '');
      if (txt.length < 2 || txt.length > 40) continue;
      if (/\b(?:sekund|minut|godzin|dzień|dni|tydz|mies|rok|ago|min|hr|day|week)\b/i.test(txt)) {
        continue;
      }
      return txt.toLowerCase();
    }
    return '';
  }

  async function waitForInboxConversationLoaded({
    row,
    rightPane,
    prevPath,
    prevRightSig,
    expectedName,
    wasUnread,
    prevBadge
  }) {
    const alreadyOpen =
      Boolean(expectedName && prevRightSig && prevRightSig.toLowerCase().includes(expectedName)) &&
      !wasUnread;

    if (alreadyOpen) {
      await sleepMs(320);
      return;
    }

    // Give React a brief moment to kick off navigation & render any loading spinner
    await sleepMs(260);

    const startTs = Date.now();
    const maxWaitMs = wasUnread ? 5000 : 3200;
    let contentReadyAt = 0;

    while (Date.now() - startTs < maxWaitMs && !inboxReadAllAbort && isInboxPage()) {
      const hasLoader = hasInboxRightPaneLoader(rightPane);
      const curSig = getInboxRightPaneSignature(rightPane);
      const pathChanged = location.pathname !== prevPath;
      const sigChanged = Boolean(curSig && curSig !== prevRightSig);
      const nameInPane = Boolean(expectedName && curSig && curSig.toLowerCase().includes(expectedName));
      const nowBadge = getHeaderInboxUnreadBadgeCount();
      const badgeDropped =
        typeof prevBadge === 'number' && typeof nowBadge === 'number' && nowBadge < prevBadge;
      const unreadCleared = wasUnread && row.isConnected && !isInboxRowLikelyUnread(row);

      const contentLoaded = !hasLoader && (sigChanged || nameInPane || (pathChanged && curSig.length > 20));

      if (contentLoaded) {
        if (!contentReadyAt) {
          contentReadyAt = Date.now();
        }

        if (wasUnread) {
          // Stop waiting once the unread highlight or badge actually clears (plus short settle),
          // or after 900ms of fully loaded conversation content (handles 99+ badge where number stays 99)
          if (unreadCleared || badgeDropped) {
            await sleepMs(220);
            return;
          }
          if (Date.now() - contentReadyAt >= 900) {
            return;
          }
        } else if (Date.now() - contentReadyAt >= 240) {
          return;
        }
      } else {
        contentReadyAt = 0;
      }

      await sleepMs(120);
    }

    // Final brief settle if we hit the timeout cap
    if (!inboxReadAllAbort) {
      await sleepMs(200);
    }
  }

  async function runSequentialInboxMarkAllRead(onProgress) {
    const { sidebar, scrollBox } = findInboxSidebarAndScrollBox();
    const root = scrollBox || sidebar || document.querySelector('main') || document.body;
    if (!root) return { count: 0, allCleared: false };

    const initialBadge = getHeaderInboxUnreadBadgeCount();
    const canTrustZeroBadge = typeof initialBadge === 'number' && initialBadge > 0;

    // Start cleanly from the top of the conversation list so we read everything in order
    if (scrollBox && scrollBox.scrollTop > 0) {
      scrollBox.scrollTop = 0;
      scrollBox.dispatchEvent(new Event('scroll', { bubbles: false }));
      await sleepMs(350);
    }

    const visitedKeys = new Set();
    const visitedRows = new WeakSet();
    let clickedCount = 0;
    let stagnantScrolls = 0;

    for (let step = 0; step < 2000 && !inboxReadAllAbort && isInboxPage(); step++) {
      if (canTrustZeroBadge && getHeaderInboxUnreadBadgeCount() === 0) {
        return { count: clickedCount, allCleared: true };
      }

      // Always re-query fresh DOM rows, skip already-read ones, and jump to the nearest unread row
      const allEntries = collectInboxConversationRows(root);
      let nextUnreadEntry = null;

      for (const entry of allEntries) {
        const { row } = entry;
        if (visitedRows.has(row)) continue;
        const key = getInboxRowKey(row);
        if (key && visitedKeys.has(key)) {
          visitedRows.add(row);
          continue;
        }

        if (!isInboxRowLikelyUnread(row)) {
          // Already read — mark skipped and keep scanning down for the nearest unread thread
          visitedRows.add(row);
          if (key) visitedKeys.add(key);
          continue;
        }

        nextUnreadEntry = entry;
        break;
      }

      if (!nextUnreadEntry) {
        if (!scrollBox) break;
        const prevTop = scrollBox.scrollTop;
        const prevHeight = scrollBox.scrollHeight;
        scrollBox.scrollTop = prevTop + Math.max(scrollBox.clientHeight * 0.82, 300);
        scrollBox.dispatchEvent(new Event('scroll', { bubbles: false }));
        onProgress(clickedCount, 'scroll');
        await sleepMs(700);

        const afterEntries = collectInboxConversationRows(root);
        const hasNewRows = afterEntries.some(({ row }) => {
          if (visitedRows.has(row)) return false;
          const key = getInboxRowKey(row);
          return !key || !visitedKeys.has(key);
        });
        const moved =
          hasNewRows ||
          Math.abs(scrollBox.scrollTop - prevTop) > 4 ||
          scrollBox.scrollHeight > prevHeight + 10;

        if (!moved) {
          stagnantScrolls++;
          if (stagnantScrolls >= 4) break;
        } else {
          stagnantScrolls = 0;
        }
        continue;
      }

      stagnantScrolls = 0;
      const { row, clickTarget } = nextUnreadEntry;
      const key = getInboxRowKey(row);
      const rightPane = findInboxRightPane(sidebar);
      const prevPath = location.pathname;
      const prevRightSig = getInboxRightPaneSignature(rightPane);
      const expectedName = getInboxRowUsername(row);
      const prevBadge = getHeaderInboxUnreadBadgeCount();

      visitedRows.add(row);
      if (key) visitedKeys.add(key);

      if (scrollBox) {
        const boxRect = scrollBox.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        if (rowRect.top < boxRect.top + 4 || rowRect.bottom > boxRect.bottom - 4) {
          try {
            row.scrollIntoView({ behavior: 'instant', block: 'nearest' });
          } catch {
            // Ignore
          }
        }
      }

      clickTarget.click();
      clickedCount++;
      onProgress(clickedCount, 'read');

      // Wait until the clicked unread conversation finishes loading in the right pane & marks read
      await waitForInboxConversationLoaded({
        row,
        rightPane,
        prevPath,
        prevRightSig,
        expectedName,
        wasUnread: true,
        prevBadge
      });

      onProgress(clickedCount, 'read');

      if (canTrustZeroBadge && getHeaderInboxUnreadBadgeCount() === 0) {
        return { count: clickedCount, allCleared: true };
      }
    }

    const finalCleared = canTrustZeroBadge && getHeaderInboxUnreadBadgeCount() === 0;
    return { count: clickedCount, allCleared: finalCleared };
  }

  const inboxReadAllState = {
    running: false,
    stopping: false,
    done: false,
    aborted: false,
    allCleared: false,
    phase: 'idle',
    clicked: 0,
    remaining: null,
    elapsed: '0:00'
  };
  let inboxReadAllResetTimer = null;

  function getInboxReadAllState() {
    return Object.assign({}, inboxReadAllState);
  }

  function resetInboxReadAllState() {
    inboxReadAllState.running = false;
    inboxReadAllState.stopping = false;
    inboxReadAllState.done = false;
    inboxReadAllState.aborted = false;
    inboxReadAllState.allCleared = false;
    inboxReadAllState.phase = 'idle';
    inboxReadAllState.clicked = 0;
    inboxReadAllState.remaining = null;
    inboxReadAllState.elapsed = '0:00';
  }

  function triggerInboxReadAll() {
    if (inboxReadAllRunning) {
      inboxReadAllAbort = true;
      inboxReadAllState.stopping = true;
      return { ok: true, state: getInboxReadAllState() };
    }

    if (!isInboxPage()) {
      return { ok: false, reason: 'not_inbox', state: getInboxReadAllState() };
    }

    if (inboxReadAllResetTimer) {
      window.clearTimeout(inboxReadAllResetTimer);
      inboxReadAllResetTimer = null;
    }

    inboxReadAllRunning = true;
    inboxReadAllAbort = false;
    inboxReadAllState.running = true;
    inboxReadAllState.stopping = false;
    inboxReadAllState.done = false;
    inboxReadAllState.aborted = false;
    inboxReadAllState.allCleared = false;
    inboxReadAllState.phase = 'read';
    inboxReadAllState.clicked = 0;

    const startedAt = Date.now();
    let currentClicked = 0;
    let currentPhase = 'read';

    const refreshRunningStats = () => {
      if (!inboxReadAllRunning) return;
      const badge = getHeaderInboxUnreadBadgeCount();
      inboxReadAllState.clicked = currentClicked;
      inboxReadAllState.phase = currentPhase;
      inboxReadAllState.remaining = typeof badge === 'number' && badge >= 0 && badge < 99 ? badge : null;
      inboxReadAllState.elapsed = formatElapsedTimer(Date.now() - startedAt);
    };

    const onProgress = (clicked, phase = 'read') => {
      currentClicked = clicked;
      currentPhase = phase;
      refreshRunningStats();
    };

    refreshRunningStats();
    const timerId = window.setInterval(refreshRunningStats, 500);

    (async () => {
      try {
        const { count: totalRead, allCleared } = await runSequentialInboxMarkAllRead(onProgress);
        window.clearInterval(timerId);
        const badge = getHeaderInboxUnreadBadgeCount();

        inboxReadAllState.running = false;
        inboxReadAllState.stopping = false;
        inboxReadAllState.done = true;
        inboxReadAllState.aborted = inboxReadAllAbort;
        inboxReadAllState.allCleared = allCleared;
        inboxReadAllState.phase = 'idle';
        inboxReadAllState.clicked = totalRead;
        inboxReadAllState.remaining = allCleared
          ? 0
          : typeof badge === 'number' && badge >= 0 && badge < 99
            ? badge
            : null;
        inboxReadAllState.elapsed = formatElapsedTimer(Date.now() - startedAt);

        inboxReadAllResetTimer = window.setTimeout(() => {
          if (!inboxReadAllRunning) {
            resetInboxReadAllState();
          }
          inboxReadAllResetTimer = null;
        }, 6500);
      } catch {
        window.clearInterval(timerId);
        resetInboxReadAllState();
      } finally {
        window.clearInterval(timerId);
        inboxReadAllRunning = false;
        inboxReadAllAbort = false;
        inboxReadAllState.running = false;
        inboxReadAllState.stopping = false;
      }
    })();

    return { ok: true, state: getInboxReadAllState() };
  }

  function syncInboxReadAllButton() {
    // Button is intentionally housed inside the extension popup to prevent accidental clicks on Vinted
    removeInboxUi();
  }

  function scanPage() {
    scanScheduled = false;

    if (!settings.enabled) {
      removeAllButtons();
      return;
    }

    cleanupButtonsBySettings();
    syncPriceBar();
    syncVintedCatalogCompBanner();
    syncRelistFeature();
    syncInboxReadAllButton();

    const images = document.querySelectorAll('img');
    for (const img of images) {
      if (img.complete) {
        attachButtonToImage(img);
      } else if (!img.dataset.vintedLensLoadHooked) {
        img.dataset.vintedLensLoadHooked = '1';
        img.addEventListener(
          'load',
          () => {
            if (settings.enabled) {
              attachButtonToImage(img);
            }
          },
          { once: true }
        );
      }
    }
  }

  function scheduleScan() {
    if (scanScheduled) {
      return;
    }
    scanScheduled = true;
    requestAnimationFrame(() => {
      setTimeout(scanPage, 60);
    });
  }

  function notifyReturnedToVinted() {
    if (!settings.enabled || !settings.autoCloseOnReturn) {
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'VINTED_RETURNED' }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore if extension context was reloaded
    }
  }

  function startObservers() {
    const observer = new MutationObserver((mutations) => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        scheduleScan();
        return;
      }

      for (const mutation of mutations) {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (
              node.nodeType === Node.ELEMENT_NODE &&
              !node.hasAttribute(BTN_ATTR) &&
              !node.hasAttribute(PRICE_BAR_ATTR) &&
              !node.hasAttribute(RELIST_UI_ATTR) &&
              !node.hasAttribute(INBOX_UI_ATTR)
            ) {
              scheduleScan();
              return;
            }
          }
        } else if (
          mutation.type === 'attributes' &&
          mutation.target &&
          mutation.target.tagName === 'IMG'
        ) {
          scheduleScan();
          return;
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'srcset']
    });

    window.addEventListener('resize', scheduleScan, { passive: true });
    window.addEventListener('popstate', scheduleScan, { passive: true });
    document.addEventListener('click', scheduleScan, { capture: true, passive: true });

    // Notify background when user returns to Vinted so opened Lens popup/tab can auto-close
    window.addEventListener('focus', notifyReturnedToVinted, { passive: true });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') {
          notifyReturnedToVinted();
        }
      },
      { passive: true }
    );
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target instanceof Element && !e.target.closest('.vinted-price-bar__input-wrap')) {
          document.querySelectorAll('.vinted-price-bar__dropdown-menu').forEach((menu) => {
            menu.classList.add('is-hidden');
          });
          document.querySelectorAll('.vinted-price-bar__select').forEach((btn) => {
            btn.setAttribute('aria-expanded', 'false');
          });
        }
        if (
          e.target instanceof Element &&
          (e.target.closest(`[${BTN_ATTR}="1"]`) ||
            e.target.closest(`[${PRICE_BAR_ATTR}="1"]`) ||
            e.target.closest(`[${RELIST_UI_ATTR}="1"]`) ||
            e.target.closest(`[${INBOX_UI_ATTR}="1"]`))
        ) {
          return;
        }
        notifyReturnedToVinted();
      },
      { capture: true, passive: true }
    );
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') {
      return;
    }

    if (message.type === 'INBOX_READ_ALL_STATUS') {
      sendResponse({
        ok: true,
        isInbox: isInboxPage(),
        enabled: settings.enabled,
        state: getInboxReadAllState()
      });
      return;
    }

    if (message.type === 'INBOX_READ_ALL_TRIGGER') {
      sendResponse(triggerInboxReadAll());
      return;
    }

    if (message.type === 'PRICE_STATS_UPDATED') {
      if (message.portalId && message.query && message.stats) {
        localPriceStats.set(getStatsCacheKey(message.portalId, message.query), message.stats);
        const bar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
        const selected = getBarSelectedQuery(bar);
        if (bar && selected && normalizeQueryKey(selected) === normalizeQueryKey(message.query)) {
          applyPriceBadgesToBar(bar, selected);
        }
      }
      return;
    }

    if (message.type === 'LENS_NAME_DETECTED' && message.bestName) {
      const bar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
      if (bar && (!message.itemPath || bar.dataset.itemPath === message.itemPath)) {
        applyLensIdentificationToBar(bar, message);
      }
      return;
    }

    if (message.type === 'LENS_IDENTIFY_FAILED') {
      const bar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
      if (bar && (!message.itemPath || bar.dataset.itemPath === message.itemPath)) {
        showLensRetryButton(bar);
      }
    }
  });

  function refreshUiLanguageInDom() {
    document.querySelectorAll(`[${BTN_ATTR}="1"]`).forEach((btn) => {
      btn.setAttribute('aria-label', tr('lensBtnAria'));
      btn.title = tr('lensBtnTitle');
    });

    document.querySelectorAll('.vinted-relist-btn').forEach((btn) => {
      btn.title = tr('relistBtnTitle');
      const labelEl = btn.querySelector('.vinted-relist-btn__label');
      if (labelEl && btn.dataset.busy !== '1') {
        labelEl.textContent = tr('relistLabel');
      }
    });

    const bar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
    if (bar) {
      const titleText = bar.querySelector('.vinted-price-bar__title-text');
      if (titleText) titleText.textContent = tr('priceBarTitle');
      const retryBtn = bar.querySelector('.vinted-price-bar__retry');
      if (retryBtn) {
        retryBtn.title = tr('retryTitle');
        retryBtn.textContent = tr('retryLabel');
      }
      const query = getBarSelectedQuery(bar);
      applyPriceBadgesToBar(bar, query);
    }

    if (relistPendingDeleteDraft && document.getElementById(RELIST_DELETE_BANNER_ID)) {
      renderPostPublishDeleteBanner(relistPendingDeleteDraft);
    }

    if (isVintedCompCatalogPage()) {
      lastCatalogReportKey = '';
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') {
      return;
    }
    const updated = Object.assign({}, settings);
    for (const [key, change] of Object.entries(changes)) {
      updated[key] = change.newValue;
    }
    settings = normalizeSettings(updated);
    applyRootClasses();

    if (!settings.enabled) {
      removeAllButtons();
    } else {
      cleanupButtonsBySettings();
      if (changes.uiLanguage) {
        refreshUiLanguageInDom();
      }
      scheduleScan();
    }
  });

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    settings = normalizeSettings(stored);
    applyRootClasses();
    startObservers();
    scheduleScan();
  });
})();
