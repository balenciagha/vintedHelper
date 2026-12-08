# Privacy Policy for Helper for Vinted

**Last updated:** December 8, 2026

**Helper for Vinted** is an independent, unofficial browser extension and is not affiliated with, endorsed by, or sponsored by Vinted.

## 1. Data Collection
**Helper for Vinted does not collect, store on external servers, sell, or share any personal data, browsing history, or user analytics.**

The extension runs entirely locally in your browser. It has no backend server, no telemetry, and no third-party tracking scripts.

## 2. Local Storage
Your extension preferences (such as Dark Mode, enabled price portals, popup window size, and UI toggles) are saved locally using the browser's built-in `chrome.storage.sync` API so your settings persist across browser restarts.

## 3. External Websites & APIs
To provide its features, the extension only interacts with the services directly involved in your actions:
- **Vinted (`*.vinted.*`, `*.vinted.net`)**: injects helper UI controls on Vinted pages, reads public listing details and photos from your own listings when you click "Relist", and clicks unread conversations when you trigger "Mark all as read".
- **Google Lens (`lens.google.com`, `google.com`, `google.pl`)**: opens or reads search results for the selected listing image to identify the product name.
- **Resale portals (`ebay.*`, `grailed.com`, `depop.com`, `vestiairecollective.com`)**: reads displayed listing prices to calculate local market averages in PLN.
- **NBP API (`api.nbp.pl`)**: fetches public foreign exchange rates to convert prices into PLN.

No credentials, payment information, or private messages are ever transmitted outside of Vinted itself.

## 4. Permissions Justification
- `storage`: saves your local extension preferences.
- `contextMenus`: adds the right-click "Search with Google Lens" shortcut on images.
- Host permissions & content scripts: strictly limited to Vinted, Google Lens, supported resale portals, and the public NBP exchange-rate API.

## 5. Contact
If you have any questions about this privacy policy, you can open an issue on the project repository:
https://github.com/balenciagha/vintedHelper/issues
