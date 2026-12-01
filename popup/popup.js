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
    accordions: Array.from(document.querySelectorAll('details.accordion[data-group="settings"]')),
    status: document.getElementById('status')
  };

  let statusTimer = null;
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
    });
  });

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    render(normalizeSettings(stored));
  });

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
