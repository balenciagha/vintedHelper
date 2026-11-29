<p align="center">
  <img src="icons/icon128.png" alt="Vinted Helper Logo" width="88" height="88" />
</p>

<h1 align="center">Vinted Helper</h1>

<p align="center">
  Rozszerzenie do <strong>Brave / Chrome / Edge (Manifest V3)</strong> usprawniające przeglądanie, wycenianie i wystawianie ogłoszeń na <strong>Vinted</strong>.
</p>

---

## Funkcje

### 1. Google Lens na zdjęciach + auto-rozpoznawanie nazwy
- Subtelny, przezroczysty przycisk **`H`** w rogu zdjęć w katalogu, galerii i na powiększeniu (bez zasłaniania strzałek przełączania ani krzyżyka `×`) oraz skrót pod prawym przyciskiem myszy (**PPM → Szukaj w Google Lens**).
- Automatyczne rozpoznawanie angielskiej nazwy przedmiotu po wejściu na stronę ogłoszenia (`/items/...`) w cichej karcie w tle — z uwzględnieniem **prawdziwej marki z Vinted**, dzięki czemu Lens nie myli marek (np. `MISBHV` z `Gucci`).
- Rozwijana lista propozycji nazw (z oryginalnym tytułem z Vinted jako zapasową opcją) oraz przycisk `↻ Spróbuj ponownie` w razie niepowodzenia.

### 2. Porównywarka cen rynkowych w PLN (6 portali)
- Pasek porównywarki wbudowany w stronę ogłoszenia Vinted z portalami:
  - **Vinted** (podobne aktywne oferty z Twojej domeny Vinted),
  - **eBay Sold** (realne ceny sprzedanych przedmiotów),
  - **eBay**, **Grailed**, **Depop**, **Vestiaire Collective**.
- Automatyczne przeliczanie walut (`USD`, `EUR`, `GBP`, `CHF`, `CAD`, `AUD`) na **PLN** według aktualnych kursów **NBP API**.
- Automatyczne liczenie średniej w tle dla **Vinted**, **eBay** i **eBay Sold** oraz pływająca karta podsumowania (*Średnia rynkowa* + *Zakres cen*) po otwarciu dowolnego portalu.
- Powiększenie ceny na stronie oferty Vinted i oznaczenie kolorem (**zielony** = poniżej/równo ze średnią, **czerwony** = powyżej średniej) wraz z procentową różnicą (np. `-25%` / `+40%`).

### 3. „Wystaw ponownie” (Relist) dla sprzedających
- Przycisk **`↻ Wystaw ponownie`** dostępny wyłącznie w **Twojej szafie** (na profilu) oraz na **stronie Twoich własnych ogłoszeń**.
- Po kliknięciu otwiera formularz **„Sprzedaj”** (`/items/new`) i automatycznie uzupełnia:
  - wszystkie zdjęcia ogłoszenia w pełnej jakości (z odfiltrowaniem awatara),
  - **Tytuł**, **Opis** i **Cenę**,
  - **Kategorię**, **Markę**, **Rozmiar**, **Stan**, **Kolory** (do 2) oraz **Tworzywo** + pomocniczą kartę z parametrami oryginału.
- Po opublikowaniu nowego ogłoszenia wyświetla bezpieczny komunikat z przyciskiem **`Usuń stare ogłoszenie`** (przekierowuje na stare ogłoszenie, podświetla przycisk *Usuń*, a po usunięciu automatycznie zamyka drugą kartę i odświeża Twoją szafę).

### 4. Dark Mode na Vinted
- Ciemny motyw strony Vinted włączany jednym przełącznikiem na górze popupu wtyczki — zachowuje naturalne kolory zdjęć i dopasowuje wygląd paska cen, banerów oraz okna ustawień.

### 5. Wygodne otwieranie okien i skróty
- Domyślne otwieranie wyników w **bocznym oknie popup** obok Vinted (3 rozmiary do wyboru, opcja ponownego używania okna i **automatycznego zamykania po powrocie na Vinted**).
- Skróty kliknięcia na przycisku `H` oraz pigułkach portali:
  - `Ctrl` + klik → nowa karta w tle,
  - `Shift` + klik → nowa aktywna karta.
- Wsparcie dla wszystkich **24 europejskich i międzynarodowych domen Vinted** (`vinted.pl`, `.com`, `.de`, `.fr`, `.co.uk`, `.it`, `.es`, `.nl`, `.cz`, `.sk`, `.lt` i inne).

---

## Instalacja (Brave / Chrome / Edge)

1. Pobierz repozytorium (przycisk **Code → Download ZIP** i rozpakuj folder, lub przez Git):
   ```bash
   git clone https://github.com/balenciagha/vintedHelper.git
   ```
2. Otwórz w przeglądarce stronę rozszerzeń:
   - Brave: `brave://extensions`
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
3. Włącz **Tryb deweloperski** (prawy górny róg).
4. Kliknij **Załaduj rozpakowane** (*Load unpacked*) i wskaż folder `vintedHelper`.
5. Odśwież kartę z Vinted (`F5`).

> Po aktualizacji plików wtyczki kliknij ikonę odświeżenia (`↻`) przy **Vinted Helper** na liście rozszerzeń oraz wciśnij `F5` na stronie Vinted.

---

## Wskazówki

- **Najlepsze wyniki wyceny** dają **Vinted**, **eBay** oraz **eBay Sold** — mają najwięcej ofert i automatycznie liczą średnie ceny w PLN.
- **eBay Sold** wymaga bycia zalogowanym na swoje konto na `ebay.com` w przeglądarce.
- Wszystkie ustawienia zapisują się w `chrome.storage.sync`, a wtyczka nie wysyła żadnych danych na zewnętrzne serwery analityczne (korzysta wyłącznie z Vinted, wybranych portali cenowych, Google Lens oraz publicznego API NBP do kursów walut).

---

## Struktura projektu

| Plik | Opis |
| --- | --- |
| `manifest.json` | Konfiguracja Manifest V3, uprawnienia i reguły dopasowania stron |
| `src/shared.js` | Konfiguracja portali, normalizacja ustawień, parsowanie cen i statystyki |
| `src/background.js` | Service worker: okna popup, auto-zamykanie, kursy NBP, fetch eBay, sesje Lens i Relist |
| `src/content.js` | Logika na Vinted: przyciski Lens, pasek cen, podsumowanie katalogu, „Wystaw ponownie” |
| `src/content.css` | Style UI na Vinted oraz Dark Mode |
| `src/lens-reader.js` | Odczytywanie i ranking angielskich nazw z Google Lens (z ochroną przed błędną marką) |
| `src/portal-reader.js` | Odczyt cen na żywo i baner podsumowania na eBay, Grailed, Depop i Vestiaire |
| `src/portal-reader.css` | Style pływających kart podsumowania (jasny i ciemny motyw) |
| `popup/` | Interfejs ustawień wtyczki z kategoriami akordeonowymi |
| `icons/` | Ikony rozszerzenia oraz znak `H` na zdjęcia |
