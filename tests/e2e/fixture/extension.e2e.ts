/**
 * The built extension on a fake youtube.com (see support/fake-youtube.ts), in every selected
 * browser. Deterministic: no network, no account.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { installFakeYouTube, VIDEOS } from '../support/fake-youtube.ts';
import { selectedBrowsers } from '../support/env.ts';
import { startSession, type Session } from '../support/session.ts';
import { clickEl, clickUi, folderByName, queryUi, reset, typeInto, ui, waitForStorage } from '../support/ui.ts';

const video = VIDEOS[0]!;

/**
 * Where our "Folders" row sits in the open Save dialog: 'ok' when it's above every YouTube
 * playlist row, i.e. people see it (and its "New folder" button) without scrolling.
 */
async function expectFoldersRowOnTop(s: Session, shot: string) {
  let pos = '';
  for (let i = 0; i < 50 && pos !== 'ok'; i++) {
    pos = await foldersRowPosition(s);
    if (pos !== 'ok') await s.browser.pause(200);
  }
  if (pos !== 'ok') {
    // Diagnostics: this once failed only on CI.
    await s.shot(`${shot}-FAILED`);
    const state = await s.browser.execute(() => ({
      url: location.href,
      hosts: [...document.querySelectorAll('btyp-host')].map((h) => h.getAttribute('data-btyp') + (h.closest('ytd-popup-container') ? '@popup' : '')),
      flexlist: !!document.querySelector('[data-btyp-flexlist]'),
      popup: [...(document.querySelector('ytd-popup-container')?.querySelectorAll('*') ?? [])].slice(0, 40).map((el) => el.tagName.toLowerCase() + (el.getAttribute('data-fake') ? `[${el.getAttribute('data-fake')}]` : '')).join(' '),
    }));
    throw new Error(`"Folders" row: ${pos}\nstate: ${JSON.stringify(state)}\nextension log: ${JSON.stringify(s.logs.slice(-15))}`);
  }
  await s.shot(shot);
}

function foldersRowPosition(s: Session) {
  return s.browser.execute(() => {
    const host = [...document.querySelectorAll('btyp-host[data-btyp="dialog-row"]')].find((h) => h.shadowRoot?.querySelector('.section-row'));
    if (!host) return 'no "Folders" row';
    const top = host.getBoundingClientRect().top;
    const above = [...document.querySelectorAll('yt-list-item-view-model[data-fake="row"]')].filter((r) => r.getBoundingClientRect().top < top);
    return above.length ? `${above.length} playlist rows above it` : 'ok';
  });
}

