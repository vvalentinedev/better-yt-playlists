/**
 * Automatic backups with real downloads: turn them on, then lose the extension's data the way an
 * uninstall does (a new browser session with a fresh install) and restore from the file.
 */
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTO_BACKUP_KEY, BACKUP_DIR, type AutoBackupState } from '../../../src/core/auto-backup.ts';
import { STORAGE_KEYS } from '../../../src/core/model.ts';
import { FIREFOX_ADDON_ID, selectedBrowsers } from '../support/env.ts';
import { startSession, type Session } from '../support/session.ts';
import { clickUi, folderByName, treeOf, ui, waitForStorage } from '../support/ui.ts';

const folder = (id: string, name: string, extra: object = {}) => ({
  id, name, color: '#3ea6ff', parentId: null, childFolderIds: [], playlistIds: [], videos: [], createdAt: 1, updatedAt: 1, ...extra,
});
const TREE = {
  folders: {
    a: folder('a', 'Science', { childFolderIds: ['b'], playlistIds: ['PLe2ePhysics'] }),
    b: folder('b', 'Biology ñ 🧬', { parentId: 'a', videos: [{ videoId: 'aaaaaaaaaaa', addedAt: 1 }] }),
  },
  rootFolderIds: ['a'],
};
const ALARM = 'btyp-auto-backup'; // entrypoints/background.ts
const SWITCH = 'button[aria-label="Automatic backups"]';

describe.each(selectedBrowsers())('automatic backups: %s', (kind) => {
  const dir = mkdtempSync(join(tmpdir(), 'btyp-e2e-'));
  const files = () => {
    try {
      return readdirSync(join(dir, BACKUP_DIR)).filter((f) => f.endsWith('.json'));
    } catch {
      return [];
    }
  };
  const read = (f: string) => readFileSync(join(dir, BACKUP_DIR, f), 'utf8');
  const state = (st: Record<string, unknown>) => st[AUTO_BACKUP_KEY] as AutoBackupState | undefined;
  /** When the pending backup alarm fires, or null (read from the open options page). */
  const alarm = () =>
    s.browser.execute(async (name: string) => {
      const api = (globalThis as any).browser ?? (globalThis as any).chrome;
      return ((await api.alarms.get(name))?.scheduledTime ?? null) as number | null;
    }, ALARM);
  let s: Session;

  beforeAll(async () => {
    s = await startSession(kind, { downloadDir: dir });
  });
  afterAll(async () => {
    await s?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('is off by default, saves a file when turned on, and stops when turned off', async () => {
    await s.setStorage({ [STORAGE_KEYS.tree]: TREE });
    await s.openExtensionPage('options.html');
    expect(await (await ui(s, { sel: SWITCH })).getAttribute('aria-checked')).toBe('false');
    await s.shot('auto-backup-off');
    expect(files()).toEqual([]);

    await clickUi(s, { sel: SWITCH });
    const shown = await ui(s, { sel: '.backup-state', text: 'Last backup' }).catch(async (e) => {
      throw new Error(`${e}\nstate: ${JSON.stringify(state(await s.storage()))}`);
    });
    expect(await shown.getText()).toContain(BACKUP_DIR);
    await s.shot('auto-backup-on');
    expect(files()).toHaveLength(1);
    expect(JSON.parse(read(files()[0]!)).data[STORAGE_KEYS.tree]).toEqual(TREE);

    // "Back up now" replaces today's file.
    await s.setStorage({
      [STORAGE_KEYS.tree]: { folders: { ...TREE.folders, c: folder('c', 'Cooking') }, rootFolderIds: ['a', 'c'] },
    });
    await clickUi(s, { sel: 'button', text: 'Back up now' });
    await expect.poll(() => read(files()[0]!), { timeout: 8000 }).toContain('Cooking');
    expect(files()).toHaveLength(1);

    // With today's file held open by another program, the data still gets saved.
    const fd = openSync(join(dir, BACKUP_DIR, files()[0]!), 'r');
    try {
      await clickUi(s, { sel: 'button', text: 'Back up now' });
      await expect.poll(() => files().length, { timeout: 8000 }).toBeGreaterThanOrEqual(process.platform === 'win32' ? 2 : 1);
      await waitForStorage(s, (st) => !!state(st)?.lastBackupAt && !state(st)?.lastError, 'a backup without errors');
    } finally {
      closeSync(fd);
    }

    await clickUi(s, { sel: SWITCH });
    await waitForStorage(s, (st) => state(st)?.enabled === false, 'automatic backups turned off');
  });

  it('a change is saved by itself (alarm)', async () => {
    await clickUi(s, { sel: SWITCH });
    await waitForStorage(s, (x) => state(x)?.enabled === true, 'automatic backups on');
    await expect.poll(() => alarm(), { timeout: 8000 }).toBeNull();
    const tree = treeOf(await s.storage())!;
    await s.setStorage({
      [STORAGE_KEYS.tree]: { folders: { ...tree.folders, d: folder('d', 'Drawing') }, rootFolderIds: [...tree.rootFolderIds, 'd'] },
    });
    // The change scheduled a backup; bring it forward instead of waiting for minutes.
    await expect.poll(() => alarm(), { timeout: 8000 }).toBeGreaterThan(Date.now());
    expect(files().some((f) => read(f).includes('Drawing'))).toBe(false);
    await s.browser.execute(async (name: string) => {
      const api = (globalThis as any).browser ?? (globalThis as any).chrome;
      await api.alarms.create(name, { when: Date.now() + 500 });
    }, ALARM);
    const saved = () => files().some((f) => read(f).includes('Drawing'));
    await expect.poll(saved, { timeout: 45_000, interval: 500 }).toBe(true).catch(async () => {
      const st = await s.storage();
      throw new Error(`the change was not backed up; now: ${Date.now()}, alarm: ${await alarm()}, files: ${files()}, state: ${JSON.stringify(state(st))}`);
    });
  }, 90_000);

  it('the file survives losing the extension and restores the folders on a fresh install', async () => {
    if (kind === 'firefox') {
      // A real uninstall. (Chrome can't remove a --load-extension extension from a test.)
      await s.browser.url('about:blank');
      await s.browser.webExtensionUninstall({ extension: FIREFOX_ADDON_ID });
    }
    await s.close();
    const file = files().find((f) => read(f).includes('Drawing'));
    s = await startSession(kind, { downloadDir: dir });
    expect(treeOf(await s.storage())?.rootFolderIds ?? []).toEqual([]);

    await s.openExtensionPage('options.html');
    const input = await ui(s, { sel: 'input[type="file"]' });
    await input.addValue(join(dir, BACKUP_DIR, file!));
    const st = await waitForStorage(s, (x) => !!folderByName(x, 'Drawing'), 'the restored folders');
    expect(folderByName(st, 'Science')).toMatchObject({ childFolderIds: ['b'], playlistIds: ['PLe2ePhysics'] });
    expect(folderByName(st, 'Biology ñ 🧬')).toMatchObject({ parentId: 'a', videos: [{ videoId: 'aaaaaaaaaaa' }] });
  });
});
