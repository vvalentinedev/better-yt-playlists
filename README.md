# Better YT Playlists

A Chrome and Firefox extension that adds **folders** to YouTube. A folder can hold YouTube
playlists, single videos and other folders (up to 8 levels deep). Everything is stored locally in
your browser (`browser.storage.local`) and nothing is sent anywhere. 

![Folders above YouTube's own playlists](docs/screenshots/1-playlists-page.png)

| Save a video straight into a folder | Inside a folder |
| --- | --- |
| ![The folder tree in YouTube's Save dialog](docs/screenshots/2-save-dialog.png) | ![A folder with subfolders and saved videos](docs/screenshots/3-folder-view.png) |
| **"Add to folder…" in a playlist's ⋮ menu** | **Pick the folder** |
| ![The playlist menu with Add to folder](docs/screenshots/4-playlist-menu.png) | ![The folder picker](docs/screenshots/5-move-picker.png) |

<sub>The screenshots are taken on a stand-in YouTube page with made-up content (`npm run screenshots`);
the extension UI in them is the real build.</sub>

See [PLAN.md](PLAN.md) for the architecture and roadmap.

## Install

**Firefox:** install it from [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/better-yt-playlists/).

It isn't in the Chrome Web Store yet, so for Chrome and other Chromium browsers you build it from
source and load it yourself (this works for Firefox too). It takes about five minutes.

### 1. Requirements

- [Git](https://git-scm.com/downloads), or download the source as a ZIP from the repository page.
- [Node.js](https://nodejs.org/) 24 or newer (it includes `npm`). Check with `node --version`.

### 2. Download and build

```sh
git clone <repository-url> better-yt-playlists
cd better-yt-playlists
npm ci
```

Then build for your browser:

```sh
npm run build           # Chrome, Edge, Brave, Opera, Vivaldi → .output/chrome-mv3
npm run build:firefox   # Firefox                             → .output/firefox-mv3
```

### 3a. Chrome, Edge, Brave and other Chromium browsers

1. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
2. Turn on **Developer mode** (top right in Chrome and Brave; left sidebar in Edge).
3. Click **Load unpacked** and select the `.output/chrome-mv3` folder.
4. Optional: pin the extension from the puzzle-piece menu in the toolbar.

The extension stays installed after you restart the browser.

> [!IMPORTANT]
> **Keep the project folder.** The browser loads the extension from `.output/chrome-mv3` every
> time it starts. If you delete or move that folder, the extension stops working.

Chrome may show a "Disable developer mode extensions" notice at startup. That's normal for
extensions not installed from the Web Store; click the **×** to dismiss it.

### 3b. Firefox

Firefox only keeps **signed** add-ons after a restart. Pick one of these:

**Option A: try it out (removed when Firefox closes)**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `.output/firefox-mv3/manifest.json`.

This works on any Firefox, but you have to repeat it after every restart.

**Option B: install permanently (Firefox Developer Edition, Nightly or ESR only)**

Regular Firefox ignores this setting; these editions allow unsigned add-ons.

1. Open `about:config`, search for `xpinstall.signatures.required` and set it to `false`.
2. In the project folder, run `npm run zip:firefox`. This creates
   `.output/better-yt-playlists-<version>-firefox.zip`.
3. Open `about:addons`, click the **⚙** menu → **Install Add-on From File…**, and select that
   `.zip`. If the file picker won't accept it, rename it to end in `.xpi` and try again.

**Both options:** after installing, allow the extension on YouTube. Click the Extensions button
(puzzle piece) in the toolbar, then **Better YT Playlists** → **Always allow on www.youtube.com**.
Without this, Firefox may not let the extension run on YouTube and nothing will appear. The
extension's popup also shows a button to grant access if it's missing.

### 4. Check that it works

1. Sign in to YouTube and open <https://www.youtube.com/feed/playlists>. A **Folders** shelf
   appears above your playlists.
2. On any video, click **Save**. The "Save video to…" dialog shows a **New folder** button at the
   bottom.

If nothing appears, reload the YouTube tab. Tabs that were open before you installed don't have
the extension yet.

### Updating

```sh
git pull
npm ci
npm run build           # or: npm run build:firefox
```

Then reload the extension:

- **Chrome:** click the reload icon (⟳) on its card in `chrome://extensions`.
- **Firefox, Option A:** click **Reload** in `about:debugging`.
- **Firefox, Option B:** run `npm run zip:firefox` and install the new `.zip` the same way. It
  replaces the old version.

Your folders are kept across updates. To be safe, export a backup first from the extension's
settings.

### Uninstalling

Remove the extension from the browser's extensions page. **This deletes all your folders.** To
keep them, use **Settings → Export backup** first, or have **Automatic backups** turned on (check
the last backup's time, or click **Back up now**). After reinstalling, use **Import backup** with
the newest file.

## Using it

- **Your playlists page** (`/feed/playlists`): the Folders shelf lists your top-level folders. To
  file a playlist, hover its tile and click the folder chip, or open a folder and use **Add
  playlists**.
- **Inside a folder** (`#btyp-folder=…` in the address bar): breadcrumbs, subfolders, playlists and
  videos. Use **Edit** to change the name, color and emoji. Also: **New subfolder**, **Play all**,
  and the **⋮** menu to move or delete the folder. Drag items to reorder them.
- **The Save dialog:** playlists are grouped under your folders. The checkbox on a folder row saves
  the video directly into that folder. **+** on a folder row creates a subfolder or a playlist
  inside it, and **New folder** at the bottom creates a folder (and saves the video there).
- **Toolbar popup:** a quick overview, links to your top-level folders and to Settings.
- **Automatic backups** (Settings, off by default): saves your folders to
  `Better YT Playlists/better-yt-playlists-<date>-<id>.json` in your Downloads folder, at most every
  10 minutes after a change and one file per day (plus an extra one when the data shrank
  or another program has the file open). Old
  files are never deleted; remove the ones you don't need.
- **Settings:** export and import backups, choose whether filed playlists stay visible in
  YouTube's grid, and delete all data.

The extension's menus follow YouTube's light or dark appearance automatically.

### Troubleshooting

YouTube changes its page layout from time to time, which can break parts of the extension. If
something doesn't show up:

1. Open the extension's **Settings** and turn on **Debug logging**.
2. Reload YouTube, open the browser's developer console (F12) and look for lines starting with
   `[btyp]`.
3. Report them in an issue, along with what you clicked.

All selectors for YouTube's markup live in `src/youtube/selectors.ts`.

## Development

```sh
npm ci
npm run dev            # Chrome with hot reload (opens a separate browser profile)
npm run dev:firefox    # Firefox with hot reload
npm test               # unit tests (Vitest)
npm run typecheck
npm run verify         # typecheck + unit + e2e in Chrome and Firefox (run before every commit)
npm run screenshots    # README/store screenshots → docs/screenshots (add `-- chrome` for Chrome)
```

### End-to-end tests

The e2e suites load the built extension into **Chrome for Testing** and **Firefox** (both are
downloaded into `.e2e/cache` on the first run; your installed browsers are never touched).

```sh
npm run e2e                                  # fake youtube.com, both browsers, headless (~30 s)
npm run e2e -- --project fixture-firefox     # one browser
E2E_HEADED=1 npm run e2e                     # watch it run
npm run e2e:login -- chrome                  # once per browser: sign in to the TEST account
npm run e2e:live                             # real YouTube, signed-in test account, headed
```

- **Fixture suite** (`tests/e2e/fixture/`): a fake youtube.com served by request interception
  (`tests/e2e/support/fake-youtube.ts`), so content scripts, the MAIN-world bridge and storage
  run exactly as on YouTube, with no network and no account.
- **Live suite** (`tests/e2e/live/`): real YouTube. It only writes the extension's own local
  data; it never changes the account's playlists. Use a dedicated test Google account, never
  your main one. `e2e:login` opens the browser without automation so Google's sign-in works;
  the signed-in profile stays in `.e2e/profiles/` (gitignored). Re-run it if the session expires.
- Screenshots of every step land in `test-results/e2e/<browser>/`.

Icon sources are in `assets/` (purple folder; 32, 64, 128 px). `public/icons/` holds the copies the manifest uses (16 and 48 are downscaled from the 32 and 64 px sources).

## Packaging

```sh
npm run zip            # Chrome Web Store zip
npm run zip:firefox    # addons.mozilla.org zip, plus the sources zip reviewers ask for
```

Both write to `.output/`.

Releases are published from GitHub Actions when a version tag is pushed: see
[RELEASING.md](RELEASING.md). `npm run release -- patch|minor|major` cuts one.
