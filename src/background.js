importScripts('shared.js');

const {
  DEFAULT_SETTINGS,
  FALLBACK_PLN_RATES,
  VINTED_URL_PATTERNS,
  t,
  normalizeSettings,
  normalizeQueryKey,
  buildLensUrl,
  buildPortalUrl,
  isValidHttpUrl,
  parsePriceText,
  computePriceStats
} = self.VintedLensShared;

const CONTEXT_MENU_ID = 'vinted-lens-search-image';
const SESSION_POPUP_KEY = 'vintedLensPopupMeta';
const SESSION_TABS_KEY = 'vintedLensTrackedTabs';
const SESSION_PRICE_CACHE_KEY = 'vintedPriceStatsCache';
const SESSION_VINTED_TABS_KEY = 'vintedActiveVintedTabs';
const SESSION_LENS_SESSIONS_KEY = 'vintedLensIdentifySessions';
const SESSION_LENS_NAME_CACHE_KEY = 'vintedLensNameCache';
const SESSION_PORTAL_ORIGINS_KEY = 'vintedPortalOriginQueries';
const SESSION_RELIST_DRAFT_KEY = 'vintedRelistActiveDraft';
const SESSION_CLOSE_AFTER_DELETE_KEY = 'vintedCloseAfterDeleteTabs';
const LOCAL_RATES_KEY = 'vintedPlnExchangeRates';

const CREATION_GRACE_MS = 550;
const RETURN_CLOSE_DELAY_MS = 220;
const PRICE_CACHE_TTL_MS = 15 * 60 * 1000;
const LENS_SESSION_TTL_MS = 5 * 60 * 1000;
const RELIST_DRAFT_TTL_MS = 30 * 60 * 1000;
const AUTO_LENS_TIMEOUT_MS = 20 * 1000;
const RATES_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

let pendingAutoCloseTimer = null;
const autoIdentifyTimers = new Map();

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return normalizeSettings(stored);
}

async function getPopupMeta() {
  try {
    const data = await chrome.storage.session.get(SESSION_POPUP_KEY);
    const meta = data[SESSION_POPUP_KEY];
    return meta && typeof meta.windowId === 'number' ? meta : null;
  } catch {
    return null;
  }
}

async function setPopupMeta(meta) {
  try {
    if (meta && typeof meta.windowId === 'number') {
      await chrome.storage.session.set({ [SESSION_POPUP_KEY]: meta });
    } else {
      await chrome.storage.session.remove(SESSION_POPUP_KEY);
    }
  } catch {
    // Ignore session storage errors
  }
}

async function getTrackedTabs() {
  try {
    const data = await chrome.storage.session.get(SESSION_TABS_KEY);
    return Array.isArray(data[SESSION_TABS_KEY]) ? data[SESSION_TABS_KEY] : [];
  } catch {
    return [];
  }
}

async function setTrackedTabs(tabs) {
  try {
    await chrome.storage.session.set({ [SESSION_TABS_KEY]: tabs });
  } catch {
    // Ignore session storage errors
  }
}

async function trackLensTab(entry) {
  const tabs = await getTrackedTabs();
  const filtered = tabs.filter((item) => item.tabId !== entry.tabId);
  filtered.push(entry);
  await setTrackedTabs(filtered);
}

async function untrackLensTab(tabId) {
  const tabs = await getTrackedTabs();
  const filtered = tabs.filter((item) => item.tabId !== tabId);
  if (filtered.length !== tabs.length) {
    await setTrackedTabs(filtered);
  }
}

async function registerVintedTab(tabId) {
  if (typeof tabId !== 'number') {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_VINTED_TABS_KEY);
    const list = Array.isArray(data[SESSION_VINTED_TABS_KEY]) ? data[SESSION_VINTED_TABS_KEY] : [];
    const next = list.filter((id) => id !== tabId).slice(-12);
    next.push(tabId);
    await chrome.storage.session.set({ [SESSION_VINTED_TABS_KEY]: next });
  } catch {
    // Ignore
  }
}

async function unregisterVintedTab(tabId) {
  try {
    const data = await chrome.storage.session.get(SESSION_VINTED_TABS_KEY);
    const list = Array.isArray(data[SESSION_VINTED_TABS_KEY]) ? data[SESSION_VINTED_TABS_KEY] : [];
    const next = list.filter((id) => id !== tabId);
    if (next.length !== list.length) {
      await chrome.storage.session.set({ [SESSION_VINTED_TABS_KEY]: next });
    }
  } catch {
    // Ignore
  }
}

async function registerLensIdentifySession(lensTabId, sessionMeta) {
  if (typeof lensTabId !== 'number') {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_SESSIONS_KEY);
    const map = data[SESSION_LENS_SESSIONS_KEY] && typeof data[SESSION_LENS_SESSIONS_KEY] === 'object'
      ? data[SESSION_LENS_SESSIONS_KEY]
      : {};
    const now = Date.now();
    for (const [k, v] of Object.entries(map)) {
      if (!v || now - (v.createdAt || 0) > LENS_SESSION_TTL_MS) {
        delete map[k];
      }
    }
    map[String(lensTabId)] = Object.assign({ createdAt: now }, sessionMeta);
    await chrome.storage.session.set({ [SESSION_LENS_SESSIONS_KEY]: map });
  } catch {
    // Ignore
  }
}

