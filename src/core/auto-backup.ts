/**
 * Automatic backups (opt-in): decides when a backup file is due, what goes in it and what it is
 * called. The browser part (permission, downloads, alarms) is in entrypoints/background.ts.
 *
 * Uninstalling the extension wipes storage.local, so the copy has to live outside the browser.
 * Rules that keep a good file from being replaced by a worse one:
 * - Nothing is written while there are no folders (fresh install, "Delete all data", or a
 *   folder tree that can't be read).
 * - The file name has an ID created when backups are turned on. A reinstall or another browser
 *   gets its own files.
 * - One file per day. When the data shrank since the last backup, a new file is started; also
 *   when today's file can't be replaced (antivirus, a sync client or an editor has it open).
 */
import type { Backup } from './store';
import { BACKUP_FORMAT } from './store';
import { META_KEY, SCHEMA_VERSION, STORAGE_KEYS } from './model';
import { repairTree } from './repair';
import type { StorageArea } from './storage';

export const AUTO_BACKUP_KEY = 'btyp:backup';
/** Subfolder of the browser's download folder. */
export const BACKUP_DIR = 'Better YT Playlists';
/** Changes are collected for a minute, and files are written at most every 10 minutes. */
export const SETTLE_MS = 60_000;
export const MIN_INTERVAL_MS = 10 * 60_000;
/** Scheduled tries for the same data before waiting for a change or a browser restart. */
export const MAX_TRIES = 3;

export interface AutoBackupState {
  enabled: boolean;
  id: string;
  lastAttemptAt?: number;
  lastBackupAt?: number;
  /** Where the last file was saved, as the browser reports it. */
  lastFile?: string;
  lastError?: string;
  /** Hash of the folder tree in the last file. */
  savedHash?: string;
  /** Hash of the folder tree that couldn't be saved, and how many times in a row. */
  failedHash?: string;
  tries?: number;
  /** Local date, number and item count of the last file. */
  day?: string;
  part?: number;
  items?: number;
}

/** Messages from the options page to the background script. */
export type AutoBackupMessage = { type: 'btyp:auto-backup'; action: 'enable' | 'disable' | 'run' };

/** Writes a file below the download folder and resolves with its full path. */
export type SaveFile = (path: string, json: string) => Promise<string>;

const localDay = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class AutoBackup {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private area: StorageArea,
    private save: SaveFile,
    private now: () => number = Date.now,
  ) {}

  /** Turn backups on and write the first file right away. */
  enable = () =>
    this.serial(async () => {
      const prev = await this.read();
      await this.write({ ...prev, id: prev.id || newId(), enabled: true });
      return this.backUp(true);
    });

  disable = () =>
    this.serial(async () => {
      const next = { ...(await this.read()), enabled: false };
      delete next.lastError;
      return this.write(next);
    });

  /** Write a file if the folders changed since the last one (always, with `force`). */
  run = (force = false) => this.serial(() => this.backUp(force));

  /** When the next file is due, or null when there is nothing to back up. */
  nextRunAt = () =>
    this.serial(async () => {
      const state = await this.read();
      if (!state.enabled) return null;
      const data = await this.collect();
      if (!data.hasFolders || data.hash === state.savedHash) return null;
      if (data.hash === state.failedHash && (state.tries ?? 0) >= MAX_TRIES) return null;
      return Math.max(this.now() + SETTLE_MS, (state.lastAttemptAt ?? 0) + MIN_INTERVAL_MS);
    });

  /** One operation at a time: they all read, then write, the same storage key. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn);
    this.queue = p.catch(() => {});
    return p;
  }

  private async read(): Promise<AutoBackupState> {
    const v = (await this.area.get([AUTO_BACKUP_KEY]))[AUTO_BACKUP_KEY];
    return v && typeof v === 'object' ? (v as AutoBackupState) : { enabled: false, id: '' };
  }

  private async write(state: AutoBackupState) {
    await this.area.set({ [AUTO_BACKUP_KEY]: state });
    return state;
  }

  /** The stored data as it is, not repaired: a backup must not lose what repair would drop. */
  private async collect() {
    const raw = await this.area.get([META_KEY, ...Object.values(STORAGE_KEYS)]);
    const { [META_KEY]: meta, ...data } = raw;
    const folders = Object.values(repairTree(data[STORAGE_KEYS.tree]).folders);
    return {
      data,
      schemaVersion: (meta as { schemaVersion?: number } | undefined)?.schemaVersion ?? SCHEMA_VERSION,
      hasFolders: folders.length > 0,
      items: folders.reduce((n, f) => n + 1 + f.playlistIds.length + f.videos.length, 0),
      // Only the tree counts as a change: titles and "last seen" times refresh all the time.
      hash: await sha256(JSON.stringify(data[STORAGE_KEYS.tree] ?? null)),
    };
  }

  private async backUp(force: boolean): Promise<AutoBackupState> {
    const state = await this.read();
    if (!state.enabled) return state;
    const { data, schemaVersion, hasFolders, items, hash } = await this.collect();
    if (!hasFolders || (!force && hash === state.savedHash)) return state;

    const now = this.now();
    const day = localDay(now);
    const part = state.day !== day ? 1 : (state.part ?? 1) + (items < (state.items ?? 0) ? 1 : 0);
    const backup: Backup = { format: BACKUP_FORMAT, schemaVersion, exportedAt: new Date(now).toISOString(), data };
    const json = JSON.stringify(backup, null, 2);
    const save = (n: number) =>
      this.save(`${BACKUP_DIR}/better-yt-playlists-${day}-${state.id}${n > 1 ? `-${n}` : ''}.json`, json);
    const { lastError: _e, failedHash, tries = 0, ...rest } = state;
    const done = (lastFile: string, n: number) =>
      this.write({ ...rest, lastAttemptAt: now, lastBackupAt: now, lastFile, savedHash: hash, day, part: n, items });
    try {
      return await save(part).then(
        (file) => done(file, part),
        async () => done(await save(part + 1), part + 1),
      );
    } catch (e) {
      const lastError = e instanceof Error ? e.message : String(e);
      return this.write({ ...rest, lastAttemptAt: now, lastError, failedHash: hash, tries: failedHash === hash ? tries + 1 : 1 });
    }
  }
}
