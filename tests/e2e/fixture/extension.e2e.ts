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

    // Our footer is in the dialog; create "Science" and save the video into it.
    await clickUi(s, { host: 'dialog-footer', sel: 'button', text: 'New folder' });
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
    await s.setStorage({}); // nothing seeded: folders section absent, footer present
    await s.open(`/watch?v=${VIDEOS[1]!.id}`);
    await (await s.browser.$('[data-fake="save-button"]')).click();
    await clickUi(s, { host: 'dialog-footer', sel: 'button', text: 'New folder' });
    await typeInto(s, await ui(s, { host: 'dialog-footer', sel: 'input[aria-label="Folder name"]' }), 'Biology class');
    await clickUi(s, { host: 'dialog-footer', sel: 'button[type="submit"]' });
    await waitForStorage(s, (st) => !!folderByName(st, 'Biology class')?.videos.some((v) => v.videoId === VIDEOS[1]!.id), 'watch-page video saved');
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
