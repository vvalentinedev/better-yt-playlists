# Changelog

All notable changes for users. Versions follow [semver](https://semver.org/): patch = fixes,
minor = new features, major = changes old versions can't handle (e.g. the stored data format).

Write entries under **Unreleased** as you go. `npm run release -- <patch|minor|major>` turns that
section into the new version; the text becomes the store release notes and the GitHub release.

## [Unreleased]

## [0.3.0] - 2026-12-29

- **Automatic backups** (optional, off by default): turn them on in Settings to save a copy of your
  folders in your Downloads folder whenever they change. The files stay on your computer even if
  you uninstall the extension, and **Import backup** restores them. Your browser asks for
  permission to manage downloads only when you turn this on.

## [0.2.0] - 2026-12-28

- The Save dialog always starts with a "Folders" row with a **New folder** button, also before
  you have any folders. It used to sit at the very bottom of the playlist list, out of sight.
- Playlists page: **Add to folder…** (or **Move to folder…**) in YouTube's own ⋮ menu of each
  playlist, next to the existing chip on the thumbnail.
- The Save dialog also gets its folders when it is opened right after a page loads.

## [0.1.0] - 2026-12-24

First public release (Firefox Add-ons).

- Folders for your YouTube playlists and saved videos, with subfolders, colors
  and icons.
- Playlists page: a folders shelf above your playlists, "Move to folder" on each playlist, and an
  option to hide playlists that are already in a folder.
- Folder view with breadcrumbs, subfolders, playlists and videos; rename, recolor, move and
  delete folders, with undo.
- YouTube's Save dialog groups your playlists by folder and lets you save a video straight into a
  folder, or create a new folder on the spot.
- Follows YouTube's light and dark theme.
- Export and import your folders as JSON. Everything stays in your browser.
