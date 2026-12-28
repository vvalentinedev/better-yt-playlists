/** Paths and settings shared by the e2e suites and the login script. */
import { resolve } from 'node:path';

export type BrowserKind = 'chrome' | 'firefox';
export const ALL_BROWSERS: BrowserKind[] = ['chrome', 'firefox'];

export const ROOT = resolve(import.meta.dirname, '../../..');
/** Downloaded browser builds and drivers (gitignored). */
export const CACHE_DIR = resolve(ROOT, '.e2e/cache');
/** Signed-in browser profiles for the live suite (gitignored, never shared). */
export const PROFILE_DIR = (kind: BrowserKind) => resolve(ROOT, '.e2e/profiles', kind);
export const RESULTS_DIR = resolve(ROOT, 'test-results/e2e');

/**
 * The build under test: our own .output by default. Override to test a specific artifact, e.g.
 * the exact file uploaded to a store: E2E_EXTENSION_FIREFOX=path/to/addon.xpi (a folder or an
 * .xpi/.zip), E2E_EXTENSION_CHROME=path/to/unpacked-folder (Chrome loads folders only).
 */
export const EXTENSION_DIR: Record<BrowserKind, string> = {
  chrome: resolve(ROOT, process.env.E2E_EXTENSION_CHROME || '.output/chrome-mv3'),
  firefox: resolve(ROOT, process.env.E2E_EXTENSION_FIREFOX || '.output/firefox-mv3'),
};

/** Must match browser_specific_settings.gecko.id in wxt.config.ts. */
export const FIREFOX_ADDON_ID = '{2d571678-e563-4f90-94be-d465562d1a4a}'; // = gecko.id in wxt.config.ts
/** Fixed moz-extension:// UUID so tests can open extension pages in Firefox. */
export const FIREFOX_ADDON_UUID = '0b7a3c52-6c1e-4d3e-9a51-7e2f3c1d9b10';

/** E2E_BROWSERS=chrome,firefox (default: both). */
export function selectedBrowsers(): BrowserKind[] {
  const raw = process.env.E2E_BROWSERS?.trim();
  if (!raw) return ALL_BROWSERS;
  const list = raw.split(',').map((s) => s.trim().toLowerCase());
  const bad = list.filter((b) => !ALL_BROWSERS.includes(b as BrowserKind));
  if (bad.length) throw new Error(`Unknown E2E_BROWSERS entries: ${bad.join(', ')}`);
  return list as BrowserKind[];
}

/** E2E_HEADED=1 shows the browser windows. */
export const headed = () => process.env.E2E_HEADED === '1';
