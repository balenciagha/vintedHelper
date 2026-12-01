<p align="center">
  <img src="icons/icon128.png" alt="Vinted Helper Logo" width="88" height="88" />
</p>

<h1 align="center">Vinted Helper</h1>

<p align="center">
  A <strong>Brave / Chrome / Edge (Manifest V3)</strong> browser extension for faster item lookup, live market price comparison, one-click relisting, bulk inbox reading, and Dark Mode on <strong>Vinted</strong>.
</p>

---

## Features

### 1. Google Lens Lookup + Brand-Aware Auto-Identification
- Subtle frosted-glass **`H`** button in the corner of feed, gallery, and lightbox photos (positioned so it never blocks carousel arrows or the lightbox close `×` button, and automatically hidden on `/items/new` and `/items/*/edit` forms), plus a right-click context menu shortcut (**Search with Google Lens**).
- Automatically identifies the English product name in a quiet background tab when you open a Vinted listing (`/items/...`), passing the **actual brand from Vinted** as context and penalizing or replacing conflicting brands (for example, preventing `MISBHV` from being misidentified as `Gucci`).
- Read-only dropdown selector with top name suggestions (plus the original Vinted listing title as a fallback) and a `↻ Retry` button if detection fails.

### 2. Multi-Portal Price Comparison in PLN (6 Portals)
- Fixed-height, zero-layout-shift price comparison bar injected on Vinted item pages covering:
  - **Vinted** (similar active listings on your current Vinted domain),
  - **eBay Sold** (actual sold prices),
  - **eBay**, **Grailed**, **Depop**, and **Vestiaire Collective**.
- Automatic currency conversion (`USD`, `EUR`, `GBP`, `CHF`, `CAD`, `AUD`) to **PLN** using live **NBP API** exchange rates.
- Automatic background averages for **Vinted**, **eBay**, and **eBay Sold**, plus a floating summary card (*Market Average* + *Price Range*) whenever you open any portal.
- Enlarges the Vinted item price and highlights it in **green** (at or below the combined market average) or **red** (above average) alongside a compact percentage badge (e.g. `-25%` / `+40%`).

### 3. One-Click Relist ("Wystaw ponownie") for Sellers
- **`↻ Wystaw ponownie`** button shown exclusively in **your own closet** (placed directly below Vinted's **`Podbij`** button with matching size and rounded corners) and on **your own listings**. Can be toggled on or off in the extension popup.
- Opens Vinted's `/items/new` sell form in a new tab and automatically fills:
  - all full-resolution listing photos (automatically filtering out profile avatars),
  - **Title**, **Description**, and **Price**,
  - **Category**, **Brand**, **Size**, **Condition**, **Colors** (up to 2), and **Material**, alongside a bottom-left floating reference card with the original item's attributes.
- After you publish the new listing, displays a persistent prompt to delete the old duplicate. It redirects straight to the old listing with Vinted's **Delete** button highlighted, then automatically closes the extra tab and refreshes your closet once deleted.

### 4. Mark All Inbox Messages as Read ("Odczytaj wszystkie")
- Adds a **`✓✓ Odczytaj wszystkie`** pill button inside Vinted's **Messages (`/inbox`)** header to clear `99+` unread notification badges automatically.
- Walks through your inbox from top to bottom, **skipping already-read threads** and jumping straight to each unread conversation (detected across both Light Mode and Dark Mode), scrolling automatically to load older pages.
- Waits for each opened conversation to finish loading (loader cleared, chat pane switched, unread highlight cleared or header badge decremented) before moving to the next one so Vinted reliably saves the read status.
- Displays a live read counter (including the remaining count once below `99`), a **live elapsed timer** (`0:00`, `0:14`, `1:05`...), and a **Stop** toggle, stopping automatically when the header badge reaches `0`.
- Tip: if you want full speed while doing other tasks, keep Vinted in a separate unminimized window rather than a background tab so Chromium does not throttle timers.

### 5. Vinted Dark Mode
- One-toggle dark theme at the top of the extension popup that preserves true photo colors and syncs across the price comparison bar, relist UI, inbox button, floating summary banners, and extension settings UI.

### 6. Smart Window Management & Shortcuts
- Opens results in a **docked side popup window** next to Vinted by default (3 widths, popup reuse, and **auto-close when returning to Vinted**).
- Modifier shortcuts on the `H` button and portal pills:
  - `Ctrl` + click -> open in background tab,
  - `Shift` + click -> open in new active tab.
- Supports all **24 regional and international Vinted domains** (`vinted.pl`, `.com`, `.de`, `.fr`, `.co.uk`, `.it`, `.es`, `.nl`, `.cz`, `.sk`, `.lt`, and more).

---

## Installation (Brave / Chrome / Edge)

1. Download the repository (**Code -> Download ZIP** and extract it, or clone with Git):
   ```bash
   git clone https://github.com/balenciagha/vintedHelper.git
   ```
2. Open your browser's extensions page:
   - Brave: `brave://extensions`
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
3. Enable **Developer mode** (top-right corner).
4. Click **Load unpacked** and select the `vintedHelper` folder.
5. Reload your Vinted tab (`F5`).

> After pulling updates, click the reload icon (`↻`) on **Vinted Helper** in your extensions page and press `F5` on Vinted.

---

## Notes & Privacy

- **Best price accuracy** comes from **Vinted**, **eBay**, and **eBay Sold**, which provide the highest match volume and automatic PLN averages.
- **eBay Sold** requires being signed in to your `ebay.com` account in the browser.
- All settings are stored locally via `chrome.storage.sync`. The extension uses no third-party tracking or analytics servers. It communicates only with Vinted, the selected resale portals, Google Lens, and the public NBP exchange-rate API.

---

## Project Structure

| File | Description |
| --- | --- |
| `manifest.json` | Manifest V3 configuration, permissions, and content-script rules |
| `src/shared.js` | Portal definitions, settings normalization, price parsing, and stats |
| `src/background.js` | Service worker: popup docking, auto-close, NBP rates, eBay fetch, Lens & Relist sessions |
| `src/content.js` | Vinted integration: Lens buttons, price bar, catalog banner, Relist automation, and Inbox mark-all-read |
| `src/content.css` | Vinted UI styles, Relist & Inbox controls, and Dark Mode |
| `src/lens-reader.js` | Google Lens title extraction and brand-aware candidate ranker |
| `src/portal-reader.js` | Live DOM price extraction and floating summary card on eBay, Grailed, Depop, and Vestiaire |
| `src/portal-reader.css` | Floating summary banner styles (light & dark themes) |
| `popup/` | Categorized accordion settings popup UI |
| `icons/` | Extension icons and transparent `H` photo mark |
