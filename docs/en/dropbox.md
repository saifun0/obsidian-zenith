# Setting up Dropbox

[← Documentation](../../README.md) · **English** · [Русский](../ru/dropbox.md)

Zenith connects to Dropbox through an app you register yourself; since 0.7.0 no app key
ships with the plugin. It takes about two minutes — and note step 5: the app needs the
redirect URI added, or authorization fails before it starts.

Coming from an earlier version with the **Dropbox app key** field left empty? Those builds
used a shared registration that 0.7.0 no longer carries. Register an app below, put its key
in the field, then disconnect and connect again.

1. Open <https://www.dropbox.com/developers/apps> and choose **Create app**.
2. Pick **Scoped access**.
3. Pick the access type:
   - **App folder** — recommended. Zenith can only ever see `/Apps/<your app name>/`, so a
     mistake cannot reach the rest of your Dropbox.
   - **Full Dropbox** — only if the vault has to live somewhere that already exists.
4. Give it a name. Dropbox app names are globally unique, so `zenith-yourname` rather than
   `zenith`.
5. Under **OAuth 2 → Redirect URIs**, add `obsidian://zenith-dropbox` and press **Add**.
   This is what lets the browser hand the authorization straight back to Obsidian instead
   of making you copy a code — and unlike a `localhost` redirect it works on a phone too.
   Leave **Allow public clients (Implicit Grant & PKCE)** on **Allow**.
6. Go to the **Permissions** tab and tick all four of:

   | Scope | What Zenith does with it |
   | --- | --- |
   | `account_info.read` | Confirm the connection works, for the **Test** button |
   | `files.metadata.read` | List the folder and check a single file |
   | `files.content.read` | Download |
   | `files.content.write` | Upload and delete |

   Then press **Submit** at the bottom. It is easy to miss, and nothing is saved without it.
7. Back on the **Settings** tab, copy the **App key**. Not the App secret — Zenith
   authorizes with PKCE and never sends a secret, which is what lets it run on a phone.

Then in Obsidian, under **Settings → Zenith → Sync**:

8. Turn on **Sync note files** and choose **Dropbox** as the backend.
9. Paste the App key into **Dropbox app key**.
10. Set **Folder in the account** — with App-folder access this is relative to
   `/Apps/<your app name>/`. Leave it empty to use that folder directly. If you are
   turning on encryption, this has to be a folder with nothing in it.
11. Press **Connect**. Dropbox opens in your browser; approve the app and it returns you
    to Obsidian on its own. If it does not — some desktops hand custom links nowhere — use
    **The browser did not bring me back**, which starts the flow again with the code shown
    on screen for you to copy.
12. Press **Test connection**, then **Preview** — and read the plan before applying it. The
    first run always asks, whatever it contains.

## When it syncs

While Obsidian is open, edits travel by themselves:

- **Your edit** goes five seconds after you stop typing, or once a minute while you do not stop.
- **An edit on another device** reaches a computer within a few seconds, and a phone within a minute.
- **A note you are typing in** is left alone until you pause.
- **A renamed file** is renamed on your other devices too, not uploaded again. An edit made there
  under the old name in the meantime ends up in the same file.
- **When you leave the app,** what has not been sent goes at once, as far as there is time: a phone
  may stop it at any moment. The rest follows when you come back.

With Obsidian closed nothing syncs: plugins cannot do that. With OneDrive, S3 and WebDAV edits
arrive less often — on a timer and on returning to the window.

## Why a client id can ship at all

An OAuth `client_id` is not a secret. RFC 8252 starts from the position that a native app
cannot keep one, and PKCE exists so a published id is still safe to authorize against: the
code it yields is useless without a verifier that never leaves the device. Every desktop
application talking to these providers has its id in the binary.

What a shared registration costs is shared fate — provider limits apply partly per app, a
registration can be throttled, and a development-status Dropbox app is capped on linked
accounts until it has been through review. That is what the override is for.

## If it does not work

**"This Dropbox app is not allowed to …"** — a permission is missing. Add it in the
Permissions tab, press Submit, then **Disconnect and Connect again** in Zenith: an
authorization already granted does not pick up permissions added afterwards. This is the
single most common way to get stuck.

**"Dropbox rejected the connection — authorize again"** — the stored token is dead.
Disconnect and connect again.

**The browser shows an error about the redirect URI.** `obsidian://zenith-dropbox` is
missing from the app's Redirect URIs, or was typed differently — Dropbox compares it
exactly. Add it, or use **The browser did not bring me back** to authorize by copying the
code instead.

**The app is in "Development" status.** That is fine and needs no application: development
apps work fully, for up to 500 linked accounts. Only publishing to other people needs
production status.

**Sync feels slow, or a lot of files fail.** Lower **Parallel transfers**. Zenith already
waits out Dropbox's rate limiting rather than failing the file, but fewer transfers at
once means it has less to wait out.

## Two versions of one note

When different places of one note were changed on two devices — different paragraphs, tasks or
properties — Zenith joins the edits into one note. On a canvas it does the same with cards and arrows.
Two versions are left only when the same paragraph was rewritten in two ways, or when a note of one
name was made on both devices before they first synced.

Then both are kept. The window **Two versions of a note** sets them side by side and asks only where they differ: one, the other or both. Until you
press **Join**, nothing changes.
