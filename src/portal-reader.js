(function initPortalPriceReader() {
  if (window.__vintedPortalReaderInitialized) {
    return;
  }
  window.__vintedPortalReaderInitialized = true;

  const {
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    t,
    normalizeSettings,
    parsePriceText,
    formatPln,
    broadenQueryOneStep,
    buildPortalUrl
  } = window.VintedLensShared;

  const BANNER_ID = 'vinted-portal-price-banner';
  const RETRY_GUARD_KEY = 'vintedHelperBroadenAttempted';
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let dismissed = false;
  let lastReportedKey = '';
  let lastReportedCount = 0;
  let lastBannerCtx = null;
  let lastBannerStats = null;
  let scanTimer = null;
  let broadenChecked = false;

  const tr = (key, vars) => t(settings.uiLanguage, key, vars);

  function detectPortalContext() {
    const host = location.hostname.toLowerCase();
    const params = new URLSearchParams(location.search);

    if (/(^|\.)ebay\.(com|pl|de|co\.uk|fr|it|es)$/i.test(host)) {
      const query = (params.get('_nkw') || '').trim();
      const isSold = params.get('LH_Sold') === '1';
      const defaultCurrency = host.endsWith('.pl')
        ? 'PLN'
        : host.endsWith('.co.uk')
          ? 'GBP'
          : host.endsWith('.com')
            ? 'USD'
            : 'EUR';
      return {
        portalId: isSold ? 'ebaySold' : 'ebay',
        label: isSold ? 'eBay Sold' : 'eBay',
        query,
        defaultCurrency
      };
    }

    if (host.includes('grailed.com')) {
      const query = (params.get('query') || '').trim();
      return {
        portalId: 'grailed',
        label: 'Grailed',
        query,
        defaultCurrency: 'USD'
      };
    }

    if (host.includes('depop.com')) {
      const query = (params.get('q') || '').trim();
      return {
        portalId: 'depop',
        label: 'Depop',
        query,
        defaultCurrency: 'USD'
      };
    }

    if (host.includes('vestiairecollective.com')) {
      const query = (params.get('q') || '').trim();
      const defaultCurrency = host.startsWith('us.') ? 'USD' : 'EUR';
      return {
        portalId: 'vestiaire',
        label: 'Vestiaire',
        query,
        defaultCurrency
      };
    }

    return null;
  }

  function isStrikethrough(el) {
    if (!el) return false;
    if (el.closest('del, s, strike, [class*="STRIKETHROUGH"], [class*="original-price" i]')) {
      return true;
    }
    try {
      const style = window.getComputedStyle(el);
      if (style && style.textDecorationLine && style.textDecorationLine.includes('line-through')) {
        return true;
      }
    } catch {
      // Ignore
    }
    return false;
  }

  function getDirectPriceText(el) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 42) {
      return '';
    }
    return text;
  }

  function extractPriceFromCard(card, priceSelectors, defaultCurrency) {
    for (const selector of priceSelectors) {
      const candidates = card.querySelectorAll(selector);
      for (const el of candidates) {
        if (el.children.length > 2 || isStrikethrough(el)) {
          continue;
        }
        const text = getDirectPriceText(el);
        if (!text) {
          continue;
        }
        // Strictly require a visible currency symbol/code so sizes/models are never misread
        const parsed = parsePriceText(text, defaultCurrency, true);
        if (parsed) {
          return parsed;
        }
      }
    }
    return null;
  }

  function collectEbayPrices(ctx) {
    const results = [];
    const container = document.querySelector('.srp-results, #srp-river-results') || document;
    const cards = container.querySelectorAll('li.s-item, li.s-card, .s-item, .s-card');
    const seen = new Set();

    for (const card of cards) {
      if (results.length >= 30) break;
      if (seen.has(card)) continue;
      seen.add(card);

      const titleEl = card.querySelector('.s-item__title, .s-card__title, [role="heading"]');
      const titleText = titleEl ? titleEl.textContent || '' : '';
      if (/Shop on eBay/i.test(titleText)) continue;

      const parsed = extractPriceFromCard(
        card,
        ['.s-item__price', '.s-card__price', '[class*="s-item__price"]', '[class*="s-card__price"]', 'span'],
        ctx.defaultCurrency
      );
      if (parsed) {
        results.push(parsed);
      }
    }

    if (results.length === 0) {
      const directPrices = container.querySelectorAll('.s-item__price, .s-card__price');
      for (const el of directPrices) {
        if (results.length >= 30) break;
        if (isStrikethrough(el)) continue;
        const parsed = parsePriceText(getDirectPriceText(el), ctx.defaultCurrency, true);
        if (parsed) results.push(parsed);
      }
    }

    return results;
  }

  function collectPortalPrices(ctx) {
    if (ctx.portalId === 'ebay' || ctx.portalId === 'ebaySold') {
      return collectEbayPrices(ctx);
    }

    const results = [];
    const seen = new Set();

    if (ctx.portalId === 'grailed') {
      const links = document.querySelectorAll('a[href*="/listings/"]');
      for (const link of links) {
        if (results.length >= 30) break;
        const root = link.closest('[class*="FeedItem"], [class*="feed-item"], article, li') || link.parentElement || link;
        if (!root || seen.has(root)) continue;
        seen.add(root);
        const parsed = extractPriceFromCard(
          root,
          ['[data-testid*="price" i]', '[class*="Money"]', '[class*="Price"]', '[class*="price"]', 'p', 'span'],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    if (ctx.portalId === 'depop') {
      const links = document.querySelectorAll('a[href*="/products/"]');
      for (const link of links) {
        if (results.length >= 30) break;
        const root = link.closest('li, article') || link.parentElement || link;
        if (!root || seen.has(root)) continue;
        seen.add(root);
        const parsed = extractPriceFromCard(
          root,
          ['[aria-label*="Price" i]', '[class*="price" i]', 'p', 'span'],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    if (ctx.portalId === 'vestiaire') {
      const cards = document.querySelectorAll(
        '[class*="product-card" i], [data-cy*="product" i], main li, main article'
      );
      for (const card of cards) {
        if (results.length >= 30) break;
        if (seen.has(card) || !card.querySelector('img')) continue;
        seen.add(card);
        const parsed = extractPriceFromCard(
          card,
          ['[class*="price" i]', '[data-cy*="price" i]', 'span', 'p'],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    return results;
  }

  function renderSummaryBanner(ctx, stats) {
    lastBannerCtx = ctx;
    lastBannerStats = stats;
    if (dismissed || !stats || !settings.enabled || !settings.showPriceBar) {
      return;
    }

    let banner = document.getElementById(BANNER_ID);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = BANNER_ID;
      banner.className = 'vinted-portal-banner';
      document.documentElement.appendChild(banner);
    }

    banner.classList.toggle('is-dark', Boolean(settings.vintedDarkMode));

    const portalMeta = PRICE_PORTALS.find((p) => p.id === ctx.portalId);
    const iconHtml = portalMeta && portalMeta.iconSvg ? portalMeta.iconSvg : '';
    const accent = portalMeta && portalMeta.accent ? portalMeta.accent : 'grailed';
    const minStr = Math.round(stats.min).toLocaleString('pl-PL');
    const maxStr = Math.round(stats.max).toLocaleString('pl-PL');

    banner.innerHTML = `
      <div class="vinted-portal-banner__header">
        <div class="vinted-portal-banner__brand">
          <span class="vinted-portal-banner__pill vinted-portal-banner__pill--${accent}">
            <span class="vinted-portal-banner__icon">${iconHtml}</span>
            <span>${ctx.label}</span>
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
        dismissed = true;
        banner.remove();
      });
    }
  }

  function runScan() {
    scanTimer = null;
    if (!settings.enabled || !settings.showPriceBar) {
      return;
    }

    const ctx = detectPortalContext();
    if (!ctx || !ctx.query) {
      return;
    }

    const prices = collectPortalPrices(ctx);
    if (prices.length === 0) {
      return;
    }

    const key = `${ctx.portalId}::${ctx.query.toLowerCase()}`;
    if (key === lastReportedKey && Math.abs(prices.length - lastReportedCount) < 2) {
      return;
    }

    lastReportedKey = key;
    lastReportedCount = prices.length;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'REPORT_PORTAL_PRICES',
          portalId: ctx.portalId,
          query: ctx.query,
          prices
        },
        (response) => {
          void chrome.runtime.lastError;
          if (response && response.ok && response.stats) {
            renderSummaryBanner(ctx, response.stats);
          }
        }
      );
    } catch {
      // Ignore if extension context invalidated
    }
  }

  function scheduleScan(delay = 350) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, delay);
  }

  function pageShowsZeroResults() {
    const bodyText = (document.body ? document.body.innerText : '').slice(0, 6000);
    return /(?:no\s+results\s+found|0\s+results|0\s+listings|we\s+couldn'?t\s+find|no\s+items\s+found|nothing\s+matches|sorry,\s+no\s+results|brak\s+wyników|aucun\s+résultat)/i.test(
      bodyText
    );
  }

  function maybeBroadenEmptySearch(ctx) {
    if (broadenChecked || !ctx || !ctx.query) {
      return;
    }
    if (!['grailed', 'depop', 'vestiaire'].includes(ctx.portalId)) {
      return;
    }
    const params = new URLSearchParams(location.search);
    if (params.get('vh_b') === '1') {
      return;
    }
    broadenChecked = true;

    const prices = collectPortalPrices(ctx);
    if (prices.length > 0) {
      return;
    }
    if (!pageShowsZeroResults()) {
      return;
    }

    const broader = broadenQueryOneStep(ctx.query);
    if (!broader) {
      return;
    }

    const nextUrl = buildPortalUrl(ctx.portalId, broader);
    if (nextUrl) {
      const sep = nextUrl.includes('?') ? '&' : '?';
      const target = `${nextUrl}${sep}vh_b=1`;
      if (target !== location.href) {
        location.replace(target);
      }
    }
  }

  function start() {
    scheduleScan(250);
    setTimeout(() => scheduleScan(0), 1100);
    setTimeout(() => {
      scheduleScan(0);
      const ctx = detectPortalContext();
      maybeBroadenEmptySearch(ctx);
    }, 2600);

    const observer = new MutationObserver(() => {
      scheduleScan(400);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;
    const updated = Object.assign({}, settings);
    for (const [key, change] of Object.entries(changes)) {
      updated[key] = change.newValue;
    }
    settings = normalizeSettings(updated);
    if (lastBannerCtx && lastBannerStats && !dismissed) {
      renderSummaryBanner(lastBannerCtx, lastBannerStats);
    }
  });

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    settings = normalizeSettings(stored);
    if (settings.enabled && settings.showPriceBar) {
      start();
    }
  });
})();
