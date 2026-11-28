# Vinted Google Lens Helper (Brave / Chromium)

Wtyczka do przeglądarki **Brave** (oraz innych przeglądarek opartych o Chromium), która pozwala jednym kliknięciem wyszukać zdjęcie dowolnej rzeczy z Vinted w **Google Lens**, aby szybko sprawdzić jej dokładną nazwę, model i ceny rynkowe.

## Funkcje

- **Przycisk „Lens” na zdjęciach**:
  - na liście ogłoszeń (katalog, wyszukiwanie, ulubione, szafy użytkowników),
  - na **każdym zdjęciu** w galerii przedmiotu (oraz w podglądzie powiększonym).
- **Menu kontekstowe (PPM)**: kliknij prawym przyciskiem na dowolne zdjęcie na Vinted i wybierz **„Szukaj w Google Lens”**.
- **Okno popup obok Vinted** (domyślne): otwiera Google Lens w mniejszym oknie z prawej strony, dzięki czemu nie tracisz ogłoszenia z oczu — kolejne wyszukiwania mogą automatycznie używać tego samego okna.
- **Automatyczne zamykanie po powrocie na Vinted**: gdy klikniesz lub wrócisz na okno/kartę Vinted, otwarte okno popup lub przejrzana karta Google Lens zamknie się automatycznie (opcję można w dowolnej chwili włączyć lub wyłączyć w ustawieniach wtyczki).
- **Konfiguracja w popupie wtyczki**:
  - wybór trybu otwierania (okno popup / aktywna karta / karta w tle),
  - szerokość okna popup (`460 px`, `560 px`, `700 px`) oraz ponowne używanie okna,
  - osobne przełączniki dla listy ogłoszeń i galerii,
  - tryb widoczności przycisku (zawsze widoczny vs tylko po najechaniu).
- **Obsługa wszystkich domen Vinted**: `vinted.pl`, `vinted.com`, `vinted.de`, `vinted.fr`, `vinted.co.uk`, `vinted.it`, `vinted.es`, `vinted.nl`, `vinted.cz`, `vinted.sk` i pozostałych.
- **Skróty klawiszowe podczas klikania przycisku „Lens”**:
  - zwykły klik — otwiera zgodnie z wybranym trybem,
  - `Ctrl` + klik — otwiera w nowej karcie w tle,
  - `Shift` + klik — otwiera w nowej aktywnej karcie.

## Jak zainstalować w Brave

1. Otwórz w Brave adres `brave://extensions`.
2. W prawym górnym rogu włącz **Tryb programisty** (*Developer mode*).
3. Kliknij **Załaduj rozpakowane** (*Load unpacked*).
4. Wybierz folder `d:\vintedHelper`.
5. (Opcjonalnie) Przypnij ikonę wtyczki na pasku narzędzi, aby mieć szybki dostęp do ustawień.
6. Odśwież otwarte karty z Vinted (`F5`).
