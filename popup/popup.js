(function initPopup() {
  const { PRICE_PORTALS, DEFAULT_SETTINGS, normalizeSettings } = window.VintedLensShared;

  const els = {
    enabled: document.getElementById('enabled'),
    vintedDarkMode: document.getElementById('vintedDarkMode'),
    settingsBody: document.getElementById('settings-body'),
    openModes: Array.from(document.querySelectorAll('input[name="openMode"]')),
    popupOptions: document.getElementById('popup-options'),
    popupWidth: document.getElementById('popupWidth'),
    reusePopup: document.getElementById('reusePopup'),
    autoCloseOnReturn: document.getElementById('autoCloseOnReturn'),
    lensLanguage: document.getElementById('lensLanguage'),
    showOnFeed: document.getElementById('showOnFeed'),
    showOnGallery: document.getElementById('showOnGallery'),
    buttonVisibility: document.getElementById('buttonVisibility'),
    showPriceBar: document.getElementById('showPriceBar'),
    showRelistButton: document.getElementById('showRelistButton'),
    autoIdentifyRow: document.getElementById('auto-identify-row'),
    autoIdentifyWithLens: document.getElementById('autoIdentifyWithLens'),
    autoFetchRow: document.getElementById('auto-fetch-row'),
    autoFetchPrices: document.getElementById('autoFetchPrices'),
    portalSection: document.getElementById('portal-section'),
    portalChipsPrimary: document.getElementById('portal-chips-primary'),
    portalChipsSecondary: document.getElementById('portal-chips-secondary'),
    badgePortals: document.getElementById('badge-portals'),
    badgeMode: document.getElementById('badge-mode'),
    badgeLang: document.getElementById('badge-lang'),
    badgeRelist: document.getElementById('badge-relist'),
    badgeInbox: document.getElementById('badge-inbox'),
    accordionInbox: document.getElementById('accordion-inbox'),
    inboxReadAllBtn: document.getElementById('inboxReadAllBtn'),
    inboxReadAllIcon: document.getElementById('inboxReadAllIcon'),
    inboxReadAllLabel: document.getElementById('inboxReadAllLabel'),
    inboxReadAllState: document.getElementById('inboxReadAllState'),
    inboxProgress: document.getElementById('inboxProgress'),
    inboxProgressTrack: document.getElementById('inboxProgressTrack'),
    inboxProgressBar: document.getElementById('inboxProgressBar'),
    inboxStats: document.getElementById('inboxStats'),
    inboxStatRead: document.getElementById('inboxStatRead'),
    inboxStatRemainingWrap: document.getElementById('inboxStatRemainingWrap'),
    inboxStatRemaining: document.getElementById('inboxStatRemaining'),
    inboxStatTime: document.getElementById('inboxStatTime'),
    accordions: Array.from(document.querySelectorAll('details.accordion[data-group="settings"]')),
    status: document.getElementById('status')
  };

  let statusTimer = null;
  let inboxPollTimer = null;
  let activeTabId = null;
  const portalCheckboxes = new Map();

  function buildPortalChips() {
    els.portalChipsPrimary.innerHTML = '';
    els.portalChipsSecondary.innerHTML = '';
    for (const portal of PRICE_PORTALS) {
      const label = document.createElement('label');
      label.className = 'portal-chip';
      label.title = portal.title;

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.portalId = portal.id;
      input.addEventListener('change', save);

      const icon = document.createElement('span');
      icon.className = 'portal-chip__icon';
      icon.innerHTML = portal.iconSvg || '';

      const text = document.createElement('span');
      text.textContent = portal.label;

      label.appendChild(input);
      label.appendChild(icon);
      label.appendChild(text);

      const targetContainer = portal.supportsBackgroundFetch
        ? els.portalChipsPrimary
        : els.portalChipsSecondary;
      targetContainer.appendChild(label);
      portalCheckboxes.set(portal.id, input);
    }
  }

  function showSavedStatus() {
    els.status.textContent = 'Zapisano ustawienia';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      els.status.textContent = '';
    }, 1400);
  }

  function updateCategoryBadges(settings) {
    if (els.badgePortals) {
      if (!settings.showPriceBar) {
        els.badgePortals.textContent = 'Wył.';
      } else {
        const activeCount = PRICE_PORTALS.filter((p) => settings.enabledPortals[p.id] !== false).length;
        els.badgePortals.textContent = `${activeCount}/${PRICE_PORTALS.length}`;
      }
    }
    if (els.badgeMode) {
      const modeMap = {
        popup: 'Popup',
        'tab-active': 'Karta',
        'tab-background': 'W tle'
      };
      els.badgeMode.textContent = modeMap[settings.openMode] || 'Popup';
    }
    if (els.badgeLang) {
      const langMap = {
        en: 'EN / US',
        pl: 'PL',
        auto: 'Auto'
      };
      els.badgeLang.textContent = langMap[settings.lensLanguage] || 'EN / US';
    }
    if (els.badgeRelist) {
      els.badgeRelist.textContent = settings.showRelistButton ? 'Wł.' : 'Wył.';
    }
  }

  function updateVisibilityStates(settings) {
    document.body.classList.toggle('is-dark', Boolean(settings.vintedDarkMode));
    els.settingsBody.classList.toggle('is-disabled', !settings.enabled);
    els.popupOptions.classList.toggle('is-hidden', settings.openMode !== 'popup');
    els.portalSection.classList.toggle('is-hidden', !settings.showPriceBar);
    els.autoIdentifyRow.style.display = settings.showPriceBar ? '' : 'none';
    els.autoFetchRow.style.display = settings.showPriceBar ? '' : 'none';
    updateCategoryBadges(settings);
  }

  function render(settings) {
    els.enabled.checked = settings.enabled;
    els.vintedDarkMode.checked = settings.vintedDarkMode;
    for (const radio of els.openModes) {
      radio.checked = radio.value === settings.openMode;
    }
    els.popupWidth.value = String(settings.popupWidth);
    els.reusePopup.checked = settings.reusePopup;
    els.autoCloseOnReturn.checked = settings.autoCloseOnReturn;
    els.lensLanguage.value = settings.lensLanguage;
    els.showOnFeed.checked = settings.showOnFeed;
    els.showOnGallery.checked = settings.showOnGallery;
    els.buttonVisibility.value = settings.buttonVisibility;
    els.showPriceBar.checked = settings.showPriceBar;
    els.showRelistButton.checked = settings.showRelistButton;
    els.autoIdentifyWithLens.checked = settings.autoIdentifyWithLens;
    els.autoFetchPrices.checked = settings.autoFetchPrices;

    for (const [portalId, checkbox] of portalCheckboxes.entries()) {
      checkbox.checked = settings.enabledPortals[portalId] !== false;
    }

    updateVisibilityStates(settings);
  }

  function readFormState() {
    const selectedMode = els.openModes.find((r) => r.checked);
    const enabledPortals = {};
    for (const [portalId, checkbox] of portalCheckboxes.entries()) {
      enabledPortals[portalId] = checkbox.checked;
    }

    return normalizeSettings({
      enabled: els.enabled.checked,
      vintedDarkMode: els.vintedDarkMode.checked,
      openMode: selectedMode ? selectedMode.value : DEFAULT_SETTINGS.openMode,
      popupWidth: Number(els.popupWidth.value),
      reusePopup: els.reusePopup.checked,
      autoCloseOnReturn: els.autoCloseOnReturn.checked,
      lensLanguage: els.lensLanguage.value,
      showOnFeed: els.showOnFeed.checked,
      showOnGallery: els.showOnGallery.checked,
      buttonVisibility: els.buttonVisibility.value,
      showPriceBar: els.showPriceBar.checked,
      showRelistButton: els.showRelistButton.checked,
      autoIdentifyWithLens: els.autoIdentifyWithLens.checked,
      autoFetchPrices: els.autoFetchPrices.checked,
      enabledPortals
    });
  }

  function save() {
    const next = readFormState();
    updateVisibilityStates(next);
    chrome.storage.sync.set(next, () => {
      showSavedStatus();
      refreshInboxStatus();
    });
  }

  function stopInboxPolling() {
    if (inboxPollTimer) {
      clearInterval(inboxPollTimer);
      inboxPollTimer = null;
    }
  }

  function startInboxPolling() {
    if (inboxPollTimer) return;
    inboxPollTimer = setInterval(refreshInboxStatus, 450);
  }

  const ICON_DOUBLE_CHECK =
    '<svg viewBox="0 0 20 20" width="15" height="15"><path d="M1.8 10.5 5.2 14l6.8-7.2M7.6 14l1.1 1.1 8.5-9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_STOP =
    '<svg viewBox="0 0 20 20" width="14" height="14"><rect x="5" y="5" width="10" height="10" rx="2.2" fill="currentColor"/></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 20 20" width="15" height="15"><path d="M4.2 10.4 8.2 14.3 15.8 6.3" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function renderInboxStats(state) {
    if (!els.inboxProgress) return;
    const showStats = Boolean(state.running || state.done);
    els.inboxProgress.classList.toggle('is-hidden', !showStats);
    if (!showStats) return;

    const clicked = typeof state.clicked === 'number' ? state.clicked : 0;
    const hasRemaining = typeof state.remaining === 'number' && state.remaining >= 0;

    els.inboxStatRead.textContent = String(clicked);
    els.inboxStatTime.textContent = state.elapsed || '0:00';
    els.inboxStatRemainingWrap.classList.toggle('is-hidden', !hasRemaining);
    els.inboxStats.classList.toggle('is-two-col', !hasRemaining);

    if (hasRemaining) {
      els.inboxStatRemaining.textContent = String(state.remaining);
      const total = clicked + state.remaining;
      const pct = total > 0 ? Math.min(100, Math.round((clicked / total) * 100)) : 100;
      els.inboxProgressTrack.classList.remove('is-hidden');
      els.inboxProgressBar.style.width = `${pct}%`;
    } else {
      els.inboxProgressTrack.classList.add('is-hidden');
    }
  }

  function renderInboxStatus(info) {
    if (!els.inboxReadAllBtn || !els.inboxReadAllLabel || !els.inboxReadAllState) {
      return;
    }

    const isInbox = Boolean(info && info.isInbox);
    const isEnabled = Boolean(info && info.enabled);
    const state = (info && info.state) || {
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

    els.inboxReadAllBtn.classList.toggle('is-running', Boolean(state.running));
    els.inboxReadAllBtn.classList.toggle('is-done', Boolean(state.done && !state.running));
    renderInboxStats(state);

    if (state.running) {
      els.inboxReadAllBtn.disabled = Boolean(state.stopping);
      if (els.inboxReadAllIcon) els.inboxReadAllIcon.innerHTML = ICON_STOP;
      els.inboxReadAllLabel.textContent = state.stopping ? 'Zatrzymywanie...' : 'Zatrzymaj';
      els.inboxReadAllState.textContent =
        state.phase === 'scroll'
          ? 'Przewijanie listy wiadomości...'
          : 'Trwa odczytywanie wiadomości...';
      els.inboxReadAllState.classList.add('is-ready');
      if (els.badgeInbox) els.badgeInbox.textContent = 'Działa...';
      startInboxPolling();
      return;
    }

    stopInboxPolling();

    if (!isInbox) {
      els.inboxReadAllBtn.disabled = true;
      if (els.inboxReadAllIcon) els.inboxReadAllIcon.innerHTML = ICON_DOUBLE_CHECK;
      els.inboxReadAllLabel.textContent = 'Odczytaj wszystkie';
      els.inboxReadAllState.textContent = 'Nie jesteś teraz na stronie swoich wiadomości na Vinted.';
      els.inboxReadAllState.classList.remove('is-ready');
      if (els.badgeInbox) els.badgeInbox.textContent = 'Skrzynka';
      return;
    }

    if (!isEnabled) {
      els.inboxReadAllBtn.disabled = true;
      if (els.inboxReadAllIcon) els.inboxReadAllIcon.innerHTML = ICON_DOUBLE_CHECK;
      els.inboxReadAllLabel.textContent = 'Odczytaj wszystkie';
      els.inboxReadAllState.textContent = 'Włącz wtyczkę u góry popupu, aby użyć tej funkcji.';
      els.inboxReadAllState.classList.remove('is-ready');
      if (els.badgeInbox) els.badgeInbox.textContent = 'Wył.';
      return;
    }

    els.inboxReadAllBtn.disabled = false;
    if (state.done) {
      if (els.inboxReadAllIcon) els.inboxReadAllIcon.innerHTML = ICON_CHECK;
      els.inboxReadAllLabel.textContent = state.aborted ? 'Zatrzymano' : 'Gotowe';
      if (state.aborted) {
        els.inboxReadAllState.textContent = 'Zatrzymano odczytywanie wiadomości.';
      } else if (state.allCleared) {
        els.inboxReadAllState.textContent = 'Wszystkie wiadomości zostały odczytane.';
      } else if (state.clicked > 0) {
        els.inboxReadAllState.textContent = 'Zakończono sprawdzanie skrzynki.';
      } else {
        els.inboxReadAllState.textContent = 'Brak nieodczytanych wiadomości.';
      }
    } else {
      if (els.inboxReadAllIcon) els.inboxReadAllIcon.innerHTML = ICON_DOUBLE_CHECK;
      els.inboxReadAllLabel.textContent = 'Odczytaj wszystkie';
      els.inboxReadAllState.textContent = 'Wykryto stronę wiadomości Vinted. Możesz uruchomić odczytywanie.';
    }
    els.inboxReadAllState.classList.add('is-ready');
    if (els.badgeInbox) els.badgeInbox.textContent = 'Na /inbox';
  }

  function refreshInboxStatus() {
    if (!chrome.tabs || !chrome.tabs.query) {
      renderInboxStatus({ isInbox: false, enabled: false });
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        activeTabId = null;
        renderInboxStatus({ isInbox: false, enabled: false });
        return;
      }

      activeTabId = tab.id;
      chrome.tabs.sendMessage(tab.id, { type: 'INBOX_READ_ALL_STATUS' }, (resp) => {
        if (chrome.runtime.lastError || !resp || !resp.ok) {
          renderInboxStatus({ isInbox: false, enabled: false });
          return;
        }
        renderInboxStatus(resp);
      });
    });
  }

  function handleInboxReadAllButtonClick() {
    if (typeof activeTabId !== 'number') {
      refreshInboxStatus();
      return;
    }

    chrome.tabs.sendMessage(activeTabId, { type: 'INBOX_READ_ALL_TRIGGER' }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        renderInboxStatus({ isInbox: false, enabled: false });
        return;
      }

      if (!resp.ok && resp.reason === 'not_inbox') {
        renderInboxStatus({ isInbox: false, enabled: true, state: resp.state });
        return;
      }

      renderInboxStatus({ isInbox: true, enabled: true, state: resp.state });
      startInboxPolling();
    });
  }

  buildPortalChips();

  // Keep only one accordion category open at a time so the popup stays compact
  els.accordions.forEach((details) => {
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      els.accordions.forEach((other) => {
        if (other !== details && other.open) {
          other.open = false;
        }
      });
      if (details === els.accordionInbox) {
        refreshInboxStatus();
      }
    });
  });

  if (els.inboxReadAllBtn) {
    els.inboxReadAllBtn.addEventListener('click', handleInboxReadAllButtonClick);
  }

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    render(normalizeSettings(stored));
    refreshInboxStatus();
  });

  window.addEventListener('unload', stopInboxPolling);

  els.enabled.addEventListener('change', save);
  els.vintedDarkMode.addEventListener('change', save);
  els.openModes.forEach((radio) => radio.addEventListener('change', save));
  els.popupWidth.addEventListener('change', save);
  els.reusePopup.addEventListener('change', save);
  els.autoCloseOnReturn.addEventListener('change', save);
  els.lensLanguage.addEventListener('change', save);
  els.showOnFeed.addEventListener('change', save);
  els.showOnGallery.addEventListener('change', save);
  els.buttonVisibility.addEventListener('change', save);
  els.showPriceBar.addEventListener('change', save);
  els.showRelistButton.addEventListener('change', save);
  els.autoIdentifyWithLens.addEventListener('change', save);
  els.autoFetchPrices.addEventListener('change', save);
})();