async function getLensIdentifySession(lensTabId) {
  if (typeof lensTabId !== 'number') {
    return null;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_SESSIONS_KEY);
    const map = data[SESSION_LENS_SESSIONS_KEY] || {};
    const entry = map[String(lensTabId)];
    if (entry && Date.now() - (entry.createdAt || 0) <= LENS_SESSION_TTL_MS) {
      return entry;
    }
  } catch {
    // Ignore
  }
  return null;
}

async function removeLensIdentifySession(lensTabId) {
  if (typeof lensTabId !== 'number') {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_SESSIONS_KEY);
    const map = data[SESSION_LENS_SESSIONS_KEY] || {};
    if (Object.prototype.hasOwnProperty.call(map, String(lensTabId))) {
      delete map[String(lensTabId)];
      await chrome.storage.session.set({ [SESSION_LENS_SESSIONS_KEY]: map });
    }
  } catch {
    // Ignore
  }
}

async function saveCachedLensName(itemPath, payload) {
  if (!itemPath) {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_NAME_CACHE_KEY);
    const map = data[SESSION_LENS_NAME_CACHE_KEY] && typeof data[SESSION_LENS_NAME_CACHE_KEY] === 'object'
      ? data[SESSION_LENS_NAME_CACHE_KEY]
      : {};
    const keys = Object.keys(map);
    if (keys.length > 40) {
      delete map[keys[0]];
    }
    map[itemPath] = Object.assign({ updatedAt: Date.now() }, payload);
    await chrome.storage.session.set({ [SESSION_LENS_NAME_CACHE_KEY]: map });
  } catch {
    // Ignore
  }
}

async function getCachedLensName(itemPath) {
  if (!itemPath) {
    return null;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_NAME_CACHE_KEY);
    const map = data[SESSION_LENS_NAME_CACHE_KEY] || {};
    return map[itemPath] || null;
  } catch {
    return null;
  }
}

async function cancelPreviousAutoIdentifyForTab(sourceTabId) {
  try {
    const data = await chrome.storage.session.get(SESSION_LENS_SESSIONS_KEY);
    const map = data[SESSION_LENS_SESSIONS_KEY] || {};
    let changed = false;
    for (const [tabIdStr, session] of Object.entries(map)) {
      if (session && session.autoCloseOnDetect && session.sourceTabId === sourceTabId) {
        const oldTabId = Number(tabIdStr);
        delete map[tabIdStr];
        changed = true;
        const timer = autoIdentifyTimers.get(oldTabId);
        if (timer) {
          clearTimeout(timer);
          autoIdentifyTimers.delete(oldTabId);
        }
        try {
          await chrome.tabs.remove(oldTabId);
        } catch {
          // Tab may already be closed
        }
      }
    }
    if (changed) {
      await chrome.storage.session.set({ [SESSION_LENS_SESSIONS_KEY]: map });
    }
  } catch {
    // Ignore
  }
}

