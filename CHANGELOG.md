# Changelog

All notable changes for users. Versions follow [semver](https://semver.org/): patch = fixes,
minor = new features, major = changes old versions can't handle (e.g. the stored data format).

Write entries under **Unreleased** as you go. `npm run release -- <patch|minor|major>` turns that
section into the new version; the text becomes the store release notes and the GitHub release.

## [Unreleased]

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
