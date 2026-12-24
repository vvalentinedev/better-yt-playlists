/**
 * FolderStore: the single source of truth for extension data in a given context
 * (a YouTube tab, the popup, the options page).
 *
 * - Holds an immutable `State` snapshot. Every change creates new objects for the slices
 *   it touched, so UI code can compare by reference.
 * - Persists only the changed slices, each under its own storage key (PLAN.md §5.2).
 * - Follows `storage.onChanged`, so all tabs stay in sync.
 * - Every mutation returns an `undo` function that restores the slices it changed.
 */
import { migrate, type RawData } from './migrations';
import {
  META_KEY,
  SCHEMA_VERSION,
  STORAGE_KEYS,
  emptyState,
  isVideoId,
  type FolderId,
  type PlaylistId,
  type PlaylistMeta,
  type Settings,
  type State,
  type StateKey,
  type VideoId,
  type VideoMeta,
} from './model';
import { repairPlaylists, repairSettings, repairTree, repairUi, repairVideos } from './repair';
import type { StorageArea } from './storage';
import * as T from './tree';

export type Undo = () => Promise<void>;
export interface Result<R> {
  result: R;
  undo: Undo;
}
export type Listener = (state: State, prev: State) => void;

const KEY_TO_SLICE = Object.fromEntries(Object.entries(STORAGE_KEYS).map(([s, k]) => [k, s])) as Record<
  string,
  StateKey
>;

export const BACKUP_FORMAT = 'better-yt-playlists-backup';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  data: RawData;
}

/** Build a valid State from raw stored data (already migrated). Reports fixes in `problems`. */
export function stateFromRaw(raw: RawData, problems: string[] = []): State {
  const tree = repairTree(raw[STORAGE_KEYS.tree], problems);
  return {
    tree,
    videos: repairVideos(raw[STORAGE_KEYS.videos], tree, problems),
    playlists: repairPlaylists(raw[STORAGE_KEYS.playlists]),
    ui: repairUi(raw[STORAGE_KEYS.ui], tree),
    settings: repairSettings(raw[STORAGE_KEYS.settings]),
  };
}

export function stateToRaw(state: State): RawData {
  const out: RawData = {};
  for (const [slice, key] of Object.entries(STORAGE_KEYS)) out[key] = state[slice as StateKey];
  return out;
}

/** Drop metadata of videos no folder references anymore. */
function gcVideos(tree: State['tree'], videos: State['videos']) {
  const used = T.allVideoIds(tree);
  for (const id of Object.keys(videos)) if (!used.has(id)) delete videos[id];
}

export class FolderStore {
  private state: State;
  private listeners = new Set<Listener>();
  /** JSON of what this instance last wrote/read per key, to ignore our own change echoes. */
  private known = new Map<string, string>();
  private writeQueue: Promise<void> = Promise.resolve();
  private unsubscribeStorage: () => void;
  /** Fixes applied while loading (empty when the data was healthy). */
  readonly loadProblems: string[];

  private constructor(
    private area: StorageArea,
    state: State,
    problems: string[],
  ) {
    this.state = state;
    this.loadProblems = problems;
    for (const [slice, key] of Object.entries(STORAGE_KEYS)) {
      this.known.set(key, JSON.stringify(state[slice as StateKey]));
    }
    this.unsubscribeStorage = area.onChanged((changes) => this.onExternalChange(changes));
  }

  static async load(area: StorageArea): Promise<FolderStore> {
    const keys = [META_KEY, ...Object.values(STORAGE_KEYS)];
    const raw = await area.get(keys);
    const meta = raw[META_KEY] as { schemaVersion?: number } | undefined;
    const version = typeof meta?.schemaVersion === 'number' ? meta.schemaVersion : SCHEMA_VERSION;
    const migrated = migrate(raw, version);
    const problems: string[] = [];
    const state = stateFromRaw(migrated, problems);
    const store = new FolderStore(area, state, problems);
    if (version !== SCHEMA_VERSION || !meta || problems.length) {
      await area.set({ [META_KEY]: { schemaVersion: SCHEMA_VERSION }, ...stateToRaw(state) });
    }
    return store;
  }

  dispose() {
    this.unsubscribeStorage();
    this.listeners.clear();
  }