async function handleAutoIdentifyWithLens(
  imageUrl,
  itemPath,
  sourceTabId,
  sourceWindowId,
  force = false,
  hintBrand = ''
) {
  if (!isValidHttpUrl(imageUrl) || !itemPath || typeof sourceTabId !== 'number') {
    return { ok: false };
  }

  if (!force) {
    const cached = await getCachedLensName(itemPath);
    if (cached && cached.bestName) {
      return { ok: true, cached };
    }
  }

  const settings = await getSettings();
  if (!settings.enabled || (!force && !settings.autoIdentifyWithLens)) {
    return { ok: false, disabled: true };
  }

  await registerVintedTab(sourceTabId);
  await cancelPreviousAutoIdentifyForTab(sourceTabId);

  const cleanBrand = typeof hintBrand === 'string' ? hintBrand.trim() : '';
  // Do not force &q= multisearch on background uploadbyurl so Google returns full visual matches;
  // hintBrand is still passed via session to lens-reader.js for brand-aware ranking & correction.
  const lensUrl = buildLensUrl(imageUrl, settings.lensLanguage);
  try {
    const bgTab = await chrome.tabs.create({
      url: lensUrl,
      active: false,
      windowId: sourceWindowId
    });
    if (!bgTab || typeof bgTab.id !== 'number') {
      return { ok: false };
    }

    const bgTabId = bgTab.id;
    await registerLensIdentifySession(bgTabId, {
      sourceTabId,
      itemPath,
      hintBrand: cleanBrand,
      autoCloseOnDetect: true
    });

    const timeoutId = setTimeout(async () => {
      autoIdentifyTimers.delete(bgTabId);
      const stillOpen = await getLensIdentifySession(bgTabId);
      if (!stillOpen || !stillOpen.autoCloseOnDetect) {
        return;
      }
      await removeLensIdentifySession(bgTabId);
      try {
        await chrome.tabs.remove(bgTabId);
      } catch {
        // Ignore
      }
      chrome.tabs.sendMessage(
        sourceTabId,
        { type: 'LENS_IDENTIFY_FAILED', itemPath },
        () => {
          void chrome.runtime.lastError;
        }
      );
    }, AUTO_LENS_TIMEOUT_MS);

    autoIdentifyTimers.set(bgTabId, timeoutId);
    return { ok: true, started: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleReportLensIdentification(lensTabId, bestName, suggestions) {
  const session = await getLensIdentifySession(lensTabId);
  if (!session || typeof session.sourceTabId !== 'number') {
    return { ok: true, linkedToVinted: false, autoClosed: false };
  }

  const payload = {
    itemPath: session.itemPath || '',
    bestName,
    suggestions: Array.isArray(suggestions) ? suggestions : [bestName]
  };

  if (session.itemPath) {
    await saveCachedLensName(session.itemPath, payload);
  }

  chrome.tabs.sendMessage(
    session.sourceTabId,
    Object.assign({ type: 'LENS_NAME_DETECTED' }, payload),
    () => {
      void chrome.runtime.lastError;
    }
  );

  let autoClosed = false;
  if (session.autoCloseOnDetect && typeof lensTabId === 'number') {
    const timer = autoIdentifyTimers.get(lensTabId);
    if (timer) {
      clearTimeout(timer);
      autoIdentifyTimers.delete(lensTabId);
    }
    await removeLensIdentifySession(lensTabId);
    try {
      await chrome.tabs.remove(lensTabId);
      autoClosed = true;
    } catch {
      // Ignore
    }
  }

  return { ok: true, linkedToVinted: true, autoClosed };
}

async function broadcastPriceUpdate(portalId, query, stats) {
  try {
    const data = await chrome.storage.session.get(SESSION_VINTED_TABS_KEY);
    const list = Array.isArray(data[SESSION_VINTED_TABS_KEY]) ? data[SESSION_VINTED_TABS_KEY] : [];
    for (const tabId of list) {
      chrome.tabs.sendMessage(
        tabId,
        { type: 'PRICE_STATS_UPDATED', portalId, query, stats },
        () => {
          void chrome.runtime.lastError;
        }
      );
    }
  } catch {
    // Ignore
  }
}

async function getPlnRates() {
  try {
    const stored = await chrome.storage.local.get(LOCAL_RATES_KEY);
    const cached = stored[LOCAL_RATES_KEY];
    if (cached && cached.rates && Date.now() - (cached.updatedAt || 0) < RATES_CACHE_TTL_MS) {
      return cached.rates;
    }
  } catch {
    // Ignore cache read error
  }

  try {
    const resp = await fetch('https://api.nbp.pl/api/exchangerates/tables/A/?format=json', {
      cache: 'no-store'
    });
    if (resp.ok) {
      const json = await resp.json();
      const table = Array.isArray(json) && json[0] && Array.isArray(json[0].rates)
        ? json[0].rates
        : [];
      const rates = Object.assign({}, FALLBACK_PLN_RATES);
      for (const entry of table) {
        if (entry && typeof entry.code === 'string' && typeof entry.mid === 'number') {
          rates[entry.code.toUpperCase()] = entry.mid;
        }
      }
      await chrome.storage.local.set({
        [LOCAL_RATES_KEY]: { updatedAt: Date.now(), rates }
      });
      return rates;
    }
  } catch {
    // Fall back to static rates
  }

  return Object.assign({}, FALLBACK_PLN_RATES);
}

function makeCacheKey(portalId, query) {
  return `${portalId}::${normalizeQueryKey(query)}`;
}

async function getPriceCache() {
  try {
    const data = await chrome.storage.session.get(SESSION_PRICE_CACHE_KEY);
    return data[SESSION_PRICE_CACHE_KEY] && typeof data[SESSION_PRICE_CACHE_KEY] === 'object'
      ? data[SESSION_PRICE_CACHE_KEY]
      : {};
  } catch {
    return {};
  }
}

async function savePriceCacheEntry(portalId, query, stats) {
  const key = makeCacheKey(portalId, query);
  const cache = await getPriceCache();
  const now = Date.now();

  // Prune expired entries to keep session storage tiny
  for (const [k, v] of Object.entries(cache)) {
    if (!v || now - (v.updatedAt || 0) > PRICE_CACHE_TTL_MS) {
      delete cache[k];
    }
  }

  cache[key] = stats;
  try {
    await chrome.storage.session.set({ [SESSION_PRICE_CACHE_KEY]: cache });
  } catch {
    // Ignore storage quota issues
  }
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"');
}

function stripTags(html) {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extractEbayPricesFromHtml(html, finalUrl = '') {
  if (!html || typeof html !== 'string') {
    return { status: 'empty', prices: [] };
  }

  // Detect eBay's login wall (e.g., LH_Sold=1 requires signing in to eBay)
  if (
    /signin\.ebay\./i.test(finalUrl) ||
    /<title[^>]*>[^<]*Sign in or Register/i.test(html) ||
    /id="signin-form"/i.test(html)
  ) {
    return { status: 'login_required', prices: [] };
  }

  // Respect anti-bot / human-verification pages without bypassing
  if (/Pardon Our Interruption|splashui\/challenge|Checking your browser|captcha/i.test(html)) {
    return { status: 'blocked', prices: [] };
  }

  // Narrow down to main results list and stop before "Results matching fewer words"
  let scope = html;
  const resultsStart = html.indexOf('srp-results');
  if (resultsStart !== -1) {
    scope = html.slice(resultsStart);
  }
  const fewerWordsIdx = scope.search(/Results matching fewer words|srp-river-answer--REWRITE_START/i);
  if (fewerWordsIdx > 200) {
    scope = scope.slice(0, fewerWordsIdx);
  }

  const prices = [];
  const priceRegex =
    /class="[^"]*\b(?:s-item__price|s-card__price)\b[^"]*"[^>]*>((?:<span[^>]*>[\s\S]*?<\/span>|[^<])*)<\/(?:span|div)>/gi;
  let match;
  let skippedFirstDummy = false;

  while ((match = priceRegex.exec(scope)) !== null && prices.length < 30) {
    const raw = stripTags(match[1]);
    if (!raw) {
      continue;
    }
    const parsed = parsePriceText(raw, 'USD', true);
    if (!parsed) {
      continue;
    }

    // eBay's first hidden template card ("Shop on eBay") is commonly $20.00
    if (!skippedFirstDummy && parsed.currency === 'USD' && parsed.amount === 20) {
      const lookbehind = scope.slice(Math.max(0, match.index - 800), match.index);
      if (/Shop on eBay/i.test(lookbehind)) {
        skippedFirstDummy = true;
        continue;
      }
    }

    prices.push(parsed);
  }

  return { status: prices.length > 0 ? 'ok' : 'empty', prices };
}

async function convertParsedPricesToStats(parsedPrices) {
  if (!Array.isArray(parsedPrices) || parsedPrices.length === 0) {
    return null;
  }
  const rates = await getPlnRates();
  const plnValues = [];

  for (const item of parsedPrices) {
    if (!item || typeof item.amount !== 'number') {
      continue;
    }
    const rate = rates[item.currency] || rates.USD || FALLBACK_PLN_RATES.USD;
    plnValues.push(item.amount * rate);
  }

  return computePriceStats(plnValues);
}

async function fetchEbayPortalStats(portalId, query, force = false) {
  const key = makeCacheKey(portalId, query);
  if (!force) {
    const cache = await getPriceCache();
    const cached = cache[key];
    if (cached && Date.now() - (cached.updatedAt || 0) < PRICE_CACHE_TTL_MS) {
      return cached;
    }
  }

  const url = buildPortalUrl(portalId, query);
  if (!url) {
    return null;
  }

  try {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow'
    });
    if (!resp.ok) {
      return { status: 'unavailable', updatedAt: Date.now() };
    }

    const html = await resp.text();
    const extracted = extractEbayPricesFromHtml(html, resp.url || url);
    if (extracted.status === 'login_required' || extracted.status === 'blocked') {
      const entry = { status: extracted.status, updatedAt: Date.now() };
      await savePriceCacheEntry(portalId, query, entry);
      return entry;
    }

    const stats = await convertParsedPricesToStats(extracted.prices);
    if (!stats) {
      const entry = { status: 'empty', updatedAt: Date.now() };
      await savePriceCacheEntry(portalId, query, entry);
      return entry;
    }

    const result = Object.assign({ status: 'ok', source: 'background' }, stats);
    await savePriceCacheEntry(portalId, query, result);
    return result;
  } catch {
    return { status: 'unavailable', updatedAt: Date.now() };
  }
}

async function handleFetchPriceEstimates(query, portalIds, force, senderTabId) {
  await registerVintedTab(senderTabId);

  const normalized = normalizeQueryKey(query);
  if (!normalized || normalized.length < 2) {
    return { ok: true, results: {} };
  }

  const settings = await getSettings();
  const cache = await getPriceCache();
  const now = Date.now();
  const results = {};
  const toFetch = [];

  for (const portalId of portalIds || []) {
    const cached = cache[makeCacheKey(portalId, normalized)];
    if (!force && cached && now - (cached.updatedAt || 0) < PRICE_CACHE_TTL_MS) {
      results[portalId] = cached;
      continue;
    }

    const isEbay = portalId === 'ebaySold' || portalId === 'ebay';
    if (isEbay && (force || settings.autoFetchPrices)) {
      toFetch.push(portalId);
    }
  }

  if (toFetch.length > 0) {
    const fetchedEntries = await Promise.all(
      toFetch.map(async (portalId) => [portalId, await fetchEbayPortalStats(portalId, query, force)])
    );
    for (const [portalId, stats] of fetchedEntries) {
      if (stats) {
        results[portalId] = stats;
      }
    }
  }

  return { ok: true, results };
}

async function registerPortalOriginQuery(portalTabId, originalQuery) {
  if (typeof portalTabId !== 'number' || !originalQuery) {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_PORTAL_ORIGINS_KEY);
    const map = data[SESSION_PORTAL_ORIGINS_KEY] && typeof data[SESSION_PORTAL_ORIGINS_KEY] === 'object'
      ? data[SESSION_PORTAL_ORIGINS_KEY]
      : {};
    map[String(portalTabId)] = originalQuery;
    await chrome.storage.session.set({ [SESSION_PORTAL_ORIGINS_KEY]: map });
  } catch {
    // Ignore
  }
}

async function getPortalOriginQuery(portalTabId) {
  if (typeof portalTabId !== 'number') {
    return null;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_PORTAL_ORIGINS_KEY);
    const map = data[SESSION_PORTAL_ORIGINS_KEY] || {};
    return typeof map[String(portalTabId)] === 'string' ? map[String(portalTabId)] : null;
  } catch {
    return null;
  }
}

