import { describe, expect, it } from 'vitest';
import { META_KEY, SCHEMA_VERSION, STORAGE_KEYS } from '../../src/core/model';
import { migrate } from '../../src/core/migrations';
import { FolderStore } from '../../src/core/store';
import { MemoryStorage } from '../../src/core/storage';

const V1 = 'aaaaaaaaaaa';
const meta = { title: 'Video one', channelName: 'Chan' };

async function setup(initial?: Record<string, unknown>) {
  const area = new MemoryStorage(initial);
  const store = await FolderStore.load(area);
  return { area, store };
}

describe('FolderStore', () => {
  it('starts empty and writes the schema version', async () => {
    const { area, store } = await setup();
    expect(store.get().tree.rootFolderIds).toEqual([]);
    expect(area.data[META_KEY]).toEqual({ schemaVersion: SCHEMA_VERSION });
  });

  it('persists only the slices it changed', async () => {
    const { area, store } = await setup();
    const writes: string[][] = [];
    const orig = area.set.bind(area);
    area.set = async (items) => {
      writes.push(Object.keys(items));
      return orig(items);
    };
    store.createFolder({ name: 'Science' });
    await store.flush();
    expect(writes).toEqual([[STORAGE_KEYS.tree]]);
  });

  it('keeps state immutable between changes', async () => {
    const { store } = await setup();
    const before = store.get();
    store.createFolder({ name: 'Science' });
    expect(before.tree.rootFolderIds).toEqual([]);
    expect(store.get().tree).not.toBe(before.tree);
    expect(store.get().videos).toBe(before.videos);
  });

  it('leaves state untouched when an operation throws', async () => {
    const { store } = await setup();
    const before = store.get();
    expect(() => store.createFolder({ name: '' })).toThrow();
    expect(store.get()).toBe(before);
  });

  it('saves videos with metadata and garbage-collects it', async () => {
    const { store } = await setup();
    const a = store.createFolder({ name: 'A' }).result;
    const b = store.createFolder({ name: 'B' }).result;
    store.saveVideo(a.id, V1, meta);
    store.saveVideo(b.id, V1);
    expect(store.get().videos[V1]!.title).toBe('Video one');
    store.removeVideo(a.id, V1);
    expect(store.get().videos[V1]).toBeDefined();
    store.removeVideo(b.id, V1);
    expect(store.get().videos[V1]).toBeUndefined();
  });

  it('undo restores a recursive delete, including video metadata', async () => {
    const { store } = await setup();
    const a = store.createFolder({ name: 'A' }).result;
    store.createFolder({ name: 'Sub', parentId: a.id });
    store.saveVideo(a.id, V1, meta);
    store.assignPlaylist('PL1', a.id);
    const { undo, result } = store.deleteFolder(a.id, 'recursive');
    expect(result.removedFolderIds).toHaveLength(2);
    expect(store.get().videos[V1]).toBeUndefined();
    await undo();
    expect(store.get().tree.rootFolderIds).toEqual([a.id]);
    expect(store.get().tree.folders[a.id]!.playlistIds).toEqual(['PL1']);
    expect(store.get().videos[V1]!.title).toBe('Video one');
  });

  it('collapses or expands many folders in one change', async () => {
    const { store } = await setup();
    const a = store.createFolder({ name: 'A' }).result;
    const b = store.createFolder({ name: 'B', parentId: a.id }).result;
    store.setCollapsedMany([a.id, b.id, 'missing'], true);
    expect(store.get().ui.collapsed).toEqual({ [a.id]: true, [b.id]: true });
    const before = store.get().ui;
    store.setCollapsedMany([a.id, b.id], true);
    expect(store.get().ui).toBe(before);
    store.setCollapsedMany([a.id, b.id], false);
    expect(store.get().ui.collapsed).toEqual({ [a.id]: false, [b.id]: false });
  });

  it('remembers the folded "Folders" section across reloads', async () => {
    const { area, store } = await setup();
    expect(store.get().ui.foldersSectionCollapsed).toBe(false);
    store.setFoldersSectionCollapsed(true);
    await store.flush();
    const again = await FolderStore.load(area);
    expect(again.get().ui.foldersSectionCollapsed).toBe(true);
  });

  it('reloads what it saved', async () => {
    const { area, store } = await setup();
    const a = store.createFolder({ name: 'A', color: '#ab47bc' }).result;
    store.saveVideo(a.id, V1, meta);
    await store.flush();
    const again = await FolderStore.load(area);
    expect(again.get()).toEqual(store.get());
    expect(again.loadProblems).toEqual([]);
  });

  it('syncs changes between two instances (two tabs)', async () => {
    const area = new MemoryStorage();
    const tab1 = await FolderStore.load(area);
    const tab2 = await FolderStore.load(area);
    let notified = 0;
    tab2.subscribe(() => notified++);
    tab1.createFolder({ name: 'Shared' });
    await tab1.flush();
    expect(tab2.get().tree.rootFolderIds).toHaveLength(1);
    expect(notified).toBe(1);
  });

  it('recordPlaylists only writes when something changed', async () => {
    const { store } = await setup();
    store.recordPlaylists({ PL1: { title: 'Physics' } });
    const s1 = store.get();
    store.recordPlaylists({ PL1: { title: 'Physics' } });
    expect(store.get()).toBe(s1);
    store.recordPlaylists({ PL1: { title: 'Physics 2' } });
    expect(store.get().playlists.PL1!.title).toBe('Physics 2');
  });

  it('exports and imports (replace + merge)', async () => {
    const { store } = await setup();
    const a = store.createFolder({ name: 'A' }).result;
    store.saveVideo(a.id, V1, meta);
    const backup = JSON.parse(JSON.stringify(store.exportBackup()));

    const other = (await setup()).store;
    const local = other.createFolder({ name: 'Local' }).result;
    other.importBackup(backup, 'merge');
    expect(other.get().tree.rootFolderIds).toEqual([local.id, a.id]);
    expect(other.get().videos[V1]!.title).toBe('Video one');

    other.importBackup(backup, 'replace');
    expect(other.get().tree.rootFolderIds).toEqual([a.id]);

    expect(() => other.importBackup({ hello: 1 }, 'replace')).toThrow(/not a Better YT Playlists backup/);
  });

  it('repairs corrupted stored data on load', async () => {
    const { store } = await setup({
      [STORAGE_KEYS.tree]: { folders: { x: { name: 'X', parentId: 'missing' } }, rootFolderIds: [] },
    });
    expect(store.get().tree.rootFolderIds).toEqual(['x']);
    expect(store.loadProblems.length).toBeGreaterThan(0);
  });
});

describe('migrate', () => {
  it('runs migrations in order', () => {
    const out = migrate({ n: 0 }, 1, { 1: (d) => ({ n: (d.n as number) + 1 }), 2: (d) => ({ n: (d.n as number) * 10 }) }, 3);
    expect(out).toEqual({ n: 10 });
  });
  it('refuses data from a newer schema', () => {
    expect(() => migrate({}, SCHEMA_VERSION + 1)).toThrow(/newer version/);
  });
});
