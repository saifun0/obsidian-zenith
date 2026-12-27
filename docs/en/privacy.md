# Privacy

[← Documentation](../../README.md) · **English** · [Русский](../ru/privacy.md)

The weather widget finds your place from a **city** you type (looked up with Open-Meteo's
geocoding), or from the device's own location, which `api.bigdatacloud.net` then names. A
guess from your IP address, sent to `ipapi.co`, happens only if you switch it on. Forecasts,
and air quality when it is shown, come from Open-Meteo, which receives the coordinates. No API
keys are required and results are cached locally.

Prayer times, in calendar mode, come from `api.aladhan.com`: it receives the location
rounded to about a kilometre, the calculation settings and the device's time zone — once a
year per place and method. In calculated mode prayer times make no requests.

The content library makes no requests of its own. A cover given as a link is loaded from
that address whenever it is shown, like any image in a note.

File sync talks only to the remote storage you connect yourself — Dropbox, OneDrive, an S3
bucket or a WebDAV server — and can encrypt both file contents and filenames end-to-end before
anything leaves the device (see [Encrypted sync](encryption.md)). Settings sync makes no
network requests of its own: it writes per-device files inside the plugin folder so your
existing vault sync (or Zenith's file sync) carries them.

To join edits made on two devices, Zenith keeps on each of them a copy of the text of your notes and
canvases as it was after the last sync. It lives in Obsidian's own data rather than in the vault, is
never sent anywhere, and is not encrypted — as the notes on your disk are not. Turn file sync off and
the copy is deleted.

### Dropbox

You connect Dropbox yourself, on Dropbox's own page; Zenith never sees your password. With **App
folder** access it reaches only its own folder in `Apps` and nothing else in your Dropbox. There it
lists, downloads, uploads and deletes files, and only to keep your vault the same on your devices.

Files travel straight between your device and Dropbox. Zenith has no server in between, and its
author cannot see your files or your account. To check the connection Zenith asks Dropbox for your
account; the name and email in the answer are not shown, stored or sent anywhere. It stores the
account's ID, to notice when a different account is connected.

While Obsidian is open and automatic sync is on, Zenith asks Dropbox whether anything has changed: all
the time on a computer, twice a minute on a phone with the app on screen. The request holds only a
mark of how far the list has been read.

The access token stays on your device: in Obsidian's secret storage from Obsidian 1.11.4, in the
plugin's `data.json` before that. **Disconnect this device** removes the token from it; your files stay
in Dropbox. To withdraw the access itself, remove the app in Dropbox under *Settings → Connected
apps*.

If you connect through Zenith's own Dropbox app rather than one you registered, Dropbox shows the
author usage statistics for the app: how many people use it and how much.

### Updates and feedback

When Obsidian starts, Zenith reads its own `manifest.json` from `raw.githubusercontent.com`,
the file Obsidian's plugin directory reads, to see whether a newer version is out. The request
carries nothing about you or your vault. *Check for updates* switches it off.

If you open **Share feedback** and press **Send feedback**, Zenith sends what you wrote to
`saifun.space/api/feedback`. Nothing is ever sent in the background. When *Include version &
active modules* is left ticked, only Zenith's version, Obsidian's version, platform
(`desktop` / `mobile`), interface language and active module IDs are attached — never vault
names, folder paths or note contents. The one-time five-day invitation makes no network
requests and can be switched off under *Settings → Vault → Feedback invitation*.
