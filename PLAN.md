# Better YT Playlists — Plan

A cross-browser extension (Chrome + Firefox) that adds **folders** on top of YouTube's native playlists. Example: a user creates a *Science* folder. Inside it they keep their *Biology*, *Physics* and *Psychology* playlists, a nested *Lectures* folder, and a few single videos saved straight into the folder.

A folder can contain three kinds of items:
- **Subfolders.** Folders nest to any useful depth.
- **YouTube playlists**, as references to the real playlists on the user's account.
- **Single videos**, saved directly into the folder without being in any playlist.

The extension never changes the user's playlists on YouTube's servers. Folders, the folder tree and the videos saved into folders exist only in the extension and are stored locally in the browser. YouTube still handles all playlist data (videos, privacy, order). We only organize it and add a light layer on top.

---

## 1. Goals and non-goals

### Goals
- **Looks native.** Every UI piece we add should look like YouTube made it: same fonts, spacing, colors, icons, light/dark theme and motion.
- **Three core flows:**
  1. **Save dialog:** when the user clicks *Save* on a video, the "Save video to…" dialog shows the folder tree. Each folder has its own checkbox to save the video **directly into the folder**, with that folder's playlists and subfolders grouped beneath it. The user can create a new folder (at the top level or inside another one) and save the video into it without leaving the dialog.
  2. **Playlists page** (`/feed/playlists` and the Library/You page): shows the user's top-level folders next to (or above) the native playlist grid.
  3. **Folder view:** opening a folder shows breadcrumbs, its subfolders, its playlists and its videos. From there the user can edit it: rename, change color, move it to another parent, reorder or remove items, delete it.
- **Local-first.** No account, no server, no telemetry.
- **Works in both browsers** from one codebase and one build command.

