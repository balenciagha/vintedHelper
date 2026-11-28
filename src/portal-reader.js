(function initPortalPriceReader() {
  if (window.__vintedPortalReaderInitialized) {
    return;
  }
  window.__vintedPortalReaderInitialized = true;

  const { DEFAULT_SETTINGS, normalizeSettings, parsePriceText, formatPln } = window.VintedLensShared;

  const BANNER_ID = 'vinted-portal-price-banner';
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let dismissed = false;
  let lastReportedKey = '';
  let lastReportedCount = 0;
  let scanTimer = null;

  function detectPortalContext() {
    const host = location.hostname.toLowerCase();
    const params = new URLSearchParams(location.search);

    if (host.includes('ebay.com')) {
      const query = (params.get('_nkw') || '').trim();
      const isSold = params.get('LH_Sold') === '1';
      return {
        portalId: isSold ? 'ebaySold' : 'ebay',
        label: isSold ? 'eBay Sold' : 'eBay',
        query,
        defaultCurrency: 'USD'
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
    if (el.closest('del, s, strike')) return true;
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

  function extractPriceFromCard(card, priceSelectors, defaultCurrency) {
    for (const selector of priceSelectors) {
      const candidates = card.querySelectorAll(selector);
      for (const el of candidates) {
        if (isStrikethrough(el)) {
          continue;
        }
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 40) {
          continue;
        }
        const parsed = parsePriceText(text, defaultCurrency);
        if (parsed) {
          return parsed;
        }
      }
    }
    return null;
  }

  function collectPortalPrices(ctx) {
    const results = [];

    if (ctx.portalId === 'ebay' || ctx.portalId === 'ebaySold') {
      const container = document.querySelector('.srp-results, #srp-river-results') || document;
      const cards = container.querySelectorAll('.s-item, .s-card');
      for (const card of cards) {
        if (results.length >= 30) break;
        const titleEl = card.querySelector('.s-item__title, .s-card__title');
        const titleText = titleEl ? titleEl.textContent || '' : '';
        if (/Shop on eBay/i.test(titleText)) continue;
        const parsed = extractPriceFromCard(
          card,
          ['.s-item__price', '.s-card__price'],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    if (ctx.portalId === 'grailed') {
      const cards = document.querySelectorAll(
        '[class*="FeedItem"], [class*="feed-item"], [data-testid*="feed-item" i], a[href*="/listings/"]'
      );
      const seen = new Set();
      for (const card of cards) {
        if (results.length >= 30) break;
        const root = card.closest('[class*="FeedItem"], [class*="feed-item"], article, li') || card;
        if (seen.has(root)) continue;
        seen.add(root);
        const parsed = extractPriceFromCard(
          root,
          [
            '[data-testid*="price" i]',
            '[class*="Money"]',
            '[class*="Price"]',
            '[class*="price"]',
            'span',
            'p'
          ],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    if (ctx.portalId === 'depop') {
      const cards = document.querySelectorAll(
        'li[class*="ProductCard"], [data-testid*="product" i], article, a[href*="/products/"]'
      );
      const seen = new Set();
      for (const card of cards) {
        if (results.length >= 30) break;
        const root = card.closest('li, article') || card;
        if (seen.has(root)) continue;
        seen.add(root);
        const parsed = extractPriceFromCard(
          root,
          [
            '[aria-label*="Price" i]',
            '[class*="price" i]',
            'p',
            'span'
          ],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    if (ctx.portalId === 'vestiaire') {
      const cards = document.querySelectorAll(
        '[class*="product-card" i], [data-cy*="product" i], article, li'
      );
      const seen = new Set();
      for (const card of cards) {
        if (results.length >= 30) break;
        if (seen.has(card)) continue;
        if (!card.querySelector('img')) continue;
        seen.add(card);
        const parsed = extractPriceFromCard(
          card,
          [
            '[class*="price" i]',
            '[data-cy*="price" i]',
            'span',
            'p'
          ],
          ctx.defaultCurrency
        );
        if (parsed) results.push(parsed);
      }
      return results;
    }

    return results;
  }

  function renderSummaryBanner(ctx, stats) {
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

    banner.innerHTML = `
      <div class="vinted-portal-banner__top">
        <span class="vinted-portal-banner__badge">${ctx.label}</span>
        <strong class="vinted-portal-banner__avg">Śr. ~${formatPln(stats.average)}</strong>
        <button type="button" class="vinted-portal-banner__close" title="Zamknij podsumowanie" aria-label="Zamknij">×</button>
      </div>
      <div class="vinted-portal-banner__meta">
        Mediana: <strong>${formatPln(stats.median)}</strong> •
        Zakres: ${formatPln(stats.min)}–${formatPln(stats.max)} (${stats.count} ofert)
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

  function scheduleScan(delay = 500) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, delay);
  }

  function start() {
    scheduleScan(600);
    setTimeout(() => scheduleScan(0), 2200);

    const observer = new MutationObserver(() => {
      scheduleScan(650);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    settings = normalizeSettings(stored);
    if (settings.enabled && settings.showPriceBar) {
      start();
    }
  });
})();
