/**
 * Browser builds for e2e: Chrome for Testing and Firefox stable, downloaded into .e2e/cache.
 * Branded Chrome ignores --load-extension, so we never use the installed one. The login
 * script and the test runs share these exact binaries, so signed-in profiles keep working.
 */
import { Browser, computeExecutablePath, detectBrowserPlatform, install, resolveBuildId } from '@puppeteer/browsers';
import { existsSync } from 'node:fs';
import { CACHE_DIR, type BrowserKind } from './env.ts';

const resolved = new Map<BrowserKind, Promise<string>>();

export function browserBinary(kind: BrowserKind): Promise<string> {
  let p = resolved.get(kind);
  if (!p) {
    p = resolveBinary(kind);
    resolved.set(kind, p);
  }
  return p;
}

async function resolveBinary(kind: BrowserKind): Promise<string> {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error('Unsupported platform for e2e browsers');
  const browser = kind === 'chrome' ? Browser.CHROME : Browser.FIREFOX;
  const buildId = await resolveBuildId(browser, platform, 'stable');
  const opts = { browser, buildId, platform, cacheDir: CACHE_DIR };
  const exe = computeExecutablePath(opts);
  if (!existsSync(exe)) {
    console.log(`[e2e] downloading ${kind} ${buildId}…`);
    await install(opts);
  }
  return exe;
}