async function removePortalOriginQuery(portalTabId) {
  if (typeof portalTabId !== 'number') {
    return;
  }
  try {
    const data = await chrome.storage.session.get(SESSION_PORTAL_ORIGINS_KEY);
    const map = data[SESSION_PORTAL_ORIGINS_KEY] || {};
    if (Object.prototype.hasOwnProperty.call(map, String(portalTabId))) {
      delete map[String(portalTabId)];
      await chrome.storage.session.set({ [SESSION_PORTAL_ORIGINS_KEY]: map });
    }
  } catch {
    // Ignore
  }
}

async function handleReportPortalPrices(portalId, query, rawPriceEntries, portalTabId) {
  const normalized = normalizeQueryKey(query);
  if (!portalId || !normalized || !Array.isArray(rawPriceEntries)) {
    return { ok: false };
  }

  const parsed = rawPriceEntries
    .map((entry) => {
      if (entry && typeof entry.amount === 'number' && typeof entry.currency === 'string') {
        return entry;
      }
      if (typeof entry === 'string') {
        return parsePriceText(entry, 'USD');
      }
      return null;
    })
    .filter(Boolean);

  const stats = await convertParsedPricesToStats(parsed);
  if (!stats) {
    return { ok: true, stats: null };
  }

  const fullStats = Object.assign({ status: 'ok', source: 'live' }, stats);
  await savePriceCacheEntry(portalId, query, fullStats);
  await broadcastPriceUpdate(portalId, query, fullStats);

  // Also cache & broadcast under the full original Vinted query if simplified for Grailed/Depop/Vestiaire
  const originQuery = await getPortalOriginQuery(portalTabId);
  if (originQuery && normalizeQueryKey(originQuery) !== normalized) {
    await savePriceCacheEntry(portalId, originQuery, fullStats);
    await broadcastPriceUpdate(portalId, originQuery, fullStats);
  }

  return { ok: true, stats: fullStats };
}

