/**
 * The built extension on REAL youtube.com, signed in to the dedicated test account
 * (`npm run e2e:login -- chrome|firefox` once per browser). This is what catches YouTube
 * changing its markup or its InnerTube payloads.
 *
 * Read-only towards the account: tests never toggle native playlist rows or create
 * playlists. Only the extension's own (local) storage is written, and it is wiped first.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { selectedBrowsers } from '../support/env.ts';
import { startSession, YT, type Session } from '../support/session.ts';
import { clickEl, clickUi, folderByName, queryUi, typeInto, ui, waitForStorage } from '../support/ui.ts';

/** "Me at the zoo": the oldest video on YouTube, stable for this purpose. */
const VIDEO = { id: 'jNQXAC9IVRw', title: 'Me at the zoo' }; // title may be shown translated
const FOLDER = 'btyp e2e live';

async function signedIn(s: Session): Promise<boolean> {
  await s.browser
    .waitUntil(() => s.browser.execute(() => typeof (window as any).ytcfg?.get === 'function'), { timeout: 20_000 })
    .catch(() => {});
  // YouTube's own flag (set for every page in ytcfg); the avatar button is a fallback.
  return s.browser.execute(() => {
    const flag = (window as any).ytcfg?.get?.('LOGGED_IN');
    if (typeof flag === 'boolean') return flag;
    return !!document.querySelector('#avatar-btn, button#avatar-btn');
  });
}

/**
 * YouTube's own labels for its Save button and the "Save" menu item. The test account's UI
 * language decides which one shows up (`hl=en` doesn't override it for signed-in users), so
 * list each language we test in. Only YouTube's controls need this: the extension's own UI
 * is found by aria-label/selectors and doesn't depend on the YouTube language.
 */
const SAVE_LABELS = /^(save( to playlist)?|guardar|añadir a lista de reproducción|guardar en (una )?lista de reproducción)$/i;
const MORE_ACTIONS = /^(more actions|más acciones)$/i;

