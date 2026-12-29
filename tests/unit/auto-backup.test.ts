import { describe, expect, it } from 'vitest';
import { AUTO_BACKUP_KEY, AutoBackup, MAX_TRIES, MIN_INTERVAL_MS, SETTLE_MS, type AutoBackupState } from '../../src/core/auto-backup';
import { STORAGE_KEYS } from '../../src/core/model';
import { FolderStore } from '../../src/core/store';
import { MemoryStorage } from '../../src/core/storage';

async function setup() {
  const area = new MemoryStorage();
  const store = await FolderStore.load(area);
  const files = new Map<string, string>();
  const env = { now: new Date(2026, 0, 5, 12).getTime(), fail: false, locked: '' };
  const backup = new AutoBackup(
    area,
    async (path, json) => {
      if (env.fail) throw new Error('disk full');
      if (env.locked === path) throw new Error('FILE_ACCESS_DENIED');
      files.set(path, json);
      return `/home/me/Downloads/${path}`;
    },
    () => env.now,
  );
  const add = async (name: string) => {
    const f = store.createFolder({ name }).result;
    await store.flush();
    return f;
  };
  return { area, store, files, env, backup, add, state: () => area.data[AUTO_BACKUP_KEY] as AutoBackupState };
}

describe('AutoBackup', () => {
  it('does nothing until it is turned on', async () => {
    const { backup, files, add } = await setup();
    await add('A');
    await backup.run(true);
    expect(await backup.nextRunAt()).toBeNull();
    expect(files.size).toBe(0);
  });

  it('writes a file right away that restores everything on a fresh install', async () => {
    const { backup, files, add, store } = await setup();
    const a = await add('A');
    store.createFolder({ name: 'Sub', parentId: a.id });
    store.assignPlaylist('PL1', a.id);
    store.saveVideo(a.id, 'aaaaaaaaaaa', { title: 'V', channelName: 'C' });
    await store.flush();
    await backup.enable();
    const [[path, json]] = [...files] as [[string, string]];
    expect(path).toMatch(/^Better YT Playlists\/better-yt-playlists-2026-01-05-[0-9a-f]{6}\.json$/);

    const fresh = await FolderStore.load(new MemoryStorage());
    expect(fresh.importBackup(json, 'merge').result.problems).toEqual([]);
    expect(fresh.get().tree).toEqual(store.get().tree);
    expect(fresh.get().videos).toEqual(store.get().videos);
  });

  it('schedules only when folders changed, at most every 10 minutes', async () => {
    const { backup, env, add, store } = await setup();
    await add('A');
    await backup.enable();
    expect(await backup.nextRunAt()).toBeNull();
    store.recordPlaylists({ PL1: { title: 'Seen on YouTube' } });
    await store.flush();
    expect(await backup.nextRunAt()).toBeNull();
    await add('B');
    expect(await backup.nextRunAt()).toBe(env.now + MIN_INTERVAL_MS);
    env.now += 2 * MIN_INTERVAL_MS;
    expect(await backup.nextRunAt()).toBe(env.now + SETTLE_MS);
    await backup.run();
    expect(await backup.nextRunAt()).toBeNull();
  });

  it('one file per day, and a new one when the data shrank', async () => {
    const { backup, files, env, add, store } = await setup();
    const a = await add('A');
    await backup.enable();
    await add('B');
    await backup.run();
    expect(files.size).toBe(1);
    store.deleteFolder(a.id, 'recursive');
    await store.flush();
    await backup.run();
    expect([...files.keys()][1]).toMatch(/-2\.json$/);
    expect([...files.values()][0]).toContain('"A"');
    env.now += 86_400_000;
    await add('C');
    await backup.run();
    expect([...files.keys()][2]).toMatch(/2026-01-06-[0-9a-f]{6}\.json$/);
  });

  it('never replaces a backup with empty or unreadable data', async () => {
    const { area, backup, files, add, store } = await setup();
    await add('A');
    await backup.enable();
    const before = [...files];
    store.resetAll();
    await store.flush();
    await backup.run(true);
    await area.set({ [STORAGE_KEYS.tree]: 'garbage' });
    await backup.run(true);
    expect(await backup.nextRunAt()).toBeNull();
    expect([...files]).toEqual(before);
  });

  it('a reinstall gets its own file name', async () => {
    const names = [];
    for (let i = 0; i < 2; i++) {
      const { backup, files, add } = await setup();
      await add('A');
      await backup.enable();
      names.push([...files.keys()][0]);
    }
    expect(names[0]).not.toBe(names[1]);
  });

  it('reports a failure, retries a few times, and recovers', async () => {
    const { backup, env, add, state } = await setup();
    await add('A');
    env.fail = true;
    await backup.enable();
    expect(state().lastError).toBe('disk full');
    expect(state().lastBackupAt).toBeUndefined();
    for (let i = 1; i < MAX_TRIES; i++) {
      expect(await backup.nextRunAt()).toBe(env.now + MIN_INTERVAL_MS);
      await backup.run();
    }
    expect(await backup.nextRunAt()).toBeNull();
    env.fail = false;
    await backup.run(); // next browser start
    expect(state().lastError).toBeUndefined();
    expect(state().lastBackupAt).toBe(env.now);
  });

  it("starts a new file when another program has today's file open", async () => {
    const { backup, env, files, add, state } = await setup();
    await add('A');
    await backup.enable();
    env.locked = [...files.keys()][0]!;
    await add('B');
    await backup.run();
    expect(state().lastError).toBeUndefined();
    expect([...files.keys()][1]).toMatch(/-2\.json$/);
    expect([...files.values()][1]).toContain('"B"');
  });

  it('stops when turned off', async () => {
    const { backup, files, add } = await setup();
    await add('A');
    await backup.enable();
    await backup.disable();
    await add('B');
    expect(await backup.nextRunAt()).toBeNull();
    await backup.run(true);
    expect([...files.values()][0]).not.toContain('"B"');
  });
});
