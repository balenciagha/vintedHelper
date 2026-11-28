importScripts('shared.js');

const {
  DEFAULT_SETTINGS,
  VINTED_URL_PATTERNS,
  normalizeSettings,
  buildLensUrl,
  buildPortalUrl,
  isValidHttpUrl
} = self.VintedLensShared;

const CONTEXT_MENU_ID = 'vinted-lens-search-image';
const SESSION_POPUP_KEY = 'vintedLensPopupMeta';
const SESSION_TABS_KEY = 'vintedLensTrackedTabs';
const CREATION_GRACE_MS = 550;
const RETURN_CLOSE_DELAY_MS = 220;

let pendingAutoCloseTimer = null;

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
    // Ignore session storage errors on restricted environments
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
    // Ignore session storage errors on restricted environments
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

  // 1. Close popup window if it's open and past the creation grace period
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

  // 2. Close any tracked Lens tabs that the user has already viewed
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

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: 'Szukaj w Google Lens',
        contexts: ['image'],
        documentUrlPatterns: [...VINTED_URL_PATTERNS]
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.sync.get(null);
  const normalized = normalizeSettings(existing);
  await chrome.storage.sync.set(normalized);
  setupContextMenu();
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

  // If the user switched back to the originating Vinted tab, close visited Lens tabs
  const returnedToSourceTab = trackedTabs.some(
    (entry) => entry.wasVisited && entry.sourceTabId === activeInfo.tabId
  );
  if (returnedToSourceTab) {
    scheduleAutoClose(activeInfo.windowId, 140);
  }
});

chrome.tabs.onRemoved.addListener(async (removedTabId) => {
  await untrackLensTab(removedTabId);
});

async function tryReusePopupWindow(lensUrl, sourceWindowId) {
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
    await chrome.tabs.update(firstTab.id, { url: lensUrl, active: true });
    await chrome.windows.update(popupMeta.windowId, { focused: true });
    return true;
  } catch {
    await setPopupMeta(null);
    return false;
  }
}

async function openInPopupWindow(lensUrl, settings, sourceWindowId) {
  if (settings.reusePopup) {
    const reused = await tryReusePopupWindow(lensUrl, sourceWindowId);
    if (reused) {
      return;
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
    url: lensUrl,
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
  }
}

async function openLookupUrl(targetUrl, options = {}) {
  if (!isValidHttpUrl(targetUrl)) {
    return { ok: false, error: 'Nieprawidłowy adres URL.' };
  }

  cancelScheduledAutoClose();

  const settings = await getSettings();
  const mode = options.modeOverride || settings.openMode;

  try {
    if (mode === 'popup') {
      await openInPopupWindow(targetUrl, settings, options.windowId);
    } else if (mode === 'tab-background') {
      const createdTab = await chrome.tabs.create({
        url: targetUrl,
        active: false,
        windowId: options.windowId,
        index: typeof options.tabIndex === 'number' ? options.tabIndex + 1 : undefined
      });
      if (createdTab && typeof createdTab.id === 'number') {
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
        await trackLensTab({
          tabId: createdTab.id,
          sourceTabId: options.tabId,
          sourceWindowId: options.windowId,
          openedAt: Date.now(),
          wasVisited: true
        });
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function openGoogleLens(imageUrl, options = {}) {
  if (!isValidHttpUrl(imageUrl)) {
    return { ok: false, error: 'Nieprawidłowy adres URL zdjęcia.' };
  }
  return openLookupUrl(buildLensUrl(imageUrl), options);
}

async function openPortalSearch(portalId, query, options = {}) {
  const portalUrl = buildPortalUrl(portalId, query);
  if (!portalUrl) {
    return { ok: false, error: 'Nieprawidłowy portal lub puste zapytanie.' };
  }
  return openLookupUrl(portalUrl, options);
}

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
      tabId: sender && sender.tab ? sender.tab.id : undefined,
      windowId: sender && sender.tab ? sender.tab.windowId : undefined,
      tabIndex: sender && sender.tab ? sender.tab.index : undefined
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));

    return true;
  }

  if (message.type === 'OPEN_PORTAL_SEARCH') {
    openPortalSearch(message.portalId, message.query, {
      modeOverride: message.modeOverride,
      tabId: sender && sender.tab ? sender.tab.id : undefined,
      windowId: sender && sender.tab ? sender.tab.windowId : undefined,
      tabIndex: sender && sender.tab ? sender.tab.index : undefined
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));

    return true;
  }

  if (message.type === 'VINTED_RETURNED') {
    const senderWindowId = sender && sender.tab ? sender.tab.windowId : undefined;
    scheduleAutoClose(senderWindowId);
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
