# 2FA Authenticator

A browser extension for generating TOTP (Time-Based One-Time Password) codes — fully offline, no cloud, no tracking. Works on Chrome, Brave, Edge, and Opera.

## Features

- Generates 6-digit TOTP codes compatible with Google Authenticator
- Live 30-second countdown timer
- Search accounts by issuer or account name, with results sorted by best match
- Copy codes with one click
- Add accounts by typing the secret key or uploading a QR code image
- QR code scanning auto-fills issuer, account name, and secret key
- Delete accounts
- Export accounts as a local JSON backup
- In-app Privacy page
- 100% client-side — your secrets never leave your device

## Installation

This extension works on any Chromium-based browser — Chrome, Brave, Edge, and Opera.

1. Download or clone this repository
2. Download the QR decoder library into `js/vendor/`:
   - Run in terminal: `mkdir -p js/vendor && curl -o js/vendor/jsQR.js https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js`
   - Or visit `https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js`, then right-click → **Save As** → save as `js/vendor/jsQR.js`
3. Open your browser and navigate to the extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
   - Opera: `opera://extensions`
4. Enable **Developer mode** (top right toggle)
5. Click **Load unpacked** and select the extension folder

Your extension folder should contain:

```
2fa-authenticator/
├── manifest.json
├── popup.html
├── styles.css
├── icon.png
├── qr/
└── js/
    ├── popup.js
    ├── base32.js
    ├── totp.js
    ├── otpauth.js
    ├── backup.js
    ├── storage.js
    ├── account-store.js
    ├── qr-scanner.js
    ├── donations.js
    ├── dom.js
    ├── ui/
    │   ├── account-list.js
    │   ├── add-account.js
    │   ├── backup-controls.js
    │   ├── overlay-views.js
    │   ├── timer.js
    │   └── toast.js
    └── vendor/
        └── jsQR.js
```

All modules are native ES modules loaded through `js/popup.js`; only the vendored
`jsQR.js` bundle is loaded as a classic script.

## Usage

- Click the extension icon in your toolbar to open it
- Add an account using the **+ Add account** form:
  - **Type tab** — enter the issuer name, account email/username, and base32 secret key manually
  - **Scan QR tab** — upload a QR code image from your 2FA setup page; issuer, account, and secret are filled in automatically
- Use the **search bar** to filter accounts by issuer or account name — results sort by best match as you type
- Click **Copy** to copy a code to your clipboard
- Click **Import** to load accounts from a backup — the file type is detected from its contents, not its extension:
  - a versioned backup exported by this extension
  - a plain JSON array of `{ issuer, account, secret }` objects (older backups)
  - any text file containing `otpauth://totp/...` URIs, one per line or wrapped across lines
  - duplicates, malformed entries, and secrets that aren't valid base32 are skipped, and the result is reported as `N imported · N already added · N skipped`
- Click **Export** to save a timestamped JSON backup. Each entry includes both the raw fields and an
  `otpauth://` URI, so the file can be re-imported here or read by other authenticator apps
- Click **Delete** to enter delete mode — a red remove button appears on each card
- Click **Donate** to support the project with crypto
- Click **Privacy** to view our privacy policy

## Privacy

This extension collects no data. Everything is stored locally in your browser using `chrome.storage.local`. Nothing is sent to any server. The QR decoder (`jsQR`) runs entirely offline inside the extension.

## Contact

For questions or support, reach out at [klaus@mikaelsons.com](mailto:klaus@mikaelsons.com)

## License

MIT — Copyright (c) 2026 Mikaelsons. See [LICENSE](./LICENSE) for details.
