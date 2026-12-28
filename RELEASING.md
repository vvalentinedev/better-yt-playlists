# Releasing

Published on [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/better-yt-playlists/)
(add-on ID `{2d571678-e563-4f90-94be-d465562d1a4a}`, never changes). Chrome Web Store: not yet.

## Every release

1. While working, add user-facing changes under `## [Unreleased]` in `CHANGELOG.md`.
2. Cut the release from an up-to-date, clean `master`:

   ```sh
   npm run release -- patch     # or minor / major / 1.2.3
   ```

   It refuses to run if `master` is dirty or behind GitHub, or if Unreleased is empty. Then it
   runs `npm run verify`, bumps `package.json`, dates the changelog section, commits
   `Release vX.Y.Z` and tags `vX.Y.Z`. Nothing is pushed yet.
3. If the release touches the UI or YouTube integration: `npm run e2e:live` (see README).
4. Push the commit and the tag:

   ```sh
   git push origin master vX.Y.Z
   ```

   The tag starts the **Release** workflow (`.github/workflows/release.yml`). It:
   - builds the store zips and runs the fake-YouTube e2e suite in Chrome and Firefox against
     **those exact zips**,
   - uploads to Firefox Add-ons with the sources zip, the changelog section as release notes and
     the build instructions as reviewer notes,
   - uploads to the Chrome Web Store, once that's set up (skipped until then),
   - creates a GitHub release with the three zips attached.
5. Wait for store review (Firefox: automatic checks right away, sometimes a human review later).
   Users get the update automatically, usually within a day.

If the workflow fails before the upload step, nothing was published: fix it, delete the tag
(`git tag -d vX.Y.Z` and `git push origin :vX.Y.Z`), and cut the release again. Once a version
is uploaded to a store, that number is used up for good: ship a new patch version instead.

There is no "undo" for a bad release: ship a higher version quickly.

If the release changes how the UI looks, refresh the screenshots: `npm run screenshots` rewrites
`docs/screenshots/*.png` (1280×800, used by the README). Upload them to the store listings by hand:
the API doesn't update listing images. On AMO they're under Edit Product Page → Screenshots.

## Risky changes

- **New permissions or sites** make Chrome disable the extension until each user accepts: avoid.
- **Stored data format:** add a migration step (`src/core/`); never rename storage keys without one.
- **Minimum browser versions** (`wxt.config.ts`): raising them drops users on older versions.

## One-time setup

### Firefox Add-ons API key

1. Sign in at <https://addons.mozilla.org/developers/addon/api/key/> and generate credentials.
2. On GitHub: repository **Settings → Environments → `stores`** (create it if missing) → **Add
   environment secret**:
   - `FIREFOX_JWT_ISSUER`: the "JWT issuer" value
   - `FIREFOX_JWT_SECRET`: the "JWT secret" value
3. Check them without uploading anything: **Actions → Release → Run workflow** with "dry run"
   ticked. It builds, tests, and only checks that the store accepts the credentials.

Optional: in the `stores` environment, limit deployments to tags (`v*`) so only release tags can
use the keys.

### Chrome Web Store (when you publish there)

1. Do the first upload by hand in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   (the store assigns the extension ID then).
2. Create a Google Cloud service account with access to the Chrome Web Store API and add it to
   the publisher account (see the [API docs](https://developer.chrome.com/docs/webstore/using-api)).
3. In the `stores` environment add:
   - variables `CHROME_EXTENSION_ID` and `CHROME_PUBLISHER_ID`
   - secrets `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` and `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`

From then on the Release workflow submits to both stores.

### Publishing from your machine instead

`npx wxt submit init` writes the keys to `.env.submit` (gitignored and excluded from the sources
zip), and `npx wxt submit --firefox-zip … --firefox-sources-zip …` uploads. The workflow is the
preferred path: it tests the exact zips first.
