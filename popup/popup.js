(function initPopup() {
  const { DEFAULT_SETTINGS, normalizeSettings } = window.VintedLensShared;

  const els = {
    enabled: document.getElementById('enabled'),
    settingsBody: document.getElementById('settings-body'),
    openModes: Array.from(document.querySelectorAll('input[name="openMode"]')),
    popupOptions: document.getElementById('popup-options'),
    popupWidth: document.getElementById('popupWidth'),
    reusePopup: document.getElementById('reusePopup'),
    autoCloseOnReturn: document.getElementById('autoCloseOnReturn'),
    showOnFeed: document.getElementById('showOnFeed'),
    showOnGallery: document.getElementById('showOnGallery'),
    buttonVisibility: document.getElementById('buttonVisibility'),
    status: document.getElementById('status')
  };

  let statusTimer = null;

  function showSavedStatus() {
    els.status.textContent = 'Zapisano ustawienia';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      els.status.textContent = '';
    }, 1400);
  }

  function updateVisibilityStates(settings) {
    els.settingsBody.classList.toggle('is-disabled', !settings.enabled);
    els.popupOptions.classList.toggle('is-hidden', settings.openMode !== 'popup');
  }

  function render(settings) {
    els.enabled.checked = settings.enabled;
    for (const radio of els.openModes) {
      radio.checked = radio.value === settings.openMode;
    }
    els.popupWidth.value = String(settings.popupWidth);
    els.reusePopup.checked = settings.reusePopup;
    els.autoCloseOnReturn.checked = settings.autoCloseOnReturn;
    els.showOnFeed.checked = settings.showOnFeed;
    els.showOnGallery.checked = settings.showOnGallery;
    els.buttonVisibility.value = settings.buttonVisibility;
    updateVisibilityStates(settings);
  }

  function readFormState() {
    const selectedMode = els.openModes.find((r) => r.checked);
    return normalizeSettings({
      enabled: els.enabled.checked,
      openMode: selectedMode ? selectedMode.value : DEFAULT_SETTINGS.openMode,
      popupWidth: Number(els.popupWidth.value),
      reusePopup: els.reusePopup.checked,
      autoCloseOnReturn: els.autoCloseOnReturn.checked,
      showOnFeed: els.showOnFeed.checked,
      showOnGallery: els.showOnGallery.checked,
      buttonVisibility: els.buttonVisibility.value
    });
  }

  function save() {
    const next = readFormState();
    updateVisibilityStates(next);
    chrome.storage.sync.set(next, () => {
      showSavedStatus();
    });
  }

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    render(normalizeSettings(stored));
  });

  els.enabled.addEventListener('change', save);
  els.openModes.forEach((radio) => radio.addEventListener('change', save));
  els.popupWidth.addEventListener('change', save);
  els.reusePopup.addEventListener('change', save);
  els.autoCloseOnReturn.addEventListener('change', save);
  els.showOnFeed.addEventListener('change', save);
  els.showOnGallery.addEventListener('change', save);
  els.buttonVisibility.addEventListener('change', save);
})();
