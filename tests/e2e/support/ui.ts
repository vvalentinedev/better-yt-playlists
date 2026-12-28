/**
 * Helpers for the extension's UI, which lives in open shadow roots under <btyp-host> elements.
 * Lookups run in the page and return WebDriver element references, so clicks and typing go
 * through the real browser input pipeline in both Chrome and Firefox.
 */
import type { FolderTree } from '../../../src/core/model.ts';
import { STORAGE_KEYS } from '../../../src/core/model.ts';
import type { Session } from './session.ts';

export interface Find {
  /** CSS selector inside the shadow root. */
  sel: string;
  /** Substring of the element's normalized text. */
  text?: string;
  /** Which hosts to search: a data-btyp kind (e.g. "dialog-row") or any. */
  host?: string;
}

function findScript(sel: string, text: string | null, hostSel: string) {
  const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  for (const h of document.querySelectorAll(hostSel)) {
    const root = (h as HTMLElement).shadowRoot;
    if (!root) continue;
    for (const el of root.querySelectorAll(sel)) {
      if (text === null || norm(el.textContent).includes(text)) return el;
    }
  }
  return null;
}

const hostSelector = (host?: string) => (host ? `btyp-host[data-btyp="${host}"]` : 'btyp-host');

/** Returns the element or null, without waiting. */
export async function queryUi(s: Session, f: Find): Promise<WebdriverIO.Element | null> {
  const ref = await s.browser.execute(findScript, f.sel, f.text ?? null, hostSelector(f.host));
  return ref ? s.browser.$(ref as unknown as WebdriverIO.Element) : null;
}

/** Waits until the element exists in our UI, then returns it. */
export async function ui(s: Session, f: Find, timeout = 8000): Promise<WebdriverIO.Element> {
  let found: WebdriverIO.Element | null = null;
  await s.browser.waitUntil(async () => (found = await queryUi(s, f)) !== null, {
    timeout,
    interval: 150,
    timeoutMsg: `[${s.kind}] extension UI not found: ${JSON.stringify(f)}`,
  });
  return found!;
}

/**
 * Click like a user: pointer actions at the element's center. WebDriver's element click
 * runs interactability checks that chromedriver can't do for elements in shadow roots nested
 * in YouTube's own components ("getComputedStyle … not of type 'Element'").
 *
 * Pages keep shifting while they load (YouTube's lazy content, our shelf mounting above the
 * grid), so the point is measured until it is stable AND actually lands on the element;
 * otherwise the click hits whatever moved under it (e.g. a thumbnail link).
 */
export async function clickEl(s: Session, el: WebdriverIO.Element) {
  const measure = (scroll: boolean) =>
    s.browser.execute(
      (e: HTMLElement, doScroll: boolean) => {
        if (doScroll) e.scrollIntoView({ block: 'center', inline: 'center' });
        const r = e.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);
        // Hit-test in the element's own tree (document or shadow root) so our UI counts too.
        const root = e.getRootNode() as Document | ShadowRoot;
        const at = root.elementFromPoint(x, y);
        return { x, y, hit: !!at && (at === e || e.contains(at)) };
      },
      el as unknown as HTMLElement,
      scroll,
    );
  let p = await measure(true);
  for (let i = 0; i < 20; i++) {
    await s.browser.pause(100);
    const q = await measure(!p.hit);
    const stable = q.x === p.x && q.y === p.y;
    p = q;
    if (stable && q.hit) break;
  }
  await s.browser.action('pointer').move({ x: p.x, y: p.y, origin: 'viewport' }).down().up().perform();
}

export async function clickUi(s: Session, f: Find) {
  await clickEl(s, await ui(s, f));
}

/** Focus a text field by clicking it, then type with the keyboard. */
export async function typeInto(s: Session, el: WebdriverIO.Element, text: string) {
  await clickEl(s, el);
  await s.browser.keys(text);
}

/** Waits until storage satisfies `pred`, returning the last snapshot. */
export async function waitForStorage(
  s: Session,
  pred: (st: Record<string, unknown>) => boolean,
  what: string,
  timeout = 8000,
): Promise<Record<string, unknown>> {
  let last: Record<string, unknown> = {};
  await s.browser.waitUntil(async () => pred((last = await s.storage())), {
    timeout,
    interval: 300,
    timeoutMsg: `[${s.kind}] storage never had ${what}; last: ${JSON.stringify(last).slice(0, 800)}`,
  });
  return last;
}

export const treeOf = (st: Record<string, unknown>) => st[STORAGE_KEYS.tree] as FolderTree | undefined;

export function folderByName(st: Record<string, unknown>, name: string) {
  const tree = treeOf(st);
  return tree ? Object.values(tree.folders).find((f) => f.name === name) : undefined;
}

/** Blank the tab (so no content script can write), then wipe extension and fake-site state. */
export async function reset(s: Session) {
  await s.browser.url('about:blank');
  await s.clearStorage();
  await s.open('/404-reset');
  await s.browser.execute(() => localStorage.clear());
  await s.browser.url('about:blank');
}
