# Better YT Playlists

A Chrome and Firefox extension that adds **folders** to YouTube. A folder can hold YouTube
playlists, single videos and other folders (up to 8 levels deep). Everything is stored locally in
your browser (`browser.storage.local`) and nothing is sent anywhere. 

<img width="716" height="500" alt="better-yt-playlists" src="https://github.com/user-attachments/assets/4ff40f31-c639-46de-aabb-608275757b44" />


See [PLAN.md](PLAN.md) for the architecture and roadmap.

## Install

The extension isn't in the Chrome Web Store or on addons.mozilla.org yet, so you build it from
source and load it yourself. This takes about five minutes.

### 1. Requirements

- [Git](https://git-scm.com/downloads), or download the source as a ZIP from the repository page.
- [Node.js](https://nodejs.org/) 20 or newer (it includes `npm`). Check with `node --version`.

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
keep them, use **Settings → Export** first, then import the file after reinstalling.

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
```

Icons are generated by `node scripts/gen-icons.mjs`.

## Packaging

```sh
npm run zip            # Chrome Web Store zip
npm run zip:firefox    # addons.mozilla.org zip, plus the sources zip reviewers ask for
```

Both write to `.output/`.
