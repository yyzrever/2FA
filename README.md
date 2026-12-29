# 🛡️ 2FA Authenticator

**Your two-factor codes, right in your browser. Private, offline and simple.**

> ## 💚 FREE FOREVER. 100% AD-FREE.
> No ads. No subscriptions. No sign-up. No tracking. Every feature is included for everyone.

2FA Authenticator creates the 6-digit codes that websites ask for when you sign in with two-factor authentication. Your accounts are encrypted and stay on your device.

Made for Chrome and other Chromium-based browsers, such as Brave, Edge and Opera.

## ✨ What's new in Version 2.0

- **Passcode protection:** your accounts are now encrypted and locked with a 6-digit passcode
- **Lock button:** lock the extension at any time
- **Encrypted backups:** exported files are protected with your passcode
- **Google Authenticator import:** bring in one account or many from its export QR codes
- **12 languages:** choose yours the first time you open the extension
- **Safer deleting:** every deletion asks you to confirm first
- **A cleaner design** that looks the same in every language

## Features

**Codes**
- 6-digit codes that refresh automatically, with a live countdown
- Copy a code with one click
- Search by service or account name

**Adding and managing accounts**
- Upload a picture of a QR code and the details are filled in for you
- Or type in the secret key yourself
- Import and export your accounts
- Delete accounts you no longer need

**Protection**
- 6-digit passcode, which you can change at any time
- A waiting period after too many wrong tries

## 🌍 Supported languages

| | | |
|---|---|---|
| English | 中文 (Chinese) | 日本語 (Japanese) |
| 한국어 (Korean) | Français (French) | Español (Spanish) |
| Italiano (Italian) | Русский (Russian) | Português (Portuguese) |
| Deutsch (German) | Tiếng Việt (Vietnamese) | Bahasa Indonesia (Indonesian) |

To switch language, click **Language** at the bottom of the extension.

## 📥 Installation

1. On this page, click **Code**, then **Download ZIP**, and unzip the file
2. Open your browser's extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
   - Opera: `opera://extensions`
3. Turn on **Developer mode**
4. Click **Load unpacked** and choose the unzipped folder that contains `manifest.json`

Keep the folder where it is. The browser needs it to run the extension.

## 🚀 Getting started

1. Click the extension icon and choose your language
2. Create a 6-digit passcode and enter it again to confirm
3. Click **+ Add account** and add your first account

**If you're updating from an earlier version,** your accounts are kept. You'll be asked to create a passcode the first time you open Version 2.0.

### Add an account

When a website shows you a QR code for two-factor setup, take a screenshot of it. Then click **+ Add account**, choose **Scan QR** and upload the picture.

If you have a secret key instead, choose **Type**, enter the details and click **Add**.

Only accounts that use 6-digit, time-based codes are supported. This is what most websites use.

### Copy a code

Click the copy icon next to the code, then paste it into the website.

### Delete an account

Click **Delete**, then the **✕** next to the account, and confirm. Deleting can't be undone, so turn off two-factor authentication on that website first or make sure you have another way in.

## 💾 Import and Export

**Export** saves all your accounts to one encrypted backup file. You'll need to enter your passcode first.

- Remember the passcode you used. If you change it later, older backups still need the old one
- Backup files can only be opened by this extension, not by other authenticator apps

**Import** can read:

- Backups made by this extension, including older ones that weren't encrypted
- Text files containing `otpauth://` setup links, one per line
- Google Authenticator export links

To use a Google Authenticator export **QR code**, upload it with **Scan QR** instead.

After an import you'll see how many accounts were added and skipped. Before you delete the original file, check that the new codes work.

## 🔒 Passcode and security

- You enter your passcode once after opening the browser. The extension then stays unlocked until you click **Lock** or fully quit the browser
- Closing the extension doesn't lock it. On a Mac, closing the browser window doesn't lock it either, because the browser keeps running
- After every 5 wrong tries in a row, you have to wait 30 seconds. After 1,000 wrong tries, the wait is 24 hours
- Your accounts are encrypted on your device, and your passcode is never saved

**Forgot your passcode?** It can't be recovered. Click **Reset extension** to start again. That deletes every account saved in the extension. You can then restore a backup if you have one and know its passcode.

**Good to know:** a 6-digit passcode helps keep out people who use your computer. It can't fully protect you if someone copies your browser files or a backup file and tries every possible passcode. Keep your computer and your backups secure.

## 🕵️ Privacy

- **Nothing is collected.** No analytics, no trackers and no crash reports
- **Nothing is sent anywhere.** The extension makes no network requests, and QR codes are read on your device
- **No account needed.** There's no sign-up and no cloud storage

Your accounts only leave the extension when you export a backup or copy a code yourself.

For full details, read the [Privacy Policy](./PRIVACY.md).

## ❤️ Support the project

2FA Authenticator will always be free. If you'd like to help, click **Donate** in the extension. Donations are optional and don't unlock anything.

## Contact

Questions or problems? Email [klaus@mikaelsons.com](mailto:klaus@mikaelsons.com)

## License

Open source under the [MIT License](./LICENSE). Copyright (c) 2026 Mikaelsons.

QR codes are read using [jsQR](https://github.com/cozmo/jsQR), under the [Apache 2.0 License](./js/vendor/jsQR.LICENSE).