describe.each(selectedBrowsers())('%s', (kind) => {
  let s: Session;

  beforeAll(async () => {
    s = await startSession(kind);
    await installFakeYouTube(s.browser);
  });
  afterAll(async () => {
    const errors = s?.logs.filter((l) => l.level === 'error') ?? [];
    if (errors.length) console.warn(`[${kind}] extension errors in console:\n${errors.map((e) => e.text).join('\n')}`);
    await s?.close();
  });
  beforeEach(async () => {
    await reset(s);
    s.logs.length = 0;
  });

  it('popup and options pages render', async () => {
    await s.openExtensionPage('popup.html');
    await expect.poll(() => s.browser.$('body').getText()).toContain('No folders yet');
    await s.shot('popup-empty');
    await s.openExtensionPage('options.html');
    await expect.poll(() => s.browser.$('body').getText()).toMatch(/export/i);
    await s.shot('options');
  });

  it('playlists page: shelf, create a folder, open the folder view', async () => {
    await s.open('/feed/playlists');
    await ui(s, { host: 'playlists-page', sel: 'section[aria-label="Folders"]' });
    // Every playlist tile gets our folder button.
    await expect.poll(() => s.browser.execute(() => document.querySelectorAll('[data-btyp-tile]').length)).toBeGreaterThanOrEqual(3);
    await s.shot('playlists-empty');

    await clickUi(s, { host: 'playlists-page', sel: 'button', text: 'New folder' });
    const name = await ui(s, { sel: '#btyp-name' });
    await typeInto(s, name, 'Science');
    await clickUi(s, { sel: 'button[type="submit"]', text: 'Create' });

    const st = await waitForStorage(s, (st) => !!folderByName(st, 'Science'), 'a folder named Science');
    const folder = folderByName(st, 'Science')!;
    expect(folder.parentId).toBeNull();
    await ui(s, { host: 'playlists-page', sel: '.card-title', text: 'Science' });
    await s.shot('playlists-with-folder');

    await clickUi(s, { host: 'playlists-page', sel: 'a[aria-label="Open folder Science"]' });
    await expect.poll(() => s.browser.getUrl()).toContain(`#btyp-folder=${folder.id}`);
    await ui(s, { host: 'playlists-page', sel: 'h1', text: 'Science' });
    await ui(s, { host: 'playlists-page', sel: 'nav.crumbs' });
    await s.shot('folder-view-empty');
  });

  it('save dialog: create a folder with "Save video here", then toggle the folder checkbox', async () => {
    await s.open('/');
    const menu = await s.browser.$(`[data-video-id="${video.id}"] [data-fake="menu"]`);
    await menu.click();
    await (await s.browser.$('[data-fake="save-to-playlist"]')).click();
    await s.browser.$('yt-list-item-view-model[data-fake-pl="WL"]').waitForExist();

    // No folders yet: the "Folders" row with "New folder" is the first row of the dialog.
    await expectFoldersRowOnTop(s, 'save-dialog-no-folders');
    // Create "Science" from it and save the video into it.
    await clickUi(s, { host: 'dialog-row', sel: 'button', text: 'New folder' });
    const input = await ui(s, { host: 'dialog-footer', sel: 'input[aria-label="Folder name"]' });
    await typeInto(s, input, 'Science');
    await clickUi(s, { host: 'dialog-footer', sel: 'button[type="submit"]' });

    let st = await waitForStorage(s, (st) => !!folderByName(st, 'Science')?.videos.some((v) => v.videoId === video.id), 'the video saved in Science');
    // Metadata comes from the clicked tile (and oEmbed): title and channel.
    await waitForStorage(s, (st) => (st['btyp:videos'] as Record<string, { title?: string }> | undefined)?.[video.id]?.title === video.title, 'video metadata');

    const cb = await ui(s, { host: 'dialog-row', sel: `button[role="checkbox"][aria-label="Save video directly in Science"]` });
    await expect.poll(() => cb.getAttribute('aria-checked')).toBe('true');
    await ui(s, { sel: '*', text: 'Saved to “Science”' }); // toast
    await s.shot('save-dialog-saved');

    await clickEl(s, cb);
    st = await waitForStorage(s, (st) => folderByName(st, 'Science')?.videos.length === 0, 'the video removed from Science');
    await expect.poll(() => cb.getAttribute('aria-checked')).toBe('false');

    // Native playlist rows keep working: toggling one still flips YouTube's own state.
    const physics = await s.browser.$('yt-list-item-view-model[data-fake-pl="PLe2ePhysics"]');
    await physics.click();
    await expect.poll(() => physics.getAttribute('aria-pressed')).toBe('true');
    expect(folderByName(st, 'Science')).toBeTruthy();
  });

  it('save dialog from the watch page uses the watch page video', async () => {
    await s.setStorage({}); // no folders: the "Folders" row still offers "New folder"
    await s.open(`/watch?v=${VIDEOS[1]!.id}`);
    await (await s.browser.$('[data-fake="save-button"]')).click();
    await expectFoldersRowOnTop(s, 'save-dialog-watch-no-folders');
    await clickUi(s, { host: 'dialog-row', sel: 'button', text: 'New folder' });
    await typeInto(s, await ui(s, { host: 'dialog-footer', sel: 'input[aria-label="Folder name"]' }), 'Biology class');
    await clickUi(s, { host: 'dialog-footer', sel: 'button[type="submit"]' });
    await waitForStorage(s, (st) => !!folderByName(st, 'Biology class')?.videos.some((v) => v.videoId === VIDEOS[1]!.id), 'watch-page video saved');
  });

  it("playlists page: \"Add to folder…\" in YouTube's own ⋮ menu of a playlist", async () => {
    await s.open('/feed/playlists');
    await expect.poll(() => s.browser.execute(() => document.querySelectorAll('[data-btyp-tile]').length)).toBeGreaterThanOrEqual(3);
    const menuOf = (id: string) => s.browser.$(`[data-btyp-tile]:has(a[href*="${id}"]) [data-fake="pl-menu"]`);

    await clickEl(s, await menuOf('PLe2eBiology'));
    const item = await ui(s, { host: 'playlist-menu-item', sel: 'button[role="menuitem"]', text: 'Add to folder…' });
    await s.shot('playlist-menu');
    await clickEl(s, item);
    // YouTube's menu closes (our row with it) and the folder picker opens.
    await expect.poll(() => s.browser.execute(() => !document.querySelector('ytd-popup-container yt-list-view-model'))).toBe(true);
    expect(await s.browser.execute(() => document.querySelectorAll('btyp-host[data-btyp="playlist-menu-item"]').length)).toBe(0);

    // No folders yet: create one from the picker, then move the playlist into it.
    await clickUi(s, { host: 'overlay', sel: 'button', text: 'New folder' });
    await typeInto(s, await ui(s, { host: 'overlay', sel: '#btyp-name' }), 'Biology');
    await clickUi(s, { host: 'overlay', sel: 'button[type="submit"]', text: 'Create' });
    await clickUi(s, { host: 'overlay', sel: 'button[type="submit"]', text: 'Move' });
    await waitForStorage(s, (st) => !!folderByName(st, 'Biology')?.playlistIds.includes('PLe2eBiology'), 'Biology playlist in the Biology folder');
    // Foldered playlists leave the grid (default setting).
    await expect.poll(() => s.browser.execute(() => !!document.querySelector('[data-btyp-tile]:has(a[href*="PLe2eBiology"])')?.hasAttribute('data-btyp-hidden'))).toBe(true);

    // Another tile's menu gets the row too, and Escape takes it away with the menu.
    await clickEl(s, await menuOf('PLe2ePhysics'));
    await ui(s, { host: 'playlist-menu-item', sel: 'button', text: 'Add to folder…' });
    await s.browser.keys('Escape');
    await expect.poll(() => s.browser.execute(() => document.querySelectorAll('btyp-host[data-btyp="playlist-menu-item"]').length)).toBe(0);
  });

  it('follows the dark theme', async () => {
    await s.open('/feed/playlists?fake_theme=dark');
    await ui(s, { host: 'playlists-page', sel: 'section[aria-label="Folders"]' });
    await expect
      .poll(() => s.browser.execute(() => document.querySelector('btyp-host[data-btyp="playlists-page"]')?.getAttribute('data-theme')))
      .toBe('dark');
    await s.shot('playlists-dark');
    expect(await queryUi(s, { host: 'playlists-page', sel: '.error-text' })).toBeNull();
  });
});
