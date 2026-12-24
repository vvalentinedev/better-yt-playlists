# Better YT Playlists: working notes for Claude

Design and roadmap: `PLAN.md`. User-facing install and dev commands: `README.md`.

## Verify every change in both browsers

The extension must work in Chrome **and** Firefox. Before calling any change done:

1. `npm run verify`: typecheck, unit tests, both builds, and the fixture e2e suite in Chrome
   for Testing and Firefox (headless, about 30 s). It must pass.
2. If the change touches UI or YouTube integration (adapters, selectors, bridge, styles), also
   run `npm run e2e:live` (real YouTube, dedicated test account, headed windows) and look at
   the screenshots in `test-results/e2e/<browser>/` with the Read tool. Check that the UI
   looks native in light and dark, not just that the assertions passed.
3. New user-visible behavior gets an e2e test in `tests/e2e/fixture/` (extend
   `tests/e2e/support/fake-youtube.ts` if YouTube markup is involved), and a live test when
   it depends on real YouTube markup or payloads.

When the live suite says the profile is not signed in, ask the user to run
`! npm run e2e:login -- chrome` (or `firefox`) and sign in to the TEST account. Never ask for
or handle the account's password.

## E2E harness facts (non-obvious)

- WebdriverIO, not Playwright: Playwright can't load extensions in Firefox.
- Branded Chrome ignores `--load-extension`; the harness uses Chrome for Testing from `.e2e/cache`.
- Firefox needs geckodriver `--allow-system-access` to open `moz-extension://` pages, and a
  fixed add-on UUID (pref `extensions.webextensions.uuids`); both are set in `support/session.ts`.
- The extension UI is in open shadow roots under `<btyp-host data-btyp="…">`; use
  `support/ui.ts` (`ui`, `clickUi`, `waitForStorage`) rather than raw selectors.
- Live tests must stay read-only towards the YouTube account: no toggling native playlist rows,
  no creating or deleting playlists.
- The test account's YouTube UI is Spanish (es-MX). `?hl=en` doesn't override it, and YouTube
  strips `hl` with replaceState, dropping our `#btyp-folder=` hash with it: never add `hl` to
  live URLs. YouTube's own controls are matched by label lists (`SAVE_LABELS` in
  `tests/e2e/live/youtube.e2e.ts`); video titles may be shown translated.
- Click with `clickEl`/`clickUi` and type with `typeInto` (pointer and keyboard actions).
  WebDriver's element click/setValue fails in Chrome on our UI inside YouTube's components.
