/**
 * One browser with the built extension loaded. Works the same for Chrome (Chrome for
 * Testing, --load-extension) and Firefox (temporary add-on over WebDriver BiDi).
 *
 * - `profile: true` reuses the signed-in profile from `npm run e2e:login` (live suite).
 * - Otherwise each session starts from a throwaway profile (fixture suite).
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { remote } from 'webdriverio';
import { browserBinary } from './binaries.ts';
import {
  CACHE_DIR,
  EXTENSION_DIR,
  FIREFOX_ADDON_ID,
  FIREFOX_ADDON_UUID,
  PROFILE_DIR,
  RESULTS_DIR,
  ROOT,
  headed,
  type BrowserKind,
} from './env.ts';

export const YT = 'https://www.youtube.com';
const WIDTH = 1280;
const HEIGHT = 900;

export interface Session {
  kind: BrowserKind;
  browser: WebdriverIO.Browser;
  /** chrome-extension://<id> or moz-extension://<uuid> */
  extBase: string;
  /** Navigate the YouTube tab (path like "/feed/playlists" or a full URL). */
  open(pathOrUrl: string): Promise<void>;
  /** Everything in browser.storage.local, read from an extension page. */
  storage(): Promise<Record<string, unknown>>;
  clearStorage(): Promise<void>;
  setStorage(items: Record<string, unknown>): Promise<void>;
  /** Open an extension page (popup.html, options.html) in the YouTube tab. */
  openExtensionPage(page: string): Promise<void>;
  /** Saves test-results/e2e/<browser>/<name>.png and returns the path. */
  shot(name: string): Promise<string>;
  /** Console messages from pages that mention [btyp] (best effort, page realm only). */
  logs: { level: string; text: string }[];
  close(): Promise<void>;
}

export interface SessionOptions {
  profile?: boolean;
  /** Defaults to E2E_HEADED; the live suite always runs headed. */
  headed?: boolean;
  /**
   * Save downloads here, with the optional "downloads" permission available without a prompt
   * (WebDriver can't click browser prompts). Firefox has a pref that grants optional
   * permissions; Chrome doesn't, so it loads a copy of the build that has it as a required one.
   */
  downloadDir?: string;
}