function cancelScheduledAutoClose() {
  if (pendingAutoCloseTimer !== null) {
    clearTimeout(pendingAutoCloseTimer);
    pendingAutoCloseTimer = null;
  }
}

async function closeLensTargetsOnReturn(reasonWindowId) {
  const settings = await getSettings();
  if (!settings.autoCloseOnReturn) {
    return;
  }

  const now = Date.now();

  const popupMeta = await getPopupMeta();
  if (popupMeta && popupMeta.windowId !== reasonWindowId) {
    if (now - (popupMeta.openedAt || 0) >= CREATION_GRACE_MS) {
      await setPopupMeta(null);
      try {
        await chrome.windows.remove(popupMeta.windowId);
      } catch {
        // Window may already be closed
      }
    }
  }

  const trackedTabs = await getTrackedTabs();
  if (trackedTabs.length > 0) {
    const remaining = [];
    for (const entry of trackedTabs) {
      const canClose = entry.wasVisited && now - (entry.openedAt || 0) >= CREATION_GRACE_MS;
      if (canClose) {
        try {
          await chrome.tabs.remove(entry.tabId);
        } catch {
          // Tab may already be closed
        }
      } else {
        remaining.push(entry);
      }
    }
    if (remaining.length !== trackedTabs.length) {
      await setTrackedTabs(remaining);
    }
  }
}

function scheduleAutoClose(reasonWindowId, delayMs = RETURN_CLOSE_DELAY_MS) {
  cancelScheduledAutoClose();
  pendingAutoCloseTimer = setTimeout(() => {
    pendingAutoCloseTimer = null;
    closeLensTargetsOnReturn(reasonWindowId).catch(() => {});
  }, delayMs);
}

async function setupContextMenu(langOverride) {
  let lang = langOverride;
  if (!lang) {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
      lang = normalizeSettings(stored).uiLanguage;
    } catch {
      lang = DEFAULT_SETTINGS.uiLanguage;
    }
  }
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: t(lang, 'contextMenuSearchLens'),
        contexts: ['image'],
        documentUrlPatterns: [...VINTED_URL_PATTERNS]
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.uiLanguage) {
    setupContextMenu(changes.uiLanguage.newValue);
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.sync.get(null);
  const normalized = normalizeSettings(existing);
  await chrome.storage.sync.set(normalized);
  setupContextMenu(normalized.uiLanguage);
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenu();
});

chrome.windows.onRemoved.addListener(async (removedWindowId) => {
  const popupMeta = await getPopupMeta();
  if (popupMeta && popupMeta.windowId === removedWindowId) {
    await setPopupMeta(null);
  }
});

