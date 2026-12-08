(function initShared(root) {
  const PRICE_PORTALS = Object.freeze([
    Object.freeze({
      id: 'vinted',
      label: 'Vinted',
      title: 'Sprawdź podobne oferty i ceny na Vinted',
      accent: 'vinted',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#007782"/><path d="M5.7 5.8 9.2 14.3c.3.7 1.3.7 1.6 0l3.5-8.5" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      buildUrl: (q, origin) => {
        const base = origin && /^https:\/\/[^/]*vinted\.[a-z.]+$/i.test(origin)
          ? origin
          : 'https://www.vinted.pl';
        return `${base}/catalog?search_text=${encodeURIComponent(q)}&vh_cmp=1`;
      }
    }),
    Object.freeze({
      id: 'ebaySold',
      label: 'eBay Sold',
      title: 'Sprawdź sprzedane oferty na eBay (realne ceny)',
      accent: 'ebay-sold',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#15803d"/><path d="M5.5 10.4 8.4 13.3 14.7 7" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      buildUrl: (q) =>
        `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&LH_Sold=1&LH_Complete=1`
    }),
    Object.freeze({
      id: 'ebay',
      label: 'eBay',
      title: 'Sprawdź aktywne oferty na eBay',
      accent: 'ebay',
      supportsBackgroundFetch: true,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#ffffff" stroke="#d5e2f7"/><circle cx="6.2" cy="7.2" r="2.3" fill="#e53238"/><circle cx="13.8" cy="7.2" r="2.3" fill="#0064d2"/><circle cx="6.2" cy="13.2" r="2.3" fill="#f5af02"/><circle cx="13.8" cy="13.2" r="2.3" fill="#86b817"/></svg>',
      buildUrl: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'grailed',
      label: 'Grailed',
      title: 'Sprawdź oferty na Grailed',
      accent: 'grailed',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#111111"/><text x="10" y="14.2" text-anchor="middle" fill="#ffffff" font-family="V-Inter,Inter,Helvetica Neue,Arial,sans-serif" font-size="12.5" font-weight="800">G</text></svg>',
      buildUrl: (q) => `https://www.grailed.com/shop?query=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'depop',
      label: 'Depop',
      title: 'Sprawdź oferty na Depop',
      accent: 'depop',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#ff2300"/><text x="10" y="14.4" text-anchor="middle" fill="#ffffff" font-family="V-Inter,Inter,Helvetica Neue,Arial,sans-serif" font-size="13" font-weight="800">d</text></svg>',
      buildUrl: (q) => `https://www.depop.com/search/?q=${encodeURIComponent(q)}`
    }),
    Object.freeze({
      id: 'vestiaire',
      label: 'Vestiaire',
      title: 'Sprawdź oferty na Vestiaire Collective',
      accent: 'vestiaire',
      supportsBackgroundFetch: false,
      iconSvg:
        '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#d97706"/><text x="10" y="14.2" text-anchor="middle" fill="#ffffff" font-family="Georgia,serif" font-size="12.5" font-weight="700">V</text></svg>',
      buildUrl: (q) => `https://www.vestiairecollective.com/search/?q=${encodeURIComponent(q)}`
    })
  ]);

  const DEFAULT_ENABLED_PORTALS = Object.freeze(
    PRICE_PORTALS.reduce((acc, portal) => {
      acc[portal.id] = true;
      return acc;
    }, {})
  );

  function getDefaultUiLanguage() {
    try {
      const navLang = (typeof navigator !== 'undefined' && navigator.language) || '';
      return /^pl\b/i.test(navLang) ? 'pl' : 'en';
    } catch {
      return 'pl';
    }
  }

  const I18N = Object.freeze({
    pl: Object.freeze({
      // Context menu
      contextMenuSearchLens: 'Szukaj w Google Lens',

      // Portal titles
      portal_vinted: 'Sprawdź podobne oferty i ceny na Vinted',
      portal_ebaySold: 'Sprawdź sprzedane oferty na eBay (realne ceny)',
      portal_ebay: 'Sprawdź aktywne oferty na eBay',
      portal_grailed: 'Sprawdź oferty na Grailed',
      portal_depop: 'Sprawdź oferty na Depop',
      portal_vestiaire: 'Sprawdź oferty na Vestiaire Collective',

      // Popup UI
      popupSubtitle: 'Lens + porównywarka cen',
      masterToggleTitle: 'Włącz lub wyłącz wtyczkę na Vinted',
      langSwitchTitle: 'Zmień język interfejsu (Polski / English)',
      darkModeLabel: 'Dark Mode na Vinted',
      darkModeHint: 'Ciemny motyw (oryginalne kolory zdjęć)',
      catPriceTitle: 'Porównywarka cen',
      showPriceBarLabel: 'Pasek z portalami cenowymi',
      showPriceBarHint: 'Vinted, eBay Sold, eBay, Grailed, Depop, Vestiaire',
      autoIdentifyLabel: 'Auto-rozpoznawanie nazwy z Lens',
      autoIdentifyHint: 'Po wejściu w ofertę od razu czyta nazwę ze zdjęcia',
      autoFetchLabel: 'Automatyczne średnie ceny (PLN)',
      autoFetchHint: 'Pobiera średnią w PLN z eBay / eBay Sold w tle',
      portalNoteHtml:
        '<strong>Wskazówka:</strong> Najlepiej działają <strong>Vinted</strong>, <strong>eBay</strong> oraz <strong>eBay Sold</strong>. Dają najwięcej trafień i automatycznie liczą średnie ceny w PLN.',
      badgeOn: 'Wł.',
      badgeOff: 'Wył.',
      catWindowsTitle: 'Otwieranie okien i kart',
      badgeModePopup: 'Popup',
      badgeModeTab: 'Karta',
      badgeModeBg: 'W tle',
      modePopupLabel: 'Okno popup obok Vinted',
      modePopupHint: 'Mniejsze okno z boku, więc nie tracisz ogłoszenia',
      modeTabActiveLabel: 'Nowa aktywna karta',
      modeTabActiveHint: 'Od razu przełącza na wyniki',
      modeTabBgLabel: 'Nowa karta w tle',
      modeTabBgHint: 'Otwiera w tle, gdy przeglądasz dalej Vinted',
      popupWidthLabel: 'Szerokość okna popup',
      popupWidthCompact: 'Kompaktowe (460 px)',
      popupWidthMedium: 'Średnie (560 px)',
      popupWidthWide: 'Szerokie (700 px)',
      reusePopupLabel: 'Używaj tego samego okna',
      reusePopupHint: 'Kolejne kliknięcia odświeżają już otwarte okno',
      autoCloseLabel: 'Zamykaj po powrocie na Vinted',
      autoCloseHint: 'Zamyka okno lub kartę po powrocie na Vinted',
      catLensTitle: 'Google Lens i zdjęcia',
      lensLangLabel: 'Język wyników Lens',
      lensLangEn: 'Angielski (EN / US)',
      lensLangPl: 'Polski (PL)',
      lensLangAuto: 'Domyślny przeglądarki',
      showOnFeedLabel: 'Lista ogłoszeń i wyszukiwanie',
      showOnFeedHint: 'Ikona na miniaturach w katalogu',
      showOnGalleryLabel: 'Galeria przedmiotu',
      showOnGalleryHint: 'Ikona na każdym zdjęciu na stronie oferty',
      buttonVisibilityLabel: 'Widoczność ikony',
      visSubtle: 'Zawsze widoczna',
      visHover: 'Tylko po najechaniu',
      catRelistTitle: 'Sprzedaż i szafa',
      relistToggleLabel: 'Przycisk „Wystaw ponownie”',
      relistToggleHint: 'W mojej szafie i na stronie własnych ogłoszeń (kopiuje zdjęcia, tytuł, opis i cenę)',
      catInboxTitle: 'Wiadomości',
      badgeInboxDefault: 'Skrzynka',
      badgeInboxRunning: 'Działa...',
      badgeInboxOnInbox: 'Na /inbox',
      inboxNoticeHtml:
        '<strong>Uwaga:</strong> Aby ta funkcja zadziałała, musisz mieć otwartą stronę swoich wiadomości na Vinted (<code>/inbox</code>). Na innej stronie przycisk nie będzie działać. Jeśli jakaś wiadomość nie zostanie odczytana automatycznie, trzeba ją otworzyć ręcznie.',
      inboxBtnStart: 'Odczytaj wszystkie',
      inboxBtnStop: 'Zatrzymaj',
      inboxBtnStopping: 'Zatrzymywanie...',
      inboxBtnStopped: 'Zatrzymano',
      inboxBtnDone: 'Gotowe',
      inboxStatRead: 'Odczytano',
      inboxStatRemaining: 'Pozostało',
      inboxStatTime: 'Czas',
      inboxStateChecking: 'Sprawdzanie aktywnej karty...',
      inboxStateScrolling: 'Przewijanie listy wiadomości...',
      inboxStateReading: 'Trwa odczytywanie wiadomości...',
      inboxStateNotInbox: 'Nie jesteś teraz na stronie swoich wiadomości na Vinted.',
      inboxStateDisabled: 'Włącz wtyczkę u góry popupu, aby użyć tej funkcji.',
      inboxStateAborted: 'Zatrzymano odczytywanie wiadomości.',
      inboxStateAllCleared: 'Wszystkie wiadomości zostały odczytane.',
      inboxStateFinished: 'Zakończono sprawdzanie skrzynki.',
      inboxStateNoUnread: 'Brak nieodczytanych wiadomości.',
      inboxStateReady: 'Wykryto stronę wiadomości Vinted. Możesz uruchomić odczytywanie.',
      statusSaved: 'Zapisano ustawienia',

      // Content script: Lens & Price bar
      lensBtnAria: 'Szukaj w Google Lens',
      lensBtnTitle: 'Szukaj w Google Lens (Ctrl+klik: karta w tle, Shift+klik: nowa karta)',
      priceBarTitle: 'Sprawdź ceny na innych portalach',
      retryTitle: 'Spróbuj ponownie odczytać nazwę ze zdjęcia w Google Lens',
      retryLabel: '↻ Spróbuj ponownie',
      readingName: 'Czytam nazwę…',
      noDetectedName: 'Brak rozpoznanej nazwy',
      failedReadName: 'Nie udało się odczytać nazwy',
      summaryGoodOffer: 'Dobra oferta',
      summaryExpensive: 'Za drogie',
      summaryEbayLogin: 'eBay Sold wymaga zalogowania na ebay.com. Kliknij inny portal, aby policzyć średnią.',
      summaryBlocked: 'Kliknij wybrany portal, aby otworzyć oferty i policzyć średnią w PLN na żywo.',
      summaryPlaceholder: 'Kliknij portal, aby porównać ceny rynkowe w PLN.',
      pillAvg: 'Średnia',
      pillRange: 'Zakres',
      pillOffersCount: '{count} ofert',
      pillClickDetails: 'Kliknij, aby zobaczyć szczegóły',
      pillLoadingAvg: 'pobieranie średniej ceny...',
      pillLoginShort: 'zaloguj',
      pillLoginTitle: 'eBay wymaga zalogowania w przeglądarce, aby oglądać oferty Sold',
      pillClickToCheck: 'kliknij, aby sprawdzić i policzyć średnią',

      // Floating portal summary banner
      bannerOffers: '{count} ofert',
      bannerCloseTitle: 'Zamknij podsumowanie',
      bannerCloseAria: 'Zamknij',
      bannerMarketAvg: 'Średnia rynkowa',
      bannerPriceRange: 'Zakres cen',

      // Relist UI
      relistLabel: 'Wystaw ponownie',
      relistLoading: 'Pobieram…',
      relistBtnTitle: 'Otwiera formularz „Sprzedaj” z automatycznie uzupełnionymi zdjęciami, tytułem, opisem i ceną',
      relistPanelParamsTitle: 'Uzupełnij na formularzu (parametry oryginału):',
      relistParamCategory: 'Kategoria',
      relistParamBrand: 'Marka',
      relistParamSize: 'Rozmiar',
      relistParamCondition: 'Stan',
      relistParamColor: 'Kolor',
      relistParamMaterial: 'Tworzywo',
      relistNoPhotos: 'Brak zdjęć',
      relistPhotosCount: 'Zdjęcia ({uploaded}/{total})',
      relistPhotosLoading: 'Ładuję zdjęcia (0/{total})…',
      relistCheckTitle: 'Tytuł',
      relistCheckDesc: 'Opis',
      relistCheckPrice: 'Cena',
      relistRefillBtn: '↻ Wypełnij ponownie',
      relistOriginalLink: 'Oryginał ↗',
      relistPanelHint: 'Po kliknięciu „Dodaj” pojawi się przycisk do usunięcia starego ogłoszenia.',
      relistPublishedBadge: 'Wystawiono ponownie',
      relistDeletePrompt: 'Nowe ogłoszenie jest już dodane. Czy chcesz usunąć stare ogłoszenie, żeby uniknąć duplikatu?',
      relistDeleteConfirmBtn: 'Usuń stare ogłoszenie',
      relistDeleteKeepBtn: 'Zostaw oba'
    }),
    en: Object.freeze({
      // Context menu
      contextMenuSearchLens: 'Search with Google Lens',

      // Portal titles
      portal_vinted: 'Check similar listings and prices on Vinted',
      portal_ebaySold: 'Check sold listings on eBay (real sold prices)',
      portal_ebay: 'Check active listings on eBay',
      portal_grailed: 'Check listings on Grailed',
      portal_depop: 'Check listings on Depop',
      portal_vestiaire: 'Check listings on Vestiaire Collective',

      // Popup UI
      popupSubtitle: 'Lens + price comparison',
      masterToggleTitle: 'Enable or disable the extension on Vinted',
      langSwitchTitle: 'Switch interface language (Polski / English)',
      darkModeLabel: 'Dark Mode on Vinted',
      darkModeHint: 'Dark theme (preserves original photo colors)',
      catPriceTitle: 'Price comparison',
      showPriceBarLabel: 'Price comparison bar',
      showPriceBarHint: 'Vinted, eBay Sold, eBay, Grailed, Depop, Vestiaire',
      autoIdentifyLabel: 'Auto-identify title with Lens',
      autoIdentifyHint: 'Reads the item name from the photo when opening a listing',
      autoFetchLabel: 'Automatic average prices (PLN)',
      autoFetchHint: 'Fetches PLN averages from eBay / eBay Sold in the background',
      portalNoteHtml:
        '<strong>Tip:</strong> <strong>Vinted</strong>, <strong>eBay</strong>, and <strong>eBay Sold</strong> give the best results with the most matches and automatic PLN averages.',
      badgeOn: 'On',
      badgeOff: 'Off',
      catWindowsTitle: 'Windows & tabs',
      badgeModePopup: 'Popup',
      badgeModeTab: 'Tab',
      badgeModeBg: 'Bg tab',
      modePopupLabel: 'Side popup next to Vinted',
      modePopupHint: 'Smaller window on the side so you keep the listing open',
      modeTabActiveLabel: 'New active tab',
      modeTabActiveHint: 'Switches straight to the results tab',
      modeTabBgLabel: 'New background tab',
      modeTabBgHint: 'Opens in the background while you keep browsing Vinted',
      popupWidthLabel: 'Popup window width',
      popupWidthCompact: 'Compact (460 px)',
      popupWidthMedium: 'Medium (560 px)',
      popupWidthWide: 'Wide (700 px)',
      reusePopupLabel: 'Reuse the same window',
      reusePopupHint: 'Next clicks refresh the already open popup window',
      autoCloseLabel: 'Auto-close when returning to Vinted',
      autoCloseHint: 'Closes the popup or tab once you switch back to Vinted',
      catLensTitle: 'Google Lens & photos',
      lensLangLabel: 'Lens results language',
      lensLangEn: 'English (EN / US)',
      lensLangPl: 'Polish (PL)',
      lensLangAuto: 'Browser default',
      showOnFeedLabel: 'Feed & search results',
      showOnFeedHint: 'Overlay button on catalog thumbnails',
      showOnGalleryLabel: 'Item photo gallery',
      showOnGalleryHint: 'Overlay button on every photo on listing pages',
      buttonVisibilityLabel: 'Icon visibility',
      visSubtle: 'Always visible',
      visHover: 'Only on hover',
      catRelistTitle: 'Selling & closet',
      relistToggleLabel: '"Relist" button',
      relistToggleHint: 'Shown in your closet and own listings (copies photos, title, description & price)',
      catInboxTitle: 'Messages',
      badgeInboxDefault: 'Inbox',
      badgeInboxRunning: 'Running...',
      badgeInboxOnInbox: 'On /inbox',
      inboxNoticeHtml:
        '<strong>Note:</strong> To use this feature, you need your Vinted messages page open (<code>/inbox</code>). On any other page the button stays disabled. If a message is not marked read automatically, open it manually.',
      inboxBtnStart: 'Mark all as read',
      inboxBtnStop: 'Stop',
      inboxBtnStopping: 'Stopping...',
      inboxBtnStopped: 'Stopped',
      inboxBtnDone: 'Done',
      inboxStatRead: 'Read',
      inboxStatRemaining: 'Left',
      inboxStatTime: 'Time',
      inboxStateChecking: 'Checking active tab...',
      inboxStateScrolling: 'Scrolling message list...',
      inboxStateReading: 'Reading unread messages...',
      inboxStateNotInbox: 'You are not currently on your Vinted messages page.',
      inboxStateDisabled: 'Enable the extension at the top of the popup to use this feature.',
      inboxStateAborted: 'Stopped reading messages.',
      inboxStateAllCleared: 'All messages have been marked as read.',
      inboxStateFinished: 'Finished checking inbox.',
      inboxStateNoUnread: 'No unread messages found.',
      inboxStateReady: 'Vinted messages page detected. Ready to start.',
      statusSaved: 'Settings saved',

      // Content script: Lens & Price bar
      lensBtnAria: 'Search with Google Lens',
      lensBtnTitle: 'Search with Google Lens (Ctrl+click: background tab, Shift+click: new tab)',
      priceBarTitle: 'Compare prices on other portals',
      retryTitle: 'Retry reading the item name from the photo with Google Lens',
      retryLabel: '↻ Retry',
      readingName: 'Reading name…',
      noDetectedName: 'No detected name',
      failedReadName: 'Could not identify item name',
      summaryGoodOffer: 'Good deal',
      summaryExpensive: 'Above average',
      summaryEbayLogin: 'eBay Sold requires signing in to ebay.com. Click another portal to compute the average.',
      summaryBlocked: 'Click a portal to view listings and calculate the live PLN average.',
      summaryPlaceholder: 'Click a portal to compare market prices in PLN.',
      pillAvg: 'Average',
      pillRange: 'Range',
      pillOffersCount: '{count} listings',
      pillClickDetails: 'Click to view details',
      pillLoadingAvg: 'fetching average price...',
      pillLoginShort: 'sign in',
      pillLoginTitle: 'eBay requires signing in to your browser to view Sold listings',
      pillClickToCheck: 'click to check and calculate average',

      // Floating portal summary banner
      bannerOffers: '{count} listings',
      bannerCloseTitle: 'Close summary',
      bannerCloseAria: 'Close',
      bannerMarketAvg: 'Market average',
      bannerPriceRange: 'Price range',

      // Relist UI
      relistLabel: 'Relist',
      relistLoading: 'Loading…',
      relistBtnTitle: 'Opens the Sell form with photos, title, description, and price filled automatically',
      relistPanelParamsTitle: 'Check on form (original item attributes):',
      relistParamCategory: 'Category',
      relistParamBrand: 'Brand',
      relistParamSize: 'Size',
      relistParamCondition: 'Condition',
      relistParamColor: 'Color',
      relistParamMaterial: 'Material',
      relistNoPhotos: 'No photos',
      relistPhotosCount: 'Photos ({uploaded}/{total})',
      relistPhotosLoading: 'Uploading photos (0/{total})…',
      relistCheckTitle: 'Title',
      relistCheckDesc: 'Description',
      relistCheckPrice: 'Price',
      relistRefillBtn: '↻ Refill form',
      relistOriginalLink: 'Original ↗',
      relistPanelHint: 'After clicking Publish, a prompt will appear to help delete the old listing.',
      relistPublishedBadge: 'Relisted',
      relistDeletePrompt: 'Your new listing is live. Do you want to delete the old listing to avoid a duplicate?',
      relistDeleteConfirmBtn: 'Delete old listing',
      relistDeleteKeepBtn: 'Keep both'
    })
  });

  function t(lang, key, vars) {
    const dict = I18N[lang === 'en' ? 'en' : 'pl'] || I18N.pl;
    let str = dict[key] !== undefined ? dict[key] : I18N.pl[key] || key;
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return str;
  }

  function getPortalTitle(portal, lang) {
    if (!portal) return '';
    return t(lang, `portal_${portal.id}`) || portal.title || '';
  }

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    uiLanguage: getDefaultUiLanguage(), // 'pl' | 'en'
    vintedDarkMode: false,
    openMode: 'popup', // 'popup' | 'tab-active' | 'tab-background'
    lensLanguage: 'en', // 'en' | 'pl' | 'auto'
    popupWidth: 560,
    reusePopup: true,
    autoCloseOnReturn: true,
    showOnFeed: true,
    showOnGallery: true,
    showPriceBar: true,
    showRelistButton: true,
    autoIdentifyWithLens: true,
    autoFetchPrices: true,
    enabledPortals: DEFAULT_ENABLED_PORTALS,
    buttonVisibility: 'subtle' // 'subtle' | 'hover'
  });

  const FALLBACK_PLN_RATES = Object.freeze({
    PLN: 1,
    USD: 4.0,
    EUR: 4.3,
    GBP: 5.05,
    CAD: 2.9,
    AUD: 2.6,
    CHF: 4.5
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
    if (!['pl', 'en'].includes(merged.uiLanguage)) {
      merged.uiLanguage = getDefaultUiLanguage();
    }
    if (!['popup', 'tab-active', 'tab-background'].includes(merged.openMode)) {
      merged.openMode = DEFAULT_SETTINGS.openMode;
    }
    if (!['en', 'pl', 'auto'].includes(merged.lensLanguage)) {
      merged.lensLanguage = DEFAULT_SETTINGS.lensLanguage;
    }
    const width = Number(merged.popupWidth);
    merged.popupWidth = Number.isFinite(width) && width >= 380 && width <= 1000
      ? Math.round(width)
      : DEFAULT_SETTINGS.popupWidth;
    merged.enabled = Boolean(merged.enabled);
    merged.vintedDarkMode = Boolean(merged.vintedDarkMode);
    merged.reusePopup = Boolean(merged.reusePopup);
    merged.autoCloseOnReturn = Boolean(merged.autoCloseOnReturn);
    merged.showOnFeed = Boolean(merged.showOnFeed);
    merged.showOnGallery = Boolean(merged.showOnGallery);
    merged.showPriceBar = Boolean(merged.showPriceBar);
    merged.showRelistButton = Boolean(merged.showRelistButton);
    merged.autoIdentifyWithLens = Boolean(merged.autoIdentifyWithLens);
    merged.autoFetchPrices = Boolean(merged.autoFetchPrices);

    const rawPortals = raw && typeof raw.enabledPortals === 'object' && raw.enabledPortals
      ? raw.enabledPortals
      : {};
    const normalizedPortals = {};
    for (const portal of PRICE_PORTALS) {
      normalizedPortals[portal.id] =
        typeof rawPortals[portal.id] === 'boolean' ? rawPortals[portal.id] : true;
    }
    merged.enabledPortals = normalizedPortals;

    if (!['subtle', 'hover'].includes(merged.buttonVisibility)) {
      merged.buttonVisibility = DEFAULT_SETTINGS.buttonVisibility;
    }
    return merged;
  }

  function normalizeQueryKey(query) {
    return typeof query === 'string'
      ? query.toLowerCase().replace(/\s+/g, ' ').trim()
      : '';
  }

  const GENERIC_BRAND_NAMES = new Set([
    'bez marki',
    'no brand',
    'noname',
    'no name',
    'unbranded',
    'sans marque',
    'ohne marke',
    'senza marca',
    'sin marca',
    'inne',
    'other',
    'unknown',
    'sonstiges',
    'autre',
    'vintage',
    'vintage dressing',
    'vintage clothing',
    'retro',
    'y2k',
    'streetwear',
    'archive',
    'handmade',
    'rękodzieło',
    'custom',
    'boutique',
    'generic',
    'marka własna'
  ]);

  function isGenericBrandName(brand) {
    if (typeof brand !== 'string') return true;
    const norm = brand.toLowerCase().replace(/\s+/g, ' ').trim();
    return norm.length < 2 || norm.length > 40 || GENERIC_BRAND_NAMES.has(norm);
  }

  function buildLensUrl(imageUrl, lensLanguage = 'en', hintQuery = '') {
    let url = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`;
    const cleanHint = typeof hintQuery === 'string' ? hintQuery.replace(/\s+/g, ' ').trim() : '';
    if (cleanHint && !isGenericBrandName(cleanHint)) {
      url += `&q=${encodeURIComponent(cleanHint)}`;
    }
    if (lensLanguage === 'en') {
      return `${url}&hl=en&gl=us`;
    }
    if (lensLanguage === 'pl') {
      return `${url}&hl=pl&gl=pl`;
    }
    return url;
  }

  const RESALE_STOP_WORDS = new Set([
    'x',
    'by',
    'for',
    'the',
    'and',
    'with',
    'in',
    'of',
    'men',
    'mens',
    'women',
    'womens',
    'unisex',
    'kids',
    'youth',
    'gs',
    'ps',
    'td',
    'adult',
    'authentic',
    'original',
    'official',
    'limited',
    'edition',
    'special',
    'anniversary',
    'collab',
    'collaboration',
    'rare',
    'deadstock',
    'ds',
    'vnds',
    'nwt',
    'bnwt',
    'nwot',
    'brand',
    'new',
    'used',
    'pre-owned',
    'preowned',
    'size',
    'sz'
  ]);

  const COLOR_WORDS = new Set([
    'white',
    'black',
    'grey',
    'gray',
    'red',
    'blue',
    'green',
    'pink',
    'brown',
    'beige',
    'cream',
    'sail',
    'navy',
    'yellow',
    'orange',
    'purple',
    'silver',
    'gold',
    'tan',
    'olive',
    'khaki',
    'burgundy',
    'multicolor',
    'multi'
  ]);

  function isSkuCode(word) {
    // Matches style/SKU codes like IG1115, DZ5485-612, CW2288, FQ8127-100
    return /^[a-z]{1,4}\d{3,6}(?:-[a-z0-9]{2,4})?$/i.test(word);
  }

  function isOrdinalYearWord(word) {
    return /^(?:\d{1,2}(?:st|nd|rd|th)|19\d{2}|20\d{2})$/i.test(word);
  }

  function simplifyQueryForPortal(portalId, rawQuery) {
    if (typeof rawQuery !== 'string') {
      return '';
    }

    // Remove quotes, pipes, slashes, brackets that break strict Algolia/portal search
    let cleaned = rawQuery
      .replace(/["'“”‘’`()\[\]{}|/\\]+/g, ' ')
      .replace(/\s+[-–—:]+\s+/g, ' ')
      .replace(/[,;!?]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) {
      return '';
    }

    // eBay handles full detailed queries well
    if (portalId === 'ebay' || portalId === 'ebaySold') {
      return cleaned;
    }

    // Grailed, Depop, Vestiaire, and Vinted use strict AND matching: keep core brand + model words
    const maxWords = portalId === 'grailed' ? 5 : 4;
    const rawWords = cleaned.split(/\s+/);
    const deduped = [];
    const seen = new Set();

    for (const word of rawWords) {
      const lower = word.toLowerCase().replace(/^['’]|['’]s$/g, '');
      if (!lower || seen.has(lower)) continue;
      if (RESALE_STOP_WORDS.has(lower)) continue;
      if (isSkuCode(word) || isOrdinalYearWord(word)) continue;
      seen.add(lower);
      deduped.push(word);
    }

    // If still longer than maxWords, drop trailing/generic color words first
    let pruned = deduped;
    if (pruned.length > maxWords) {
      const withoutColors = pruned.filter((w, idx) => {
        const lower = w.toLowerCase();
        // Keep color word if it's part of a brand name at start (e.g. "Off-White", "Black Scale")
        if (idx === 0) return true;
        return !COLOR_WORDS.has(lower);
      });
      if (withoutColors.length >= 2) {
        pruned = withoutColors;
      }
    }

    const finalWords = (pruned.length >= 2 ? pruned : rawWords).slice(0, maxWords);
    return finalWords.join(' ').trim();
  }

  function broadenQueryOneStep(query) {
    const words = typeof query === 'string' ? query.trim().split(/\s+/).filter(Boolean) : [];
    if (words.length <= 2) {
      return null;
    }
    return words.slice(0, words.length - 1).join(' ');
  }

  function buildPortalUrl(portalId, query, origin) {
    const cleaned = simplifyQueryForPortal(portalId, query);
    if (!cleaned) {
      return null;
    }
    const portal = PRICE_PORTALS.find((item) => item.id === portalId);
    if (!portal) {
      return null;
    }
    return portal.buildUrl(cleaned, origin);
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

  function detectCurrency(text) {
    if (!text) {
      return null;
    }
    const upper = text.toUpperCase();
    if (/ZŁ|ZL\b|PLN\b/.test(upper)) return 'PLN';
    if (/(CA|C)\s*\$|CAD\b/.test(upper)) return 'CAD';
    if (/(AU|A)\s*\$|AUD\b/.test(upper)) return 'AUD';
    if (/£|GBP\b/.test(upper)) return 'GBP';
    if (/€|EUR\b/.test(upper)) return 'EUR';
    if (/CHF\b/.test(upper)) return 'CHF';
    if (/US\s*\$|\$|USD\b/.test(upper)) return 'USD';
    return null;
  }

  function parseNumericAmount(numStr) {
    if (!numStr) {
      return null;
    }
    const cleaned = numStr.replace(/[\s\u00A0\u202F]/g, '');
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');

    let normalized = cleaned;
    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        // European: 1.234,56
        normalized = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        // US: 1,234.56
        normalized = cleaned.replace(/,/g, '');
      }
    } else if (lastComma !== -1) {
      const afterComma = cleaned.length - lastComma - 1;
      normalized = afterComma === 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
    } else if (lastDot !== -1) {
      const afterDot = cleaned.length - lastDot - 1;
      if (afterDot === 3 && cleaned.split('.').length === 2 && cleaned.length >= 5) {
        normalized = cleaned.replace(/\./g, '');
      }
    }

    const value = parseFloat(normalized);
    return Number.isFinite(value) && value > 1 && value < 250000 ? value : null;
  }

  function parsePriceText(rawText, defaultCurrency = 'USD', requireCurrency = false) {
    if (typeof rawText !== 'string') {
      return null;
    }
    const compact = rawText.replace(/\s+/g, ' ').trim();
    if (
      !compact ||
      compact.length > 48 ||
      /shipping|dostawa|wysyłka|free|%|off\b|size\b|rozmiar/i.test(compact)
    ) {
      return null;
    }

    const detected = detectCurrency(compact);
    if (requireCurrency && !detected) {
      return null;
    }

    const currency = detected || defaultCurrency;
    const matches = compact.match(/\d[\d\s\u00A0\u202F.,]*/g);
    if (!matches || matches.length === 0) {
      return null;
    }

    const nums = matches
      .slice(0, 2)
      .map(parseNumericAmount)
      .filter((n) => n !== null);

    if (nums.length === 0) {
      return null;
    }
    const amount = nums.length === 2 && /\bto\b|\-|–|do/i.test(compact)
      ? (nums[0] + nums[1]) / 2
      : nums[0];

    return { amount, currency };
  }

  function computePriceStats(plnValues) {
    const valid = (plnValues || [])
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 250000)
      .sort((a, b) => a - b);

    if (valid.length === 0) {
      return null;
    }

    // Trim extreme 10% tails when sample is large enough to avoid outlier skew
    let working = valid;
    if (valid.length >= 6) {
      const trimCount = Math.max(1, Math.floor(valid.length * 0.1));
      if (valid.length - trimCount * 2 >= 3) {
        working = valid.slice(trimCount, valid.length - trimCount);
      }
    }

    const sum = working.reduce((acc, v) => acc + v, 0);
    const average = Math.round(sum / working.length);
    const mid = Math.floor(working.length / 2);
    const median = Math.round(
      working.length % 2 === 0
        ? (working[mid - 1] + working[mid]) / 2
        : working[mid]
    );

    return {
      average,
      median,
      min: Math.round(working[0]),
      max: Math.round(working[working.length - 1]),
      count: valid.length,
      updatedAt: Date.now()
    };
  }

  function formatPln(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      return '';
    }
    return `${Math.round(amount).toLocaleString('pl-PL')} zł`;
  }

  root.VintedLensShared = Object.freeze({
    PRICE_PORTALS,
    DEFAULT_SETTINGS,
    FALLBACK_PLN_RATES,
    VINTED_URL_PATTERNS,
    I18N,
    getDefaultUiLanguage,
    t,
    getPortalTitle,
    normalizeSettings,
    normalizeQueryKey,
    isGenericBrandName,
    buildLensUrl,
    buildPortalUrl,
    simplifyQueryForPortal,
    broadenQueryOneStep,
    isValidHttpUrl,
    parsePriceText,
    computePriceStats,
    formatPln
  });
})(typeof self !== 'undefined' ? self : window);