export async function startSession(kind: BrowserKind, opts: SessionOptions = {}): Promise<Session> {
  const show = opts.headed ?? headed();
  const binary = await browserBinary(kind);
  const extDir = kind === 'chrome' && opts.downloadDir ? withDownloadsPermission(EXTENSION_DIR.chrome) : EXTENSION_DIR[kind];
  let profileDir: string | undefined;
  if (opts.profile) {
    profileDir = PROFILE_DIR(kind);
    mkdirSync(profileDir, { recursive: true });
  }

  const capabilities: WebdriverIO.Capabilities =
    kind === 'chrome'
      ? {
          browserName: 'chrome',
          'goog:chromeOptions': {
            binary,
            ...(opts.downloadDir ? { prefs: { 'download.default_directory': opts.downloadDir, 'download.prompt_for_download': false } } : {}),
            args: [
              ...(show ? [] : ['--headless=new']),
              `--load-extension=${extDir}`,
              `--disable-extensions-except=${extDir}`,
              `--window-size=${WIDTH},${HEIGHT}`,
              '--no-first-run',
              '--no-default-browser-check',
              '--lang=en-US',
              // Linux CI runners (Ubuntu 24.04+) block the user namespaces Chrome's sandbox needs.
              ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
              ...(profileDir ? [`--user-data-dir=${profileDir}`] : []),
            ],
          },
        }
      : {
          browserName: 'firefox',
          // Lets WebDriver open moz-extension:// pages (Firefox blocks it otherwise).
          // (geckodriver --allow-system-access; the wrapper forwards any option, its types lag.)
          'wdio:geckodriverOptions': { allowSystemAccess: true } as WebdriverIO.GeckodriverOptions,
          'moz:firefoxOptions': {
            binary,
            args: [...(show ? [] : ['-headless']), ...(profileDir ? ['-profile', profileDir] : [])],
            prefs: {
              'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ADDON_ID]: FIREFOX_ADDON_UUID }),
              'intl.accept_languages': 'en-US',
              ...(opts.downloadDir
                ? {
                    'browser.download.folderList': 2,
                    'browser.download.dir': opts.downloadDir,
                    'extensions.webextOptionalPermissionPrompts': false,
                  }
                : {}),
            },
          },
        };

  const browser = await remote({ logLevel: 'error', cacheDir: CACHE_DIR, capabilities });
  const logs: Session['logs'] = [];
  try {
    await browser.setWindowSize(WIDTH, HEIGHT).catch(() => {});
    let extBase: string;
    if (kind === 'firefox') {
      const archive = /\.(xpi|zip)$/i.test(extDir);
      await browser.webExtensionInstall({
        extensionData: archive ? { type: 'archivePath', path: extDir } : { type: 'path', path: extDir },
      });
      extBase = `moz-extension://${FIREFOX_ADDON_UUID}`;
    } else {
      extBase = `chrome-extension://${await chromeExtensionId(browser, extDir)}`;
    }

    await browser.sessionSubscribe({ events: ['log.entryAdded'] }).catch(() => {});
    browser.on('log.entryAdded', (e: { level?: string; text?: string | null }) => {
      if (e.text?.includes('[btyp')) logs.push({ level: e.level ?? 'info', text: e.text });
    });

    const inExtension = async <T>(fn: () => Promise<T>): Promise<T> => {
      const main = await browser.getWindowHandle();
      const { handle } = await browser.createWindow('tab');
      await browser.switchToWindow(handle);
      await browser.url(`${extBase}/options.html`);
      try {
        return await fn();
      } finally {
        await browser.closeWindow();
        await browser.switchToWindow(main);
      }
    };

    const session: Session = {
      kind,
      browser,
      extBase,
      logs,
      async open(pathOrUrl) {
        await browser.url(pathOrUrl.startsWith('http') ? pathOrUrl : YT + pathOrUrl);
        // Act only once the extension runs on the page (it starts at document_idle, after an
        // async storage load): users don't click within milliseconds of a page load, tests do.
        await browser
          .waitUntil(() => browser.execute(() => document.documentElement.hasAttribute('data-btyp-ready')), { timeout: 15_000, interval: 50 })
          .catch(() => {
            throw new Error(`[${kind}] the extension did not start on ${pathOrUrl}`);
          });
      },
      storage: () =>
        inExtension(() =>
          browser.execute(async () => {
            const api = (globalThis as any).browser ?? (globalThis as any).chrome;
            return (await api.storage.local.get(null)) as Record<string, unknown>;
          }),
        ),
      clearStorage: () =>
        inExtension(() =>
          browser.execute(async () => {
            const api = (globalThis as any).browser ?? (globalThis as any).chrome;
            await api.storage.local.clear();
          }),
        ),
      setStorage: (items) =>
        inExtension(() =>
          browser.execute(async (json: string) => {
            const api = (globalThis as any).browser ?? (globalThis as any).chrome;
            // On a fresh profile the options page's store writes the empty initial state when it
            // loads; writing before that would be overwritten. It's done once btyp:meta exists.
            for (let i = 0; i < 50 && !(await api.storage.local.get('btyp:meta'))['btyp:meta']; i++) {
              await new Promise((r) => setTimeout(r, 100));
            }
            await api.storage.local.set(JSON.parse(json));
          }, JSON.stringify(items)),
        ),
      async openExtensionPage(page) {
        await browser.url(`${extBase}/${page}`);
      },
      async shot(name) {
        const dir = resolve(RESULTS_DIR, kind);
        mkdirSync(dir, { recursive: true });
        const file = resolve(dir, `${name}.png`);
        await browser.saveScreenshot(file);
        return file;
      },
      async close() {
        await browser.deleteSession().catch(() => {});
      },
    };
    return session;
  } catch (e) {
    await browser.deleteSession().catch(() => {});
    throw e;
  }
}

let chromeCopy: string | undefined;
/** Copied once per test process: a Chrome that just closed may still hold the copy's files. */
function withDownloadsPermission(extDir: string): string {
  if (chromeCopy) return chromeCopy;
  const copy = resolve(ROOT, '.e2e/chrome-downloads');
  cpSync(extDir, copy, { recursive: true });
  const file = join(copy, 'manifest.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.permissions.push(...manifest.optional_permissions);
  delete manifest.optional_permissions;
  writeFileSync(file, JSON.stringify(manifest));
  return (chromeCopy = copy);
}

/** The unpacked extension's ID, read from chrome://extensions-internals. */
async function chromeExtensionId(browser: WebdriverIO.Browser, extDir: string): Promise<string> {
  await browser.url('chrome://extensions-internals');
  const text = await browser.$('body').getText();
  const list = JSON.parse(text.slice(text.indexOf('['))) as { id: string; path?: string }[];
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  const ext = list.find((e) => e.path && norm(e.path) === norm(extDir));
  if (!ext) throw new Error(`Extension from ${extDir} is not loaded in Chrome`);
  return ext.id;
}