/** First visible element under `scope` matching `sel` whose aria-label or text matches. */
async function findYt(s: Session, scope: string, sel: string, label: RegExp) {
  const ref = await s.browser.execute(
    (scopeSel: string, elSel: string, src: string, flags: string) => {
      const re = new RegExp(src, flags);
      for (const root of document.querySelectorAll(scopeSel)) {
        for (const el of root.querySelectorAll<HTMLElement>(elSel)) {
          const name = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
          if (re.test(name) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden') return el;
        }
      }
      return null;
    },
    scope,
    sel,
    label.source,
    label.flags,
  );
  return ref ? s.browser.$(ref as unknown as WebdriverIO.Element) : null;
}

/** Opens the real "Save video to…" dialog on the current watch page. */
async function openSaveDialog(s: Session) {
  // Wide layouts show Save directly; narrower ones put it under "More actions" (…).
  const direct = await findYt(s, 'ytd-watch-metadata', 'button', SAVE_LABELS);
  if (direct) return clickEl(s, direct);
  const more = await findYt(s, 'ytd-watch-metadata', 'button', MORE_ACTIONS);
  if (more) {
    await clickEl(s, more);
    let item: WebdriverIO.Element | null = null;
    await s.browser.waitUntil(async () => !!(item = await findYt(s, 'ytd-popup-container', 'yt-list-item-view-model, ytd-menu-service-item-renderer', SAVE_LABELS)), {
      timeout: 5000,
      timeoutMsg: `[${s.kind}] no Save item in YouTube's "More actions" menu`,
    });
    return clickEl(s, item!);
  }
  await s.shot('live-no-save-button');
  throw new Error(`[${s.kind}] could not find YouTube's Save button on the watch page (markup or labels changed?)`);
}

/**
 * Where our "Folders" row sits in the open Save dialog: 'ok' when it's visible inside the
 * dialog's scrolling list and above every YouTube playlist row (no scrolling needed).
 */
function foldersRowPosition(s: Session) {
  return s.browser.execute(() => {
    const host = [...document.querySelectorAll('btyp-host[data-btyp="dialog-row"]')].find((h) => h.shadowRoot?.querySelector('.section-row'));
    if (!host) return 'no "Folders" row';
    const r = host.getBoundingClientRect();
    const list = host.parentElement!;
    const box = list.getBoundingClientRect();
    if (r.height === 0 || r.top < box.top - 1 || r.bottom > box.bottom + 1) return 'not visible in the list';
    const rows = [...list.children].filter((c) => c !== host && c.tagName !== 'BTYP-HOST' && (c as HTMLElement).getClientRects().length);
    const above = rows.filter((c) => c.getBoundingClientRect().top < r.top);
    return above.length ? `${above.length} playlist rows above it` : 'ok';
  });
}

describe.each(selectedBrowsers())('%s (live)', (kind) => {
  let s: Session;
  let folderId = '';
  let savedTitle = VIDEO.title;

  beforeAll(async () => {
    s = await startSession(kind, { profile: true, headed: process.env.E2E_HEADED !== '0' });
    await s.browser.url('about:blank');
    await s.clearStorage();
    await s.open('/feed/playlists');
    await s.browser.waitUntil(async () => (await s.browser.execute(() => document.readyState)) === 'complete', { timeout: 20_000 });
    const url = await s.browser.getUrl();
    if (url.includes('consent.') || !(await signedIn(s))) {
      await s.shot('live-not-signed-in');
      throw new Error(`[${kind}] the e2e profile is not signed in to YouTube. Run: npm run e2e:login -- ${kind}`);
    }
  });
  afterAll(async () => {
    const errors = s?.logs.filter((l) => l.level === 'error') ?? [];
    if (errors.length) console.warn(`[${kind}] extension errors in console:\n${errors.map((e) => e.text).join('\n')}`);
    await s?.close();
  });

  it('save dialog with no folders yet: "Folders" row with "New folder" on top', async () => {
    await s.open(`/watch?v=${VIDEO.id}`);
    await s.browser.$('ytd-watch-metadata').waitForExist({ timeout: 20_000 });
    await openSaveDialog(s);
    await ui(s, { host: 'dialog-row', sel: 'button', text: 'New folder' }, 15_000);
    await expect.poll(() => foldersRowPosition(s), { timeout: 10_000 }).toBe('ok');
    await s.shot('live-save-dialog-no-folders');
    await s.browser.keys('Escape');
  });

  it("playlists page: \"Add to folder…\" in YouTube's own ⋮ menu of a playlist", async () => {
    await s.open('/feed/playlists');
    await expect.poll(() => s.browser.execute(() => document.querySelectorAll('[data-btyp-tile]').length), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    // YouTube's ⋮ button: the tile's last button that isn't ours or inside a link.
    const menuButton = await s.browser.execute(() => {
      const tile = document.querySelector('[data-btyp-tile]')!;
      const buttons = [...tile.querySelectorAll('button')].filter((b) => !b.closest('btyp-host, a'));
      return buttons[buttons.length - 1] ?? null;
    });
    expect(menuButton, "no ⋮ button in YouTube's playlist tile").not.toBeNull();
    await clickEl(s, await s.browser.$(menuButton as unknown as WebdriverIO.Element));
    const item = await ui(s, { host: 'playlist-menu-item', sel: 'button[role="menuitem"]', text: 'Add to folder…' }, 10_000);
    await s.shot('live-playlist-menu');
    await clickEl(s, item);
    // YouTube's menu closes and our folder picker opens; cancel it (nothing changes).
    await ui(s, { host: 'overlay', sel: 'button[type="submit"]', text: 'Move' });
    await expect
      .poll(() => s.browser.execute(() => [...document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown')].some((d) => (d as HTMLElement).getClientRects().length > 0)))
      .toBe(false);
    await s.shot('live-playlist-menu-picker');
    await clickUi(s, { host: 'overlay', sel: 'button', text: 'Cancel' });
    expect(await s.browser.execute(() => document.querySelectorAll('btyp-host[data-btyp="playlist-menu-item"]').length)).toBe(0);
  });

  it('playlists page: shelf and tile buttons on the real grid; create a folder', async () => {
    await s.open('/feed/playlists');
    await ui(s, { host: 'playlists-page', sel: 'section[aria-label="Folders"]' }, 20_000);
    // Watch later / Liked videos always exist, so at least one tile must be recognized.
    await expect
      .poll(() => s.browser.execute(() => document.querySelectorAll('[data-btyp-tile]').length), { timeout: 20_000 })
      .toBeGreaterThanOrEqual(1);
    const st = await waitForStorage(s, (st) => Object.keys((st['btyp:playlists'] as object) ?? {}).length > 0, 'playlists recorded from the grid', 15_000);
    expect(Object.keys(st['btyp:playlists'] as object).length).toBeGreaterThan(0);

    await clickUi(s, { host: 'playlists-page', sel: 'button', text: 'New folder' });
    await typeInto(s, await ui(s, { sel: '#btyp-name' }), FOLDER);
    await clickUi(s, { sel: 'button[type="submit"]', text: 'Create' });
    const after = await waitForStorage(s, (st) => !!folderByName(st, FOLDER), `folder "${FOLDER}"`);
    folderId = folderByName(after, FOLDER)!.id;
    await s.shot('live-playlists');
  });

  it('save dialog: folder rows appear in the real dialog and save the video locally', async () => {
    expect(folderId, 'needs the folder from the previous test').not.toBe('');
    await s.open(`/watch?v=${VIDEO.id}`);
    await s.browser.$('ytd-watch-metadata').waitForExist({ timeout: 20_000 });
    await openSaveDialog(s);

    // Our rows are inside YouTube's dialog: the adapter recognized the current markup.
    const cb = await ui(s, { host: 'dialog-row', sel: `button[role="checkbox"][aria-label="Save video directly in ${FOLDER}"]` }, 15_000);
    await ui(s, { host: 'dialog-row', sel: 'button', text: 'New folder' });
    await s.shot('live-save-dialog');
    expect(await cb.getAttribute('aria-checked')).toBe('false');

    await clickEl(s, cb);
    await waitForStorage(s, (st) => !!folderByName(st, FOLDER)?.videos.some((v) => v.videoId === VIDEO.id), 'the video saved in the folder');
    // The bridge (or watch page / oEmbed) gave us real metadata. YouTube may show a
    // translated title for the account's language, so accept any title and a channel.
    const meta = (st: Record<string, unknown>) => (st['btyp:videos'] as Record<string, { title?: string; channelName?: string }> | undefined)?.[VIDEO.id];
    const withMeta = await waitForStorage(s, (st) => !!meta(st)?.title && !!meta(st)?.channelName, 'real video metadata (title + channel)', 15_000);
    savedTitle = meta(withMeta)!.title!;
    await expect.poll(() => cb.getAttribute('aria-checked')).toBe('true');
    await s.shot('live-save-dialog-saved');
    await s.browser.keys('Escape');
  });

  it('folder view lists the saved video', async () => {
    expect(folderId).not.toBe('');
    await s.open(`/feed/playlists#btyp-folder=${folderId}`);
    await ui(s, { host: 'playlists-page', sel: 'h1', text: FOLDER }, 20_000);
    await ui(s, { host: 'playlists-page', sel: `a[href*="${VIDEO.id}"]` }, 10_000);
    expect(await queryUi(s, { host: 'playlists-page', sel: '*', text: savedTitle })).not.toBeNull();
    await s.shot('live-folder-view');
  });

  it('cleans up: wipes the extension data it created', async () => {
    await s.browser.url(`${YT}/feed/playlists`);
    await s.clearStorage();
    const st = await s.storage();
    expect(folderByName(st, FOLDER)).toBeUndefined();
  });
});