### Non-goals (v1)
- Syncing folders across devices. We keep the door open for it (see the "Later" section of §8).
- Changing YouTube playlists themselves (creating/deleting playlists through YouTube's internal API, reordering videos inside a YouTube playlist).
- Keeping saved videos' metadata up to date in the background. Metadata is captured at save time and refreshed opportunistically (see §5.2).
- `m.youtube.com`, YouTube Music, YouTube Kids, the TV app.

---

## 2. Key technical decisions

| Decision | Choice | Why |
|---|---|---|
| Manifest | **Manifest V3** for both browsers | Chrome requires it. Firefox has supported it since v109. |
| Build tool | **[WXT](https://wxt.dev)** (Vite-based) | Builds a correct manifest for each browser from one config (e.g. `background.service_worker` vs `background.scripts`, `browser_specific_settings` for Firefox). Gives a unified `browser.*` API, hot reload in both browsers, and zip packaging for both stores. |
| Language | **TypeScript** (strict) | YouTube's DOM is fragile, and the folder tree has invariants (no cycles, single parent). Types and tests around both catch mistakes early. |
| UI rendering | **Preact** rendered into **Shadow DOM** roots | Small (~4 KB). Shadow DOM keeps YouTube's CSS out of our components and ours out of theirs. YouTube's `--yt-spec-*` CSS custom properties still pass into the shadow root, so theming comes for free. (We avoid Lit/custom elements because `customElements` is unavailable in Chrome content-script isolated worlds.) |
| Storage | **`browser.storage.local`** (not `window.localStorage`), split across a few keys | See §5.1. Still 100 % local to the browser. |
| Testing | **Vitest** (unit) + **WebdriverIO** e2e in Chrome for Testing and Firefox: a fake youtube.com built from our fixtures, plus a live suite on real YouTube with a dedicated test account | Playwright can't load extensions in Firefox; WebdriverIO drives both browsers (Chrome via `--load-extension`, Firefox via WebDriver BiDi `webExtension.install`). |
| Lint / format | ESLint + Prettier, plus `web-ext lint` for the Firefox build | |

---

## 3. Architecture overview

```
┌──────────────────────────── youtube.com tab ────────────────────────────┐
│                                                                          │
│  MAIN world (page context)            ISOLATED world (content script)    │
│  ┌───────────────────────┐            ┌────────────────────────────────┐ │
│  │ bridge.ts             │  window    │ App controller                 │ │
│  │ - playlist IDs from   │ postMessage│ - SPA navigation listener      │ │
│  │   component data      │◄──────────►│ - page adapters (one per view) │ │
│  │ - video ID + metadata │            │   • SaveDialogAdapter          │ │
│  │   for the open Save   │            │   • PlaylistsPageAdapter       │ │
│  │   dialog              │            │   • FolderViewAdapter          │ │
│  │ - ytcfg (active       │            │   • WatchPageAdapter (meta     │ │
│  │   account/channel)    │            │     refresh)                   │ │
│  └───────────────────────┘            │ - Preact UI in shadow roots    │ │
│                                       │ - FolderStore (cached + events)│ │
│                                       └──────────────┬─────────────────┘ │
└──────────────────────────────────────────────────────┼───────────────────┘
                                                       │ browser.storage.local
                                                       │ (+ storage.onChanged)
                        ┌──────────────────────────────┴──────────────┐
                        │ Popup / Options page                        │
                        │ - quick folder overview, settings           │
                        │ - export / import JSON backup               │
                        └─────────────────────────────────────────────┘
```

- **Background script: automatic backups only** (`entrypoints/background.ts`, `core/auto-backup.ts`). Opt-in; writes JSON files with the optional `downloads` permission, timed with `alarms`.
- **Nothing else needs a background script.** Content scripts and extension pages can all reach `storage.local` directly. `storage.onChanged` keeps several open YouTube tabs in sync. We add a background script only if a later feature needs one (context menus, sync).
- **Two content scripts:**
  - **Isolated world (main logic):** safe from page scripts and has the extension APIs.
  - **MAIN world bridge (small):** isolated-world scripts can't read the JS properties YouTube's components hold. Examples: playlist IDs on save-dialog rows, and the ID, title, channel and duration of the video the Save dialog was opened for. The bridge reads those values and passes them over with `window.postMessage`, using a namespaced message type and origin checks. It is declared with `"world": "MAIN"` (Chrome 111+, Firefox 128+).

### 3.1 Dealing with YouTube's SPA
YouTube never fully reloads pages, so the extension must react to in-app navigation:
- Listen for `yt-navigate-finish` (plus `popstate` and `hashchange` as fallbacks) and route to the right adapter based on `location.pathname` / `location.hash`.
- Use **scoped `MutationObserver`s** to detect when dialogs and grids render. Each adapter observes the smallest container it can and disconnects on teardown.
- Each adapter has a `mount()` / `unmount()` lifecycle and must be **idempotent**: it can run many times on the same DOM without creating duplicates. Injected nodes carry a `data-btyp` marker attribute.

### 3.2 Isolating YouTube's DOM (the most important rule)
YouTube changes its markup often. The save dialog alone has moved from `ytd-add-to-playlist-renderer` to the newer `yt-*-view-model` components. To contain the damage:
- **All selectors and DOM reading live in `src/youtube/selectors.ts` and the adapters.** Nothing else touches YouTube's DOM.
- Each adapter supports **several markup variants** (current and legacy). It degrades gracefully: if it can't recognize the page, it shows nothing rather than a broken UI, and logs a debug warning.
- Keep **HTML fixtures** of each supported variant in `tests/fixtures/` so a markup change becomes a failing test we can fix in one place.

### 3.3 Knowing which video the Save dialog is for
Saving a video directly into a folder means we need its **video ID** and some display metadata. The Save dialog can open from many places, so we resolve the video by context, in this order:
1. **The dialog's own data**: the bridge sees the `playlist/get_add_to_playlist` request (its `videoIds`) and response (playlist IDs, titles, saved state) that YouTube makes when the dialog opens. This is the most reliable source.
2. **The last "⋮"/Save button the user clicked:** we record which video tile, Short or watch page it belongs to (capture-phase click listener, link `href` → `v=` / `/shorts/<id>`).
3. **The current watch or Shorts page** (`ytInitialPlayerResponse.videoDetails` through the bridge, or the URL).

If none of these works, the folder checkboxes are disabled with a tooltip ("Couldn't identify this video"), but folder grouping of playlists keeps working.

---

## 4. UX design per flow

### 4.1 Flow 1: "Save video to…" dialog
The dialog becomes a **collapsible tree**:

```
Save video to…
 ☐ Watch later
 ▾ 📁 Science                          ☑   ← folder checkbox = video saved directly in "Science"
     ▸ 📁 Lectures                     ☐
       ☐ Biology            (playlist)
       ☑ Physics            (playlist)
       ☐ Psychology         (playlist)
 ▸ 📁 Music                            ☐
 ─ Unsorted ─
   ☐ Cooking                (playlist)
 ＋ New playlist     ＋ New folder
```

- **Grouping without rebuilding:** we keep YouTube's own playlist rows, so the native checkbox still does the real save to a YouTube playlist. We add **folder header rows** (chevron, folder color/icon, name, and a checkbox styled like YouTube's) and reorder the native rows beneath their folder with CSS `order` in the list container. We avoid moving nodes YouTube's framework manages, which can break its rendering.
- **Folder checkbox:** checking it saves the current video **directly into that folder** (extension storage). Unchecking it removes the video from that folder. It behaves exactly like a playlist checkbox, and a short toast confirms the change ("Saved to Science", with undo).
- **Nesting:** subfolders render as indented children of their parent. Indentation stops growing after a few levels so deep trees still fit the narrow dialog. Collapse state is remembered per folder. Folders on the path to anything that already contains the video (directly or through a checked playlist) start expanded, and a subtle "saved here" dot marks them while collapsed.
- **Unsorted:** playlists not in any folder appear in an **"Unsorted"** group at the bottom (or top, as a setting), in YouTube's original order.
- **"New folder"** sits next to YouTube's "New playlist" button and is styled the same way. It opens an inline form: name, color, and **parent folder** (defaults to the folder the user last expanded, or top level). A **"Save video here"** checkbox is on by default, so creating a folder and saving the video into it is one step.
- **Per-folder "+" menu** on each folder header:
  - *New subfolder*
  - *New playlist here*: starts YouTube's native "New playlist" flow. When the new playlist row appears, we assign it to this folder automatically.
- **Move playlist to folder:** kebab menu on a playlist row → folder tree picker (drag-and-drop in a later phase).

### 4.2 Flow 2: Playlists page
- On `/feed/playlists`, inject a **"Folders" shelf** above the native grid. It shows only **top-level folders** and uses the same tile size and grid layout as playlist tiles. A folder tile shows a 2×2 mosaic of thumbnails from its contents (playlists first, then videos), a color accent, the name and a summary like "3 folders · 4 playlists · 12 videos".
- A **"New folder"** tile/button at the end of the shelf.
- Setting: **"Hide playlists that are in a folder"** from the native grid (on by default), so the page reads like a file browser.
- On the You/Library page's "Playlists" shelf, add a small "Folders" chip or link that leads to the full view.

### 4.3 Flow 3: Folder view and editing
- Route: `/feed/playlists#btyp-folder=<folderId>`. A hash fragment doesn't confuse YouTube's router, survives reloads, and works with back/forward. Each nested folder has its own URL, so back/forward moves through the tree naturally.
- While a folder is open, we hide the native grid and render our own view:
  - **Breadcrumbs:** `Playlists › Science › Lectures`. Each part is clickable, and a long path collapses the middle into "…".
  - **Header** (styled like a YouTube playlist header): name, color/icon, item counts, **Edit** button, and **Play all** for the folder's videos (see below).
  - **Folders section:** subfolder tiles (same design as the shelf).
  - **Playlists section:** YouTube-style tiles that link to the real playlist pages.
  - **Videos section:** YouTube-style video rows/tiles (thumbnail, duration, title, channel, "added on" date) that link to `/watch?v=…`, each with a menu: *Remove from folder*, *Move/copy to folder…*, *Save to playlist* (opens YouTube's native dialog).
  - Empty sections are hidden, and an empty folder shows a friendly empty state with "New subfolder" and "How to add videos" hints.
- **Edit modal** (YouTube-style):
  - Rename
  - Color (a fixed palette that looks good in light and dark themes, plus a custom picker)
  - Optional emoji/icon
  - **Move to…** (tree picker; it can't pick the folder itself or any of its descendants)
  - Reorder subfolders, playlists and videos within their sections (drag handle + keyboard up/down)
  - Add playlists (picker from the known-playlist index) or remove items
  - **Delete folder.** If it has contents, the user chooses either:
    - *Move contents to parent folder* (the default), or
    - *Delete folder and everything in it*: subfolders are removed recursively, their playlists become "Unsorted" and their saved videos are removed from them. **Nothing on YouTube is ever deleted.**

    The confirmation shows exact counts, and an **undo** toast follows.
- **Play all (videos):** opens the folder's direct videos in order through YouTube's `watch_videos?video_ids=…` URL, which makes a temporary queue. This URL is undocumented and capped at about 50 videos, so the feature is behind a capability check, with "Play first 50" wording when there are more.

### 4.4 Visual consistency checklist
- Use YouTube's CSS variables only (`--yt-spec-text-primary`, `--yt-spec-text-secondary`, `--yt-spec-base-background`, `--yt-spec-10-percent-layer`, `--yt-spec-call-to-action`, …). **No hard-coded colors** except folder accent colors.
- Font: `"Roboto", "Arial", sans-serif` with YouTube's type scale. Copy YouTube's border radius (12 px tiles, 8 px menus) and spacing.
- Video rows/tiles in folders reuse YouTube's proportions (16:9 thumbnails, duration badge bottom-right).
- Icons: Material Symbols–style SVGs that match YouTube's outline icons (folder, folder-open, create-new-folder, drive-file-move, palette, drag).
- Follow the theme automatically. `ui/theme.ts` detects light/dark (`html[dark]`, then the page's background color, then `prefers-color-scheme`), watches for live switches, and tags every shadow host with `data-theme`. `ui.css` prefers YouTube's `--yt-spec-*` variables and falls back to a matching light or dark palette and `color-scheme`, so native selects, checkboxes and scrollbars match too. Respect `prefers-reduced-motion`.
- Accessibility: the save-dialog tree uses `role="tree"`/`treeitem` with `aria-expanded` and `aria-level`, arrow-key navigation, focus traps in modals, and full keyboard support everywhere.

---

## 5. Data layer

### 5.1 Why `browser.storage.local` rather than `localStorage`
Both keep data only on the user's machine. `window.localStorage` in a content script is **YouTube's own** localStorage, which has these problems:
- It's shared with YouTube's scripts, and it is **wiped when the user clears cookies/site data for youtube.com**, a common action that would silently delete every folder and every saved video.
- The popup and options pages can't read it (they run on a different origin).
- It only holds strings, it's synchronous, it's limited to about 5 MB, and it has no change events for keeping multiple tabs in sync.

`browser.storage.local` is still local-only. It survives clearing site data, every part of the extension can reach it, it fires `onChanged`, and its quota is ample (10 MB, or unlimited with the `unlimitedStorage` permission). The only permission it needs is `"storage"`, which shows no install warning. Each saved video costs roughly 200–300 bytes, so 10 MB holds tens of thousands of saved videos. We'll add `unlimitedStorage` only if real usage gets close to the limit.

### 5.2 Schema (versioned)
The data is split across a few storage keys, so saving a video doesn't rewrite the whole folder tree and vice versa:

| Key | Contents |
|---|---|
| `btyp:meta` | `{ schemaVersion }` |
| `btyp:folders` | the folder tree |
| `btyp:videos` | metadata for every video saved in at least one folder |
| `btyp:playlists` | cache of playlists seen on YouTube |
| `btyp:ui` | collapse state, last-used parent folder |
| `btyp:settings` | user settings |

```ts
type FolderId = string;   // nanoid
type PlaylistId = string; // YouTube list ID: "PL…", plus specials "WL", "LL"
type VideoId = string;    // 11-char YouTube video ID

// btyp:folders
interface FolderTree {
  folders: Record<FolderId, Folder>;
  rootFolderIds: FolderId[];          // ordered top-level folders
}

interface Folder {
  id: FolderId;
  name: string;
  color: string;                      // hex
  icon?: string;                      // emoji or icon key
  parentId: FolderId | null;          // null = top level
  childFolderIds: FolderId[];         // ordered subfolders
  playlistIds: PlaylistId[];          // ordered; a playlist is in at most ONE folder
  videos: FolderVideo[];              // ordered; videos saved directly in this folder
  createdAt: number;
  updatedAt: number;
}

interface FolderVideo {
  videoId: VideoId;
  addedAt: number;
}

// btyp:videos (shared, so a video saved in several folders is stored once)
interface VideoMeta {
  title: string;
  channelName: string;
  channelId?: string;
  durationSeconds?: number;
  capturedAt: number;                 // when the metadata was last refreshed
  unavailable?: boolean;              // set when we learn it was deleted/made private
}
// Thumbnails aren't stored: derived from the ID (i.ytimg.com/vi/<id>/mqdefault.jpg).

// btyp:playlists
interface PlaylistMeta {
  title: string;
  thumbnailUrl?: string;
  videoCount?: number;
  lastSeenAt: number;                 // for detecting playlists deleted on YouTube
}

// btyp:settings
interface Settings {
  hideFolderedPlaylistsInGrid: boolean;
  unsortedPosition: "top" | "bottom";
}
```

**Membership rules:**

| Item | How many folders can contain it | Why |
|---|---|---|
| Folder | exactly one parent (or top level) | It's a tree, so there are no cycles and breadcrumbs are unambiguous. |
| Playlist | at most one folder | Keeps the save dialog's grouping unambiguous. A playlist "lives" somewhere. |
| Video | **any number of folders** | Works like YouTube playlists, where one video can be in many. The save dialog uses checkboxes for exactly this. A video appears at most once per folder. |

**Tree invariants.** The store enforces these and unit tests cover them:
- `parentId` and the parent's `childFolderIds` always agree. Every folder is reachable from `rootFolderIds` exactly once.
- Moving a folder into itself or into one of its descendants is rejected.
- **Maximum depth: 8 levels** (a constant). This is deep enough for real use and keeps the UI and recursion bounded. The UI disables invalid targets in tree pickers.
- A repair pass runs at load time. Orphaned folders go to the top level and dangling references are dropped, so corrupted or hand-edited imports never crash the UI.

**Video metadata lifecycle:**
- **Captured at save time** from the Save dialog context (§3.3).
- **Refreshed opportunistically**: when the user opens a saved video's watch page, `WatchPageAdapter` updates its title, channel and duration, and clears `unavailable`.
- **Unavailable videos:** if the watch page shows the video is unavailable (or the thumbnail is YouTube's placeholder), mark it `unavailable` and show it greyed out with a remove action. Never delete it silently.
- **Garbage collection:** when the last folder holding a video removes it, its `VideoMeta` entry is deleted.

**Playlist identity:** folders reference **playlist IDs, never titles**, because titles change. IDs come from tile links (`?list=…`) on the playlists page and from the MAIN-world bridge in the save dialog. If an ID can't be found, matching by title is a fallback, flagged in code as best-effort. Stale playlists (not seen for a long time, or reported missing) show as "Unavailable" with a remove action.

### 5.3 Store module
- `FolderStore` is a small typed API on top of the storage keys. It keeps an in-memory cache, applies writes immediately, and persists them with a short debounce (only the keys that changed).
  - Folders: `createFolder(parentId?)`, `renameFolder`, `setColor`, `setIcon`, `moveFolder(id, newParentId, index)`, `reorderChildren`, `deleteFolder(id, { mode: "moveContentsUp" | "recursive" })`
  - Playlists: `assignPlaylist(playlistId, folderId | null)`, `reorderPlaylists`
  - Videos: `addVideo(folderId, videoId, meta)`, `removeVideo`, `moveVideo`, `copyVideo`, `reorderVideos`, `foldersContainingVideo(videoId)`
  - Queries: `getPath(folderId)` (breadcrumbs), `getSubtree`, `countsFor(folderId)`
- Every mutation returns an **undo** function that restores the slices it changed (a snapshot), so the UI can offer undo (delete, move, remove).
- Subscribes to `storage.onChanged` so every tab and the popup stay in sync.
- **Migrations:** a `migrations/` folder keyed by `schemaVersion`. It runs on load and on `runtime.onInstalled` (update), with unit tests for each step.
- **Export/Import:** one JSON file holding all keys and `schemaVersion`, from the options page. *Replace* or *Merge* (merge matches folders by ID, unions video membership, and re-runs the repair pass). This matters a lot because the data is local-only.

### 5.4 Multiple YouTube accounts
One browser profile may switch between Google accounts or brand channels, each with different playlists. **v1:** one shared namespace. Playlists from other accounts show as unavailable, while folders and saved videos (which don't depend on the account) work the same for every account. **v1.x:** optionally namespace the store by the active channel/account ID, read from `ytcfg` through the bridge.

---

## 6. Cross-browser compatibility

| Concern | Handling |
|---|---|
| `chrome.*` vs `browser.*` | WXT's `browser` export (promise-based) works in both. |
| Background script key | WXT emits the right key per browser. Chrome's service worker has no `URL.createObjectURL`, and Firefox refuses to download `data:` URLs, so backups use whichever works. |
| Firefox add-on ID | `browser_specific_settings.gecko.id` is the UUID `{2d571678-e563-4f90-94be-d465562d1a4a}` (required for `storage` in MV3; permanent once on AMO). `data_collection_permissions: { required: ["none"] }` is declared, as AMO requires for new add-ons. |
| Firefox host permissions | In Firefox MV3, host permissions can be optional or user-revocable. Detect missing access and show a "Grant access to youtube.com" prompt in the popup. |
| Minimum versions | Chrome 111+ (`world: "MAIN"`). Firefox 140+ (current ESR, first version with `data_collection_permissions`; `world: "MAIN"` needs 128), Firefox for Android 142+. |
| Packaging | `wxt zip` and `wxt zip -b firefox`. Firefox also needs a sources zip for AMO review, because the code is bundled. |

**Permissions (minimal):** `"storage"`, `"alarms"` (no warning), optional `"downloads"` (requested when the user turns on automatic backups) and host access to `*://www.youtube.com/*` (through content-script `matches`). Thumbnails load from `i.ytimg.com` as plain `<img>` tags in the YouTube page, so they need no extra permission.

---

## 7. Project structure

```
better-yt-playlists/
├─ PLAN.md
├─ README.md
├─ package.json
├─ wxt.config.ts               # manifest + per-browser overrides
├─ tsconfig.json
├─ .eslintrc / .prettierrc
├─ public/
│  └─ icons/                   # 16/32/48/128 px extension icons
├─ src/
│  ├─ entrypoints/
│  │  ├─ youtube.content/      # isolated-world content script (app controller)
│  │  │  └─ index.ts
│  │  ├─ youtube-bridge.content.ts   # MAIN-world bridge
│  │  ├─ popup/                # small overview + settings shortcut
│  │  └─ options/              # settings, export/import, about
│  ├─ core/
│  │  ├─ model.ts              # types from §5.2
│  │  ├─ store.ts              # FolderStore (cache, persistence, undo)
│  │  ├─ tree.ts               # pure tree ops: move, cycle/depth checks, paths, repair
│  │  ├─ videos.ts             # video membership + metadata GC
│  │  ├─ migrations/
│  │  └─ ids.ts
│  ├─ youtube/
│  │  ├─ selectors.ts          # ALL YouTube selectors, per markup variant
│  │  ├─ navigation.ts         # SPA routing (yt-navigate-finish, hash routes)
│  │  ├─ bridge-client.ts      # typed postMessage protocol with the MAIN world
│  │  ├─ video-context.ts      # "which video is this Save dialog for?" (§3.3)
│  │  ├─ theme.ts              # dark/light detection helpers
│  │  └─ adapters/
│  │     ├─ save-dialog.ts
│  │     ├─ playlists-page.ts
│  │     ├─ folder-view.ts
│  │     └─ watch-page.ts      # metadata refresh for saved videos
│  ├─ ui/
│  │  ├─ mount.ts              # create a shadow root + render Preact into it
│  │  ├─ styles/               # tokens mapped to --yt-spec-* vars
│  │  ├─ icons/
│  │  └─ components/           # FolderTile, FolderTreeRow, VideoRow, Breadcrumbs,
│  │                           # FolderPicker, EditFolderModal, ColorPicker,
│  │                           # Toast (with undo), ConfirmDialog, …
│  └─ lib/                     # debounce, logger (debug flag), i18n helper
├─ tests/
│  ├─ unit/                    # tree ops, store, video membership, migrations, import/merge
│  ├─ fixtures/                # saved YouTube HTML per markup variant
│  └─ e2e/                     # WebdriverIO: fixture/ (fake youtube.com) and live/ (real YouTube)
└─ _locales/
   └─ en/messages.json         # browser.i18n strings (more languages later)
```

---

## 8. Roadmap

Each phase ends with something usable that has been tested in **both** browsers.

### Phase 0: Scaffolding
- [x] Initialize WXT + TypeScript + Preact.
- [ ] Set up ESLint/Prettier and a `lint` script (not done yet).
- [x] `wxt.config.ts` with the manifest, Firefox `gecko.id`, minimum versions and icons.
- [x] Scripts: `dev`, `dev:firefox`, `build`, `build:firefox`, `zip`, `zip:firefox`, `test`, `typecheck`.
- [x] A "hello" content script that runs on YouTube in Chrome and Firefox.
- [x] `git init`, README with how to load the unpacked extension in each browser.

### Phase 1: Data core
- [x] `model.ts`, multi-key storage layout, `FolderStore` with cache, per-key persistence (writes are queued, not debounced) and `onChanged` sync.
- [x] `tree.ts`: create/move/reorder/delete (both delete modes), cycle and depth checks, `getPath`, repair pass.
- [x] Videos: add/remove/move/copy, many-folders membership, metadata GC (in `tree.ts` + `store.ts`, no separate `videos.ts`).
- [x] Undo for every mutation (restores a snapshot of the changed slices).
- [x] Migration framework (v1 baseline).
- [x] Unit tests: every tree invariant, the "one folder per playlist" rule, video membership/GC, ordering, both delete modes, import (replace/merge) + repair of corrupted data.

### Phase 2: YouTube integration foundation
- [x] SPA navigation router (path + hash) + adapter lifecycle (mount/unmount, idempotent).
- [x] `selectors.ts` with current markup variants.
- [ ] Capture fixtures from **live** YouTube (the current ones are hand-written simplifications).
- [x] MAIN-world bridge: observes the InnerTube calls behind the Save dialog (`playlist/get_add_to_playlist`), playlist creation and playlist edits, read-only. Typed message protocol.
- [x] `video-context.ts`: resolve the Save dialog's video from every entry point (watch page, Shorts, home/search/subscription tiles, playlist pages).
- [x] `ui/mount.ts` (shadow root + theme vars) and base components that match YouTube styling.
- [x] Live light/dark detection (`ui/theme.ts`) applied to every injected menu, dialog and toast.
- [x] Debug logger behind a setting.

### Phase 3: Playlists page (Flow 2)
- [x] Fill the playlist index from the native grid.
- [x] Folders shelf (top-level folders) with mosaic tiles and item counts, "New folder" tile, create-folder modal.
- [x] Hide foldered playlists in the native grid (setting).
- [x] "Move to folder" on each playlist tile: a hover chip on the thumbnail, and "Add to folder…" / "Move to folder…" in YouTube's own ⋮ menu of the tile (where most people look). The menu row is a sibling inserted after YouTube's menu list, never inside it, and is removed on the next click, Escape or menu close (`adapters/playlist-menu.ts`).

### Phase 4: Folder view and editing (Flow 3)
- [x] Hash route `#btyp-folder=<id>`. Native grid hidden/restored correctly when navigating away.
- [x] Breadcrumbs, header, and the Folders / Playlists / Videos sections, plus empty state.
- [x] Video rows with remove / move / copy / save-to-playlist actions.
- [x] Edit modal: rename, color, icon, **move to another parent**, reorder within sections, add/remove playlists.
- [x] Delete folder with "move contents up" vs "delete recursively", exact counts, undo.
- [x] Unavailable playlists/videos handling. `WatchPageAdapter` metadata refresh.
- [x] "Play all" through `watch_videos` (plain link; no capability check yet).

### Phase 5: Save dialog (Flow 1)
- [x] Render the folder tree inside the dialog: header rows, indentation, collapse/expand with remembered state, "saved here" indicators.
- [x] Group native playlist rows under their folder (CSS `order`, no node moves). "Unsorted" group.
- [x] **Folder checkboxes**: save/remove the current video directly in a folder, with a toast + undo.
- [x] "New folder" inline form (name, color, parent, "Save video here" on by default).
- [x] Per-folder "+" menu: new subfolder, new playlist here (hook YouTube's create flow and auto-assign).
- [ ] Move a playlist to another folder from the dialog (possible today from the Playlists page and folder view).
- [ ] Verify on live YouTube every entry point where the dialog appears, plus the disabled state when the video can't be identified.

### Phase 6: Popup and options
- [x] Popup: folder/video counts, quick link to the playlists page, permission check (Firefox).
- [x] Options: settings, **export/import JSON** (replace/merge), reset data. (About/version: not yet.)

### Phase 7: Polish and hardening
- [ ] i18n (`_locales`), starting with English.
- [ ] Accessibility pass (tree roles and arrow keys in the dialog, screen reader labels, focus management). Basics are in place: tree roles, arrow keys on folder rows, labels, modal focus trap.
- [ ] Performance: observers scoped and disconnected, no layout thrash with large trees (100+ folders) or many saved videos (1,000+ in a folder). Virtualize the videos section if needed.
- [x] Error boundaries: an adapter failure must never break YouTube itself (every adapter is wrapped; failures are logged).
- [x] E2E in Chrome + Firefox: `npm run e2e` (fake youtube.com: popup/options, shelf, folder view, save dialog from a tile and the watch page, dark theme) and `npm run e2e:live` (real YouTube, test account).
- [ ] Extend e2e: narrow window, theater mode, Shorts, logged-out state = extension inactive, multi-tab sync, export/import.

### Phase 8: Release (v1.0)
- [ ] Store assets: icons, screenshots, short/long descriptions, privacy statement ("no data leaves your browser").
- [ ] Chrome Web Store submission.
- [ ] Firefox AMO submission (with sources zip + build instructions).
- [ ] Versioning (semver) + CHANGELOG.

### Later (v1.x / v2 ideas)
- Namespacing per YouTube account/channel (§5.4).
- Drag-and-drop everywhere: playlists, videos and folders onto folder tiles or breadcrumb items, and reordering.
- "In folders: Science, Lectures" indicator on the watch page under the video.
- Optional sync through `storage.sync` (~100 KB quota, so it needs a compact format and probably only works for the tree, not every video) or a user-chosen file/cloud backup.
- Search/filter across folders, playlists and saved videos (save dialog and folder view).
- Sorting options per section (manual / A–Z / recently added / duration).
- "Convert folder videos into a YouTube playlist" (would need YouTube's internal API, so it's out of scope for now).

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| YouTube changes its DOM and breaks the injected UI | Selectors in one place, several markup variants, fixture tests, fail quietly, fast patch releases. |
| Playlist IDs not available in the save dialog | MAIN-world bridge, then title matching as fallback, then an "unrecognized playlist" state. |
| Can't tell which video the Save dialog is for | Layered resolution (§3.3). Folder checkboxes are disabled with an explanation rather than guessing. |
| Saved-video metadata goes stale (renamed, deleted, private) | Opportunistic refresh on the watch page, `unavailable` flag, thumbnails derived from the ID, never silent deletion. |
| Tree corruption (cycles, orphans) from bugs or bad imports | Invariants enforced in `tree.ts`, repair pass at load and import, heavy unit tests. |
| Deep or large trees in the narrow save dialog | Indentation cap, collapsed-by-default subfolders, auto-expand only along relevant paths, later search. |
| Losing data (local-only) | `storage.local` instead of site localStorage, export/import, undo on destructive actions, never delete user data silently. |
| Store review friction (Firefox bundled code, permissions) | Minimal permissions, sources zip, clear privacy statement. |
| Interfering with YouTube's framework | No moving of framework-managed nodes, Shadow DOM for our UI, idempotent mounting, every adapter wrapped in try/catch. |
| `watch_videos` "Play all" URL stops working | Behind a capability check. The feature hides itself if the URL stops working. |

---

## 10. Decisions and open questions

### Decided
- Folders can contain **subfolders, YouTube playlists and single videos**.
- Folders form a **tree** (one parent each), up to **8 levels** deep (confirmed).
- A **playlist** is in at most one folder. A **video** can be in **any number** of folders (once per folder).
- Deleting a folder offers "move contents to parent" (the default) or "delete recursively". Neither touches anything on YouTube.

### Open questions
1. **Should foldered playlists be hidden from the native grid by default?** (Assumed: yes, as a setting.)
2. **Should the folder view mix item types in one manually ordered list,** instead of separate Folders / Playlists / Videos sections? (Assumed: separate sections, like a file explorer.)
3. **Which languages at launch?** (Assumed: English only.)
4. **Extension name/ID for the stores** and the Firefox `gecko.id` domain.