  get(): State {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Resolves once all pending writes have reached storage. */
  flush(): Promise<void> {
    return this.writeQueue;
  }

  // ───────────────────────────── core machinery ─────────────────────────────

  private replace(next: Partial<State>, persist: boolean) {
    const prev = this.state;
    this.state = { ...prev, ...next };
    if (persist) {
      const items: Record<string, unknown> = {};
      for (const slice of Object.keys(next) as StateKey[]) {
        const key = STORAGE_KEYS[slice];
        const json = JSON.stringify(next[slice]);
        this.known.set(key, json);
        items[key] = JSON.parse(json);
      }
      this.writeQueue = this.writeQueue
        .then(() => this.area.set(items))
        .catch((e) => console.error('[btyp] failed to save', e));
    }
    for (const l of this.listeners) {
      try {
        l(this.state, prev);
      } catch (e) {
        console.error('[btyp] listener failed', e);
      }
    }
  }

  /**
   * Run `fn` on deep copies of the given slices. If it throws, nothing changes.
   * Otherwise the copies become the new state and are persisted.
   */
  private mutate<K extends StateKey, R>(keys: K[], fn: (draft: Pick<State, K>) => R): Result<R> {
    const before = {} as Pick<State, K>;
    const draft = {} as Pick<State, K>;
    for (const k of keys) {
      before[k] = this.state[k];
      draft[k] = structuredClone(this.state[k]);
    }
    const result = fn(draft);
    this.replace(draft, true);
    const undo: Undo = async () => {
      this.replace(before, true);
      await this.flush();
    };
    return { result, undo };
  }

  private onExternalChange(changes: Record<string, unknown>) {
    const next: Partial<State> = {};
    for (const [key, value] of Object.entries(changes)) {
      const slice = KEY_TO_SLICE[key];
      if (!slice) continue;
      const json = JSON.stringify(value ?? null);
      if (this.known.get(key) === json) continue; // our own write echoing back
      this.known.set(key, json);
      (next as Record<string, unknown>)[slice] = value;
    }
    if (!Object.keys(next).length) return;
    const tree = next.tree !== undefined ? repairTree(next.tree) : this.state.tree;
    const repaired: Partial<State> = {};
    if (next.tree !== undefined) repaired.tree = tree;
    if (next.videos !== undefined) repaired.videos = repairVideos(next.videos, tree);
    if (next.playlists !== undefined) repaired.playlists = repairPlaylists(next.playlists);
    if (next.ui !== undefined) repaired.ui = repairUi(next.ui, tree);
    if (next.settings !== undefined) repaired.settings = repairSettings(next.settings);
    this.replace(repaired, false);
  }

  // ───────────────────────────── folders ─────────────────────────────

  createFolder(input: T.CreateFolderInput) {
    return this.mutate(['tree'], (d) => T.createFolder(d.tree, input));
  }

  updateFolder(id: FolderId, patch: T.FolderPatch) {
    return this.mutate(['tree'], (d) => T.updateFolder(d.tree, id, patch));
  }

  moveFolder(id: FolderId, newParentId: FolderId | null, index?: number) {
    return this.mutate(['tree'], (d) => T.moveFolder(d.tree, id, newParentId, index));
  }

  reorderRoot(fromIndex: number, toIndex: number) {
    return this.mutate(['tree'], (d) => T.reorderRoot(d.tree, fromIndex, toIndex));
  }

  reorderInFolder(folderId: FolderId, list: 'playlists' | 'videos' | 'folders', fromIndex: number, toIndex: number) {
    return this.mutate(['tree'], (d) => T.reorderInFolder(d.tree, folderId, list, fromIndex, toIndex));
  }

  deleteFolder(id: FolderId, mode: T.DeleteMode) {
    return this.mutate(['tree', 'videos', 'ui'], (d) => {
      const r = T.deleteFolder(d.tree, id, mode);
      gcVideos(d.tree, d.videos);
      for (const fid of r.removedFolderIds) delete d.ui.collapsed[fid];
      if (d.ui.lastParentId && !d.tree.folders[d.ui.lastParentId]) d.ui.lastParentId = null;
      return r;
    });
  }

  // ───────────────────────────── playlists ─────────────────────────────

  assignPlaylist(playlistId: PlaylistId, folderId: FolderId | null, index?: number) {
    return this.mutate(['tree'], (d) => T.assignPlaylist(d.tree, playlistId, folderId, index));
  }

  /**
   * Record playlists seen on YouTube. Writes only if something actually changed, so it is
   * cheap to call on every page scan. `lastSeenAt` is refreshed at most once an hour.
   */
  recordPlaylists(seen: Record<PlaylistId, Omit<PlaylistMeta, 'lastSeenAt'>>) {
    const now = Date.now();
    const cur = this.state.playlists;
    const changed = Object.entries(seen).some(([id, m]) => {
      const c = cur[id];
      return (
        !c ||
        c.title !== m.title ||
        (m.thumbnailUrl !== undefined && c.thumbnailUrl !== m.thumbnailUrl) ||
        (m.videoCount !== undefined && c.videoCount !== m.videoCount) ||
        now - c.lastSeenAt > 3_600_000
      );
    });
    if (!changed) return;
    this.mutate(['playlists'], (d) => {
      for (const [id, m] of Object.entries(seen)) {
        const c = d.playlists[id];
        d.playlists[id] = {
          title: m.title || c?.title || id,
          ...((m.thumbnailUrl ?? c?.thumbnailUrl) ? { thumbnailUrl: m.thumbnailUrl ?? c?.thumbnailUrl } : {}),
          ...((m.videoCount ?? c?.videoCount) !== undefined ? { videoCount: m.videoCount ?? c?.videoCount } : {}),
          lastSeenAt: now,
        };
      }
    });
  }

  // ───────────────────────────── videos ─────────────────────────────

  /** Save a video directly into a folder. Returns false if it was already there. */
  saveVideo(folderId: FolderId, videoId: VideoId, meta?: Omit<VideoMeta, 'capturedAt'>) {
    if (!isVideoId(videoId)) throw new Error(`Invalid video ID ${videoId}`);
    return this.mutate(['tree', 'videos'], (d) => {
      const added = T.addVideo(d.tree, folderId, videoId);
      upsertMeta(d.videos, videoId, meta);
      return added;
    });
  }

  removeVideo(folderId: FolderId, videoId: VideoId) {
    return this.mutate(['tree', 'videos'], (d) => {
      const removed = T.removeVideo(d.tree, folderId, videoId);
      gcVideos(d.tree, d.videos);
      return removed;
    });
  }

  moveVideo(fromId: FolderId, toId: FolderId, videoId: VideoId) {
    return this.mutate(['tree'], (d) => T.moveVideo(d.tree, fromId, toId, videoId));
  }

  copyVideo(toId: FolderId, videoId: VideoId) {
    return this.mutate(['tree'], (d) => T.addVideo(d.tree, toId, videoId));
  }

  /** Refresh metadata of a video that is saved in at least one folder (no-op otherwise). */
  refreshVideoMeta(videoId: VideoId, meta: Partial<Omit<VideoMeta, 'capturedAt'>>) {
    const cur = this.state.videos[videoId];
    if (!cur) return;
    const same = (Object.keys(meta) as (keyof typeof meta)[]).every((k) => cur[k] === meta[k]);
    if (same && Date.now() - cur.capturedAt < 86_400_000) return;
    this.mutate(['videos'], (d) => upsertMeta(d.videos, videoId, { ...cur, ...meta }));
  }

  // ───────────────────────────── ui + settings ─────────────────────────────

  setCollapsed(folderId: FolderId, collapsed: boolean) {
    if (this.state.ui.collapsed[folderId] === collapsed) return;
    this.mutate(['ui'], (d) => {
      d.ui.collapsed[folderId] = collapsed;
    });
  }

  /** Collapse or expand many folders at once (one write). */
  setCollapsedMany(folderIds: FolderId[], collapsed: boolean) {
    const ids = folderIds.filter((id) => this.state.tree.folders[id] && this.state.ui.collapsed[id] !== collapsed);
    if (!ids.length) return;
    this.mutate(['ui'], (d) => {
      for (const id of ids) d.ui.collapsed[id] = collapsed;
    });
  }

  setFoldersSectionCollapsed(collapsed: boolean) {
    if (this.state.ui.foldersSectionCollapsed === collapsed) return;
    this.mutate(['ui'], (d) => {
      d.ui.foldersSectionCollapsed = collapsed;
    });
  }

  setLastParent(folderId: FolderId | null) {
    if (this.state.ui.lastParentId === folderId) return;
    this.mutate(['ui'], (d) => {
      d.ui.lastParentId = folderId;
    });
  }

  updateSettings(patch: Partial<Settings>) {
    return this.mutate(['settings'], (d) => {
      d.settings = repairSettings({ ...d.settings, ...patch });
    });
  }

  // ───────────────────────────── backup ─────────────────────────────

  exportBackup(): Backup {
    return {
      format: BACKUP_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: structuredClone(stateToRaw(this.state)),
    };
  }

  /**
   * Import a backup. `replace` swaps all data; `merge` adds the backup's folders, playlists
   * and videos to the current data (current data wins on conflicts).
   */
  importBackup(input: unknown, mode: 'replace' | 'merge') {
    const backup = parseBackup(input);
    const problems: string[] = [];
    const incoming = stateFromRaw(migrate(backup.data, backup.schemaVersion), problems);
    const next = mode === 'replace' ? incoming : mergeStates(this.state, incoming);
    const r = this.mutate(['tree', 'videos', 'playlists', 'ui', 'settings'], (d) => {
      Object.assign(d, next);
    });
    return { ...r, result: { problems } };
  }

  resetAll() {
    return this.mutate(['tree', 'videos', 'playlists', 'ui', 'settings'], (d) => {
      Object.assign(d, emptyState());
    });
  }
}

function upsertMeta(videos: State['videos'], id: VideoId, meta?: Partial<Omit<VideoMeta, 'capturedAt'>>) {
  const cur = videos[id];
  if (!meta) {
    if (!cur) videos[id] = { title: '', channelName: '', capturedAt: 0 };
    return;
  }
  const next: VideoMeta = {
    title: meta.title || cur?.title || '',
    channelName: meta.channelName || cur?.channelName || '',
    capturedAt: Date.now(),
  };
  const channelId = meta.channelId ?? cur?.channelId;
  if (channelId) next.channelId = channelId;
  const dur = meta.durationSeconds ?? cur?.durationSeconds;
  if (dur !== undefined) next.durationSeconds = dur;
  if (meta.unavailable ?? cur?.unavailable) next.unavailable = true;
  if (meta.unavailable === false) delete next.unavailable;
  videos[id] = next;
}

export function parseBackup(input: unknown): Backup {
  const obj = typeof input === 'string' ? JSON.parse(input) : input;
  if (!obj || typeof obj !== 'object' || (obj as Backup).format !== BACKUP_FORMAT) {
    throw new Error('This file is not a Better YT Playlists backup.');
  }
  const b = obj as Backup;
  if (typeof b.schemaVersion !== 'number' || !b.data || typeof b.data !== 'object') {
    throw new Error('The backup file is incomplete or damaged.');
  }
  return b;
}

/** Current data wins; incoming folders/items are added. The result is repaired. */
export function mergeStates(current: State, incoming: State): State {
  const tree = structuredClone(current.tree);
  for (const f of Object.values(incoming.tree.folders)) {
    const mine = tree.folders[f.id];
    if (!mine) {
      tree.folders[f.id] = structuredClone(f);
      if (f.parentId === null) tree.rootFolderIds.push(f.id);
      continue;
    }
    for (const c of f.childFolderIds) if (!mine.childFolderIds.includes(c)) mine.childFolderIds.push(c);
    for (const p of f.playlistIds) if (!mine.playlistIds.includes(p)) mine.playlistIds.push(p);
    for (const v of f.videos) if (!mine.videos.some((x) => x.videoId === v.videoId)) mine.videos.push(v);
  }
  // New subfolders of existing folders are linked through childFolderIds; repair fixes the rest.
  const problems: string[] = [];
  const repairedTree = repairTree(tree, problems);
  const videos = { ...incoming.videos, ...current.videos };
  return {
    tree: repairedTree,
    videos: repairVideos(videos, repairedTree),
    playlists: { ...incoming.playlists, ...current.playlists },
    ui: repairUi(current.ui, repairedTree),
    settings: current.settings,
  };
}