chrome.windows.onFocusChanged.addListener(async (focusedWindowId) => {
  if (focusedWindowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }

  const popupMeta = await getPopupMeta();
  if (!popupMeta) {
    return;
  }

  if (focusedWindowId === popupMeta.windowId) {
    cancelScheduledAutoClose();
    return;
  }

  if (
    typeof popupMeta.sourceWindowId !== 'number' ||
    focusedWindowId === popupMeta.sourceWindowId
  ) {
    scheduleAutoClose(focusedWindowId);
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const trackedTabs = await getTrackedTabs();
  if (trackedTabs.length === 0) {
    return;
  }

  const activatedTracked = trackedTabs.find((entry) => entry.tabId === activeInfo.tabId);
  if (activatedTracked) {
    cancelScheduledAutoClose();
    if (!activatedTracked.wasVisited) {
      activatedTracked.wasVisited = true;
      activatedTracked.openedAt = Date.now();
      await setTrackedTabs(trackedTabs);
    }
    return;
  }

  const returnedToSourceTab = trackedTabs.some(
    (entry) => entry.wasVisited && entry.sourceTabId === activeInfo.tabId
  );
  if (returnedToSourceTab) {
    scheduleAutoClose(activeInfo.windowId, 140);
  }
});

chrome.tabs.onRemoved.addListener(async (removedTabId) => {
  const timer = autoIdentifyTimers.get(removedTabId);
  if (timer) {
    clearTimeout(timer);
    autoIdentifyTimers.delete(removedTabId);
  }
  await untrackLensTab(removedTabId);
  await unregisterVintedTab(removedTabId);
  await removeLensIdentifySession(removedTabId);
  await removePortalOriginQuery(removedTabId);
  await removeCloseAfterDeleteWatch(removedTabId);
});

async function tryReusePopupWindow(targetUrl, sourceWindowId) {
  const popupMeta = await getPopupMeta();
  if (!popupMeta) {
    return false;
  }

  try {
    const win = await chrome.windows.get(popupMeta.windowId, { populate: true });
    const firstTab = win && Array.isArray(win.tabs) ? win.tabs[0] : null;
    if (!firstTab || typeof firstTab.id !== 'number') {
      await setPopupMeta(null);
      return false;
    }

    await setPopupMeta({
      windowId: popupMeta.windowId,
      sourceWindowId: typeof sourceWindowId === 'number' ? sourceWindowId : popupMeta.sourceWindowId,
      openedAt: Date.now()
    });
    await chrome.tabs.update(firstTab.id, { url: targetUrl, active: true });
    await chrome.windows.update(popupMeta.windowId, { focused: true });
    return firstTab.id;
  } catch {
    await setPopupMeta(null);
    return null;
  }
}

async function openInPopupWindow(targetUrl, settings, sourceWindowId) {
  if (settings.reusePopup) {
    const reusedTabId = await tryReusePopupWindow(targetUrl, sourceWindowId);
    if (typeof reusedTabId === 'number') {
      return reusedTabId;
    }
  }

  let anchorWindow = null;
  try {
    if (typeof sourceWindowId === 'number') {
      anchorWindow = await chrome.windows.get(sourceWindowId);
    }
  } catch {
    anchorWindow = null;
  }

  if (!anchorWindow) {
    try {
      anchorWindow = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    } catch {
      anchorWindow = null;
    }
  }

  const popupWidth = settings.popupWidth || DEFAULT_SETTINGS.popupWidth;
  const baseWidth = anchorWindow && typeof anchorWindow.width === 'number' ? anchorWindow.width : 1280;
  const baseHeight = anchorWindow && typeof anchorWindow.height === 'number' ? anchorWindow.height : 840;
  const baseLeft = anchorWindow && typeof anchorWindow.left === 'number' ? anchorWindow.left : 0;
  const baseTop = anchorWindow && typeof anchorWindow.top === 'number' ? anchorWindow.top : 0;

  const popupHeight = Math.max(600, Math.min(baseHeight - 56, 980));
  const left = Math.round(Math.max(baseLeft + 16, baseLeft + baseWidth - popupWidth - 16));
  const top = Math.round(baseTop + 44);

  const created = await chrome.windows.create({
    url: targetUrl,
    type: 'popup',
    width: popupWidth,
    height: popupHeight,
    left,
    top,
    focused: true
  });

  if (created && typeof created.id === 'number') {
    await setPopupMeta({
      windowId: created.id,
      sourceWindowId: anchorWindow && typeof anchorWindow.id === 'number'
        ? anchorWindow.id
        : sourceWindowId,
      openedAt: Date.now()
    });
    const firstTab = Array.isArray(created.tabs) ? created.tabs[0] : null;
    return firstTab && typeof firstTab.id === 'number' ? firstTab.id : null;
  }
  return null;
}

async function openLookupUrl(targetUrl, options = {}) {
  if (!isValidHttpUrl(targetUrl)) {
    return { ok: false, error: 'Nieprawidłowy adres URL.' };
  }

  cancelScheduledAutoClose();
  if (typeof options.tabId === 'number') {
    await registerVintedTab(options.tabId);
  }

  const settings = await getSettings();
  const mode = options.modeOverride || settings.openMode;
  let openedTabId = null;

  try {
    if (mode === 'popup') {
      openedTabId = await openInPopupWindow(targetUrl, settings, options.windowId);
    } else if (mode === 'tab-background') {
      const createdTab = await chrome.tabs.create({
        url: targetUrl,
        active: false,
        windowId: options.windowId,
        index: typeof options.tabIndex === 'number' ? options.tabIndex + 1 : undefined
      });
      if (createdTab && typeof createdTab.id === 'number') {
        openedTabId = createdTab.id;
        await trackLensTab({
          tabId: createdTab.id,
          sourceTabId: options.tabId,
          sourceWindowId: options.windowId,
          openedAt: Date.now(),
          wasVisited: false
        });
      }
    } else {
      const createdTab = await chrome.tabs.create({
        url: targetUrl,
        active: true,
        windowId: options.windowId,
        index: typeof options.tabIndex === 'number' ? options.tabIndex + 1 : undefined
      });
      if (createdTab && typeof createdTab.id === 'number') {
        openedTabId = createdTab.id;
        await trackLensTab({
          tabId: createdTab.id,
          sourceTabId: options.tabId,
          sourceWindowId: options.windowId,
          openedAt: Date.now(),
          wasVisited: true
        });
      }
    }
    return { ok: true, openedTabId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function openGoogleLens(imageUrl, options = {}) {
  if (!isValidHttpUrl(imageUrl)) {
    return { ok: false, error: 'Nieprawidłowy adres URL zdjęcia.' };
  }
  const settings = await getSettings();
  const cleanBrand = typeof options.hintBrand === 'string' ? options.hintBrand.trim() : '';
  const result = await openLookupUrl(buildLensUrl(imageUrl, settings.lensLanguage, cleanBrand), options);
  if (result.ok && typeof result.openedTabId === 'number' && typeof options.tabId === 'number') {
    await registerLensIdentifySession(result.openedTabId, {
      sourceTabId: options.tabId,
      itemPath: options.itemPath || '',
      hintBrand: cleanBrand
    });
  }
  return result;
}

async function openPortalSearch(portalId, query, options = {}) {
  const portalUrl = buildPortalUrl(portalId, query, options.vintedOrigin);
  if (!portalUrl) {
    return { ok: false, error: 'Nieprawidłowy portal lub puste zapytanie.' };
  }
  const result = await openLookupUrl(portalUrl, options);
  if (result.ok && typeof result.openedTabId === 'number') {
    await registerPortalOriginQuery(result.openedTabId, query);
  }
  return result;
}

async function getRelistDraft() {
  try {
    const data = await chrome.storage.session.get(SESSION_RELIST_DRAFT_KEY);
    const draft = data[SESSION_RELIST_DRAFT_KEY];
    if (draft && Date.now() - (draft.createdAt || 0) <= RELIST_DRAFT_TTL_MS) {
      return draft;
    }
    if (draft) {
      await chrome.storage.session.remove(SESSION_RELIST_DRAFT_KEY);
    }
  } catch {
    // Ignore
  }
  return null;
}

async function saveRelistDraft(draft) {
  try {
    if (!draft) {
      await chrome.storage.session.remove(SESSION_RELIST_DRAFT_KEY);
      return;
    }
    await chrome.storage.session.set({ [SESSION_RELIST_DRAFT_KEY]: draft });
  } catch {
    // Ignore
  }
}

async function fetchRelistPhotoAsDataUrl(imageUrl) {
  if (!isValidHttpUrl(imageUrl)) {
    return { ok: false, error: 'Nieprawidłowy URL zdjęcia.' };
  }
  try {
    const parsed = new URL(imageUrl);
    if (!/(^|\.)vinted\.net$/i.test(parsed.hostname)) {
      return { ok: false, error: 'Nieobsługiwana domena zdjęcia.' };
    }
    const resp = await fetch(imageUrl, { method: 'GET', cache: 'force-cache' });
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const contentType = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    const buffer = await resp.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return {
      ok: true,
      mimeType: contentType || 'image/jpeg',
      dataUrl: `data:${contentType || 'image/jpeg'};base64,${btoa(binary)}`
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleStartRelistItem(draft, vintedOrigin, senderTab) {
  if (!draft || !draft.itemId) {
    return { ok: false, error: 'Brak danych ogłoszenia.' };
  }
  const base =
    vintedOrigin && /^https:\/\/[^/]*vinted\.[a-z.]+$/i.test(vintedOrigin)
      ? vintedOrigin
      : 'https://www.vinted.pl';

  try {
    const createdTab = await chrome.tabs.create({
      url: `${base}/items/new?vh_relist=1`,
      active: true,
      windowId: senderTab ? senderTab.windowId : undefined,
      index: senderTab && typeof senderTab.index === 'number' ? senderTab.index + 1 : undefined
    });

    const fullDraft = Object.assign({}, draft, {
      sourceTabId: senderTab && typeof senderTab.id === 'number' ? senderTab.id : null,
      relistTabId: createdTab && typeof createdTab.id === 'number' ? createdTab.id : null,
      stage: 'filling',
      createdAt: Date.now()
    });
    await saveRelistDraft(fullDraft);
    return { ok: true, tabId: fullDraft.relistTabId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function saveCloseAfterDeleteWatch(tabId, meta) {
  if (typeof tabId !== 'number') return;
  try {
    const data = await chrome.storage.session.get(SESSION_CLOSE_AFTER_DELETE_KEY);
    const map = data[SESSION_CLOSE_AFTER_DELETE_KEY] && typeof data[SESSION_CLOSE_AFTER_DELETE_KEY] === 'object'
      ? data[SESSION_CLOSE_AFTER_DELETE_KEY]
      : {};
    map[String(tabId)] = Object.assign({ createdAt: Date.now(), seenItemPage: false }, meta);
    await chrome.storage.session.set({ [SESSION_CLOSE_AFTER_DELETE_KEY]: map });
  } catch {
    // Ignore
  }
}

async function getCloseAfterDeleteWatch(tabId) {
  if (typeof tabId !== 'number') return null;
  try {
    const data = await chrome.storage.session.get(SESSION_CLOSE_AFTER_DELETE_KEY);
    const map = data[SESSION_CLOSE_AFTER_DELETE_KEY] || {};
    const entry = map[String(tabId)];
    if (entry && Date.now() - (entry.createdAt || 0) <= 5 * 60 * 1000) {
      return entry;
    }
  } catch {
    // Ignore
  }
  return null;
}

async function removeCloseAfterDeleteWatch(tabId) {
  if (typeof tabId !== 'number') return;
  try {
    const data = await chrome.storage.session.get(SESSION_CLOSE_AFTER_DELETE_KEY);
    const map = data[SESSION_CLOSE_AFTER_DELETE_KEY] || {};
    if (Object.prototype.hasOwnProperty.call(map, String(tabId))) {
      delete map[String(tabId)];
      await chrome.storage.session.set({ [SESSION_CLOSE_AFTER_DELETE_KEY]: map });
    }
  } catch {
    // Ignore
  }
}

async function finishCloseAfterDelete(tabId) {
  const watch = await getCloseAfterDeleteWatch(tabId);
  if (!watch || !watch.seenItemPage) {
    return { ok: false };
  }
  await removeCloseAfterDeleteWatch(tabId);

  // Switch back to the original closet tab (if still open) and refresh it so the deleted item disappears
  if (typeof watch.sourceTabId === 'number' && watch.sourceTabId !== tabId) {
    try {
      await chrome.tabs.update(watch.sourceTabId, { active: true });
      await chrome.tabs.reload(watch.sourceTabId);
    } catch {
      // Source tab may have been closed by user
    }
  }

  try {
    await chrome.tabs.remove(tabId);
  } catch {
    // Tab may already be closed
  }
  return { ok: true };
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo || typeof changeInfo.url !== 'string') {
    return;
  }
  const watch = await getCloseAfterDeleteWatch(tabId);
  if (!watch) {
    return;
  }
  const isOnOldItem = changeInfo.url.includes(`/items/${watch.itemId}`);
  if (isOnOldItem) {
    if (!watch.seenItemPage) {
      await saveCloseAfterDeleteWatch(tabId, Object.assign({}, watch, { seenItemPage: true }));
    }
    return;
  }
  if (watch.seenItemPage) {
    await finishCloseAfterDelete(tabId);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !info.srcUrl) {
    return;
  }

  await openGoogleLens(info.srcUrl, {
    tabId: tab ? tab.id : undefined,
    windowId: tab ? tab.windowId : undefined,
    tabIndex: tab ? tab.index : undefined
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (message.type === 'OPEN_GOOGLE_LENS') {
    openGoogleLens(message.imageUrl, {
      modeOverride: message.modeOverride,
      itemPath: message.itemPath,
      hintBrand: message.hintBrand,
      tabId: sender && sender.tab ? sender.tab.id : undefined,
      windowId: sender && sender.tab ? sender.tab.windowId : undefined,
      tabIndex: sender && sender.tab ? sender.tab.index : undefined
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'GET_LENS_IDENTIFY_SESSION') {
    getLensIdentifySession(sender && sender.tab ? sender.tab.id : undefined)
      .then((session) => sendResponse({ ok: true, session }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'GET_CACHED_LENS_NAME') {
    getCachedLensName(message.itemPath)
      .then((cached) => sendResponse({ ok: true, cached }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'AUTO_IDENTIFY_WITH_LENS') {
    handleAutoIdentifyWithLens(
      message.imageUrl,
      message.itemPath,
      sender && sender.tab ? sender.tab.id : undefined,
      sender && sender.tab ? sender.tab.windowId : undefined,
      Boolean(message.force),
      message.hintBrand || ''
    )
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'REPORT_LENS_IDENTIFICATION') {
    handleReportLensIdentification(
      sender && sender.tab ? sender.tab.id : undefined,
      message.bestName,
      message.suggestions
    )
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'OPEN_PORTAL_SEARCH') {
    openPortalSearch(message.portalId, message.query, {
      modeOverride: message.modeOverride,
      vintedOrigin: message.vintedOrigin,
      tabId: sender && sender.tab ? sender.tab.id : undefined,
      windowId: sender && sender.tab ? sender.tab.windowId : undefined,
      tabIndex: sender && sender.tab ? sender.tab.index : undefined
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'FETCH_PRICE_ESTIMATES') {
    handleFetchPriceEstimates(
      message.query,
      message.portalIds,
      Boolean(message.force),
      sender && sender.tab ? sender.tab.id : undefined
    )
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'REPORT_PORTAL_PRICES') {
    handleReportPortalPrices(
      message.portalId,
      message.query,
      message.prices,
      sender && sender.tab ? sender.tab.id : undefined
    )
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'START_RELIST_ITEM') {
    handleStartRelistItem(message.draft, message.vintedOrigin, sender ? sender.tab : null)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'GET_RELIST_DRAFT') {
    getRelistDraft()
      .then((draft) => {
        const senderTabId = sender && sender.tab ? sender.tab.id : null;
        sendResponse({ ok: true, draft, senderTabId });
      })
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'UPDATE_RELIST_DRAFT') {
    getRelistDraft()
      .then(async (existing) => {
        if (!existing) {
          sendResponse({ ok: false });
          return;
        }
        const updated = Object.assign({}, existing, message.patch || {});
        await saveRelistDraft(updated);
        sendResponse({ ok: true, draft: updated });
      })
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'CLEAR_RELIST_DRAFT') {
    saveRelistDraft(null)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'FETCH_RELIST_PHOTO') {
    fetchRelistPhotoAsDataUrl(message.imageUrl)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'WATCH_CLOSE_AFTER_DELETE') {
    const tabId = sender && sender.tab ? sender.tab.id : undefined;
    saveCloseAfterDeleteWatch(tabId, {
      itemId: String(message.itemId || ''),
      sourceTabId: typeof message.sourceTabId === 'number' ? message.sourceTabId : null,
      seenItemPage: Boolean(message.seenItemPage)
    })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'ARM_CLOSE_AFTER_DELETE') {
    const tabId = sender && sender.tab ? sender.tab.id : undefined;
    getCloseAfterDeleteWatch(tabId)
      .then(async (watch) => {
        if (watch && String(watch.itemId) === String(message.itemId || '')) {
          await saveCloseAfterDeleteWatch(tabId, Object.assign({}, watch, { seenItemPage: true }));
          sendResponse({ ok: true, armed: true });
        } else {
          sendResponse({ ok: true, armed: false });
        }
      })
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'CLOSE_TAB_AFTER_DELETE') {
    finishCloseAfterDelete(sender && sender.tab ? sender.tab.id : undefined)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'OPEN_OLD_ITEM_FOR_DELETE') {
    if (!isValidHttpUrl(message.url)) {
      sendResponse({ ok: false });
      return false;
    }
    chrome.tabs
      .create({
        url: message.url,
        active: true,
        windowId: sender && sender.tab ? sender.tab.windowId : undefined,
        index: sender && sender.tab && typeof sender.tab.index === 'number'
          ? sender.tab.index + 1
          : undefined
      })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'VINTED_RETURNED') {
    if (sender && sender.tab && typeof sender.tab.id === 'number') {
      registerVintedTab(sender.tab.id).catch(() => {});
    }
    const senderWindowId = sender && sender.tab ? sender.tab.windowId : undefined;
    scheduleAutoClose(senderWindowId);
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
