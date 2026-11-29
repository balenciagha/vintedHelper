(function initVintedLensContent() {
  if (window.__vintedLensHelperInitialized) {
    return;
  }
  window.__vintedLensHelperInitialized = true;

  const {
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    FALLBACK_PLN_RATES,
    normalizeSettings,
    normalizeQueryKey,
    simplifyQueryForPortal,
    isValidHttpUrl,
    parsePriceText,
    formatPln
  } = window.VintedLensShared;

  const BTN_ATTR = 'data-vinted-lens-btn';
  const HOST_ATTR = 'data-vinted-lens-host';
  const IMG_BOUND_ATTR = 'data-vinted-lens-bound';
  const OWN_IMG_ATTR = 'data-vinted-lens-own';
  const PRICE_BAR_ATTR = 'data-vinted-lens-price-bar';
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
          itemPath: isItemDetailPage() ? location.pathname : ''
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
    btn.setAttribute('aria-label', 'Szukaj w Google Lens');
    btn.title = 'Szukaj w Google Lens (Ctrl+klik: karta w tle, Shift+klik: nowa karta)';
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
    let brand = '';
    const brandSelectors = [
      '[data-testid="item-attributes-brand"] [itemprop="name"]',
      '[data-testid="item-attributes-brand"] a',
      '[itemprop="brand"] [itemprop="name"]',
      '[itemprop="brand"]'
    ];
    for (const sel of brandSelectors) {
      const el = document.querySelector(sel);
      const text = cleanText(el ? el.textContent : '');
      if (text && text.length >= 2 && text.length <= 40) {
        brand = text;
        break;
      }
    }
    if (!brand && jsonLd.brand) {
      brand = cleanText(jsonLd.brand);
    }

    // Strip noisy trailing size/condition fragments like "| Rozmiar L"
    title = title.replace(/\s*\|\s*(?:rozmiar|size|stan|nowa|używana).*$/i, '').trim();

    if (brand && GENERIC_BRANDS.has(brand.toLowerCase())) {
      brand = '';
    }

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
        labelEl.textContent = placeholderText || 'Czytam nazwę…';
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

    const allNames = [payload.bestName, ...(payload.suggestions || [])].slice(0, 5);
    renderNameDropdown(bar, allNames, payload.bestName);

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
      setBarSelectedQuery(bar, '', 'Nie udało się odczytać nazwy');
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
      setBarSelectedQuery(bar, '', 'Czytam nazwę…');
    }
    if (statusChip) {
      statusChip.textContent = '';
      statusChip.title = 'Czytam nazwę…';
      statusChip.setAttribute('aria-label', 'Czytam nazwę…');
      statusChip.classList.remove('is-hidden');
      statusChip.classList.add('is-loading');
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'AUTO_IDENTIFY_WITH_LENS',
          imageUrl: photoUrl,
          itemPath: bar.dataset.itemPath || location.pathname,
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

  function findVintedNativePhotoTrigger() {
    const btn =
      document.querySelector('[data-testid="search-by-image-button"]') ||
      document.querySelector(
        'header button[title*="Image search" i], header button[title*="obraz" i], header button[title*="zdjęci" i]'
      );
    if (btn) {
      return btn;
    }
    const headerScope = document.querySelector('header, [role="banner"]');
    if (!headerScope) {
      return null;
    }
    const inputs = Array.from(headerScope.querySelectorAll('input[type="file"]'));
    for (const input of inputs) {
      const accept = (input.getAttribute('accept') || '').toLowerCase();
      if (!accept || accept.includes('image') || accept.includes('jpg') || accept.includes('png')) {
        return input;
      }
    }
    return null;
  }

  function triggerPortalSearch(portalId, query, buttonEl, event, bar) {
    const isPhotoPortal = portalId === 'vintedPhoto';
    const trimmed = cleanText(query);
    let photoUrl = '';

    if (isPhotoPortal) {
      photoUrl = findPrimaryItemPhotoUrl(0) || '';
      if (!photoUrl) {
        return;
      }
    } else if (!trimmed) {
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
          imageUrl: photoUrl,
          itemPath: (bar && bar.dataset.itemPath) || location.pathname,
          currentItemId: getCurrentVintedItemId(),
          hasNativePhotoInput: isPhotoPortal ? Boolean(findVintedNativePhotoTrigger()) : false,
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

  function getStatsCacheKey(portalId, query, itemPath = '') {
    if (portalId === 'vintedPhoto') {
      return `vintedPhoto::${normalizeQueryKey(itemPath || location.pathname)}`;
    }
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

    const itemPath = bar.dataset.itemPath || location.pathname;
    for (const portal of portals) {
      const stats = localPriceStats.get(getStatsCacheKey(portal.id, query, itemPath));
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
          verdictHtml = `<span class="vinted-price-verdict vinted-price-verdict--good" title="Dobra oferta">${pctLabel}</span>`;
        } else {
          verdict = 'expensive';
          verdictHtml = `<span class="vinted-price-verdict vinted-price-verdict--expensive" title="Za drogie">+${diffPct}%</span>`;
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
      summaryEl.textContent =
        'eBay Sold wymaga zalogowania na ebay.com — kliknij inny portal, aby policzyć średnią.';
      return;
    }

    if (wasBlocked) {
      summaryEl.classList.remove('is-placeholder');
      summaryEl.textContent =
        'Kliknij wybrany portal, aby otworzyć oferty i policzyć średnią w PLN na żywo.';
      return;
    }

    summaryEl.classList.add('is-placeholder');
    summaryEl.textContent = 'Kliknij portal, aby porównać ceny rynkowe w PLN.';
  }

  function applyPriceBadgesToBar(bar, query, loadingPortalIds = new Set()) {
    const pillsWrap = bar.querySelector('.vinted-price-bar__pills');
    if (!pillsWrap) {
      return;
    }
    const portals = getActivePortals();
    const itemPath = bar.dataset.itemPath || location.pathname;

    for (const pill of pillsWrap.querySelectorAll('.vinted-price-pill')) {
      const portalId = pill.dataset.portalId;
      const portal = PRICE_PORTALS.find((p) => p.id === portalId);
      const priceSpan = pill.querySelector('.vinted-price-pill__price');
      if (!portal || !priceSpan) {
        continue;
      }

      const stats = localPriceStats.get(getStatsCacheKey(portalId, query, itemPath));
      if (stats && stats.status === 'ok' && typeof stats.average === 'number') {
        pill.classList.add('has-price');
        priceSpan.textContent = `~${formatPln(stats.average)}`;
        priceSpan.className = 'vinted-price-pill__price is-visible';
        pill.title =
          `${portal.title}\n` +
          `Średnia: ${formatPln(stats.average)} | ` +
          `Zakres: ${formatPln(stats.min)}–${formatPln(stats.max)} (${stats.count} ofert)\n` +
          `Kliknij, aby zobaczyć szczegóły`;
      } else if (loadingPortalIds.has(portalId)) {
        pill.classList.remove('has-price');
        priceSpan.textContent = '…';
        priceSpan.className = 'vinted-price-pill__price is-loading';
        pill.title = `${portal.title} (pobieranie średniej ceny...)`;
      } else if (stats && stats.status === 'login_required') {
        pill.classList.remove('has-price');
        priceSpan.textContent = 'zaloguj';
        priceSpan.className = 'vinted-price-pill__price is-visible';
        pill.title = 'eBay wymaga zalogowania w Brave, aby oglądać oferty Sold';
      } else {
        pill.classList.remove('has-price');
        priceSpan.textContent = '';
        priceSpan.className = 'vinted-price-pill__price';
        pill.title = `${portal.title} (kliknij, aby sprawdzić i policzyć średnią)`;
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
      const itemPath = bar.dataset.itemPath || location.pathname;
      chrome.runtime.sendMessage(
        {
          type: 'FETCH_PRICE_ESTIMATES',
          query: cleaned,
          itemPath,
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
              localPriceStats.set(getStatsCacheKey(portalId, cleaned, itemPath), stats);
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
      pill.title = `${portal.title} (Ctrl+klik: karta w tle, Shift+klik: nowa karta)`;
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
        triggerPortalSearch(portal.id, query, pill, e, bar);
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
          Sprawdź ceny na innych portalach
        </span>
        <div class="vinted-price-bar__actions">
          <span class="vinted-price-bar__status is-hidden"></span>
          <button type="button" class="vinted-price-bar__retry is-hidden" title="Spróbuj ponownie odczytać nazwę ze zdjęcia w Google Lens">↻ Spróbuj ponownie</button>
        </div>
      </div>
      <div class="vinted-price-bar__input-wrap">
        <button type="button" class="vinted-price-bar__select" aria-haspopup="listbox" aria-expanded="false" disabled>
          <span class="vinted-price-bar__select-label is-placeholder">Czytam nazwę…</span>
          <span class="vinted-price-bar__select-chevron is-hidden" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="14" height="14">
              <path d="M5.5 7.75 10 12.25l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
        </button>
        <div class="vinted-price-bar__dropdown-menu is-hidden" role="listbox"></div>
      </div>
      <div class="vinted-price-bar__pills"></div>
      <div class="vinted-price-bar__summary is-placeholder">Kliknij portal, aby porównać ceny rynkowe w PLN.</div>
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

    // Restore cached Vinted Foto price for this item immediately (independent of text name)
    try {
      chrome.runtime.sendMessage(
        {
          type: 'FETCH_PRICE_ESTIMATES',
          query: '',
          itemPath: currentPath,
          portalIds: ['vintedPhoto'],
          force: false
        },
        (photoResp) => {
          void chrome.runtime.lastError;
          if (!bar.isConnected) return;
          if (photoResp && photoResp.ok && photoResp.results && photoResp.results.vintedPhoto) {
            localPriceStats.set(
              getStatsCacheKey('vintedPhoto', '', currentPath),
              photoResp.results.vintedPhoto
            );
            applyPriceBadgesToBar(bar, getBarSelectedQuery(bar));
          }
        }
      );
    } catch {
      // Ignore
    }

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
            setBarSelectedQuery(bar, detectedQuery, 'Brak rozpoznanej nazwy');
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
  let nativePhotoUploadAttempted = false;
  let activeNativePhotoSession = null;
  let catalogPhotoSessionChecked = false;

  function isVintedCompCatalogPage() {
    if (!/^\/catalog/i.test(location.pathname)) {
      return false;
    }
    const params = new URLSearchParams(location.search);
    return params.get('vh_cmp') === '1' && Boolean((params.get('search_text') || '').trim());
  }

  function isVintedPhotoNativeTriggerPage() {
    const params = new URLSearchParams(location.search);
    return params.get('vh_photo') === '1';
  }

  function isVintedAuthRedirectPage() {
    return /^\/member\/(?:register|login|signup)/i.test(location.pathname);
  }

  function findPhotoResultsModalRoot() {
    const dialogs = document.querySelectorAll('[role="dialog"], [aria-modal="true"]');
    for (const dlg of dialogs) {
      if (
        dlg.querySelector(
          '[data-testid*="product-item" i], [data-testid*="grid-item" i], .feed-grid__item, a[href*="/items/"]'
        )
      ) {
        return dlg;
      }
    }
    return null;
  }

  function triggerNativePhotoFallbackToLens() {
    try {
      chrome.runtime.sendMessage({ type: 'FALLBACK_VINTED_PHOTO_TO_LENS' }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore
    }
  }

  function maybeRunNativeVintedPhotoUpload() {
    if (!isVintedPhotoNativeTriggerPage() || nativePhotoUploadAttempted) {
      return;
    }
    nativePhotoUploadAttempted = true;

    try {
      chrome.runtime.sendMessage({ type: 'GET_PHOTO_SEARCH_SESSION' }, (resp) => {
        void chrome.runtime.lastError;
        const session = resp && resp.ok ? resp.session : null;
        if (!session || session.mode !== 'vintedPhotoNative' || !session.photoUrl) {
          return;
        }
        activeNativePhotoSession = session;

        chrome.runtime.sendMessage({ type: 'RUN_VINTED_NATIVE_PHOTO_UPLOAD' }, (uploadResp) => {
          void chrome.runtime.lastError;
          if (!uploadResp || !uploadResp.ok) {
            triggerNativePhotoFallbackToLens();
            return;
          }

          const startHref = location.href;
          setTimeout(() => {
            if (isVintedAuthRedirectPage()) {
              triggerNativePhotoFallbackToLens();
              return;
            }
            if (location.href === startHref && !findPhotoResultsModalRoot()) {
              triggerNativePhotoFallbackToLens();
            }
          }, 9500);
        });
      });
    } catch {
      triggerNativePhotoFallbackToLens();
    }
  }

  function renderVintedCatalogSummaryBanner(stats, portalId = 'vinted') {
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

    const portal = PRICE_PORTALS.find((p) => p.id === portalId) || PRICE_PORTALS[0];
    const iconHtml = portal && portal.iconSvg ? portal.iconSvg : '';
    const pillAccent = portal ? portal.accent : 'vinted';
    const labelText = portal ? portal.label : 'Vinted';
    const minStr = Math.round(stats.min).toLocaleString('pl-PL');
    const maxStr = Math.round(stats.max).toLocaleString('pl-PL');

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--${pillAccent}">
            <span class="vinted-portal-banner__icon">${iconHtml}</span>
            <span>${labelText}</span>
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
        catalogBannerDismissed = true;
        banner.remove();
      });
    }
  }

  function syncVintedCatalogCompBanner() {
    maybeRunNativeVintedPhotoUpload();

    if (
      !activeNativePhotoSession &&
      !catalogPhotoSessionChecked &&
      !isVintedPhotoNativeTriggerPage() &&
      !isItemDetailPage()
    ) {
      catalogPhotoSessionChecked = true;
      try {
        chrome.runtime.sendMessage({ type: 'GET_PHOTO_SEARCH_SESSION' }, (resp) => {
          void chrome.runtime.lastError;
          if (resp && resp.ok && resp.session && resp.session.mode === 'vintedPhotoNative') {
            activeNativePhotoSession = resp.session;
            if (isVintedAuthRedirectPage()) {
              triggerNativePhotoFallbackToLens();
              return;
            }
            scheduleScan();
          }
        });
      } catch {
        // Ignore
      }
    }

    if (
      activeNativePhotoSession &&
      activeNativePhotoSession.mode === 'vintedPhotoNative' &&
      isVintedAuthRedirectPage()
    ) {
      triggerNativePhotoFallbackToLens();
      return;
    }

    const isTextComp = isVintedCompCatalogPage();
    const modalResultsRoot =
      activeNativePhotoSession && activeNativePhotoSession.mode === 'vintedPhotoNative'
        ? findPhotoResultsModalRoot()
        : null;
    const isPhotoComp =
      Boolean(activeNativePhotoSession && activeNativePhotoSession.mode === 'vintedPhotoNative') &&
      !isItemDetailPage() &&
      !isVintedAuthRedirectPage() &&
      (!isVintedPhotoNativeTriggerPage() || Boolean(modalResultsRoot));

    if (!isTextComp && !isPhotoComp) {
      const existing = document.getElementById(VINTED_CATALOG_BANNER_ID);
      if (existing) existing.remove();
      return;
    }

    const portalId = isPhotoComp ? 'vintedPhoto' : 'vinted';
    const params = new URLSearchParams(location.search);
    const reportQuery = isPhotoComp
      ? activeNativePhotoSession.itemPath || location.pathname
      : cleanText(params.get('search_text') || '');
    if (!reportQuery) {
      return;
    }

    const excludeItemId = isPhotoComp ? activeNativePhotoSession.currentItemId || '' : '';
    const cardsScope = modalResultsRoot || document;
    const cards = cardsScope.querySelectorAll(
      '[data-testid*="product-item" i], [data-testid*="grid-item" i], .feed-grid__item, [class*="new-item-box"]'
    );
    const prices = [];
    const seenCards = new Set();

    for (const card of cards) {
      if (prices.length >= 30) break;
      const root = card.closest('.feed-grid__item') || card;
      if (seenCards.has(root)) continue;
      seenCards.add(root);

      if (excludeItemId && root.querySelector(`a[href*="/items/${excludeItemId}"]`)) {
        continue;
      }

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

    const key = `${portalId}::${reportQuery.toLowerCase()}`;
    if (key === lastCatalogReportKey && Math.abs(prices.length - lastCatalogReportCount) < 2) {
      return;
    }

    lastCatalogReportKey = key;
    lastCatalogReportCount = prices.length;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'REPORT_PORTAL_PRICES',
          portalId,
          query: reportQuery,
          prices
        },
        (response) => {
          void chrome.runtime.lastError;
          if (response && response.ok && response.stats) {
            renderVintedCatalogSummaryBanner(response.stats, portalId);
          }
        }
      );
    } catch {
      // Ignore
    }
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
              !node.hasAttribute(PRICE_BAR_ATTR)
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
          (e.target.closest(`[${BTN_ATTR}="1"]`) || e.target.closest(`[${PRICE_BAR_ATTR}="1"]`))
        ) {
          return;
        }
        notifyReturnedToVinted();
      },
      { capture: true, passive: true }
    );
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message.type !== 'string') {
      return;
    }

    if (message.type === 'PRICE_STATS_UPDATED') {
      if (message.portalId && message.query && message.stats) {
        const bar = document.querySelector(`[${PRICE_BAR_ATTR}="1"]`);
        if (message.portalId === 'vintedPhoto') {
          localPriceStats.set(getStatsCacheKey('vintedPhoto', '', message.query), message.stats);
          if (
            bar &&
            normalizeQueryKey(bar.dataset.itemPath || '') === normalizeQueryKey(message.query)
          ) {
            applyPriceBadgesToBar(bar, getBarSelectedQuery(bar));
          }
          return;
        }
        localPriceStats.set(getStatsCacheKey(message.portalId, message.query), message.stats);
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
