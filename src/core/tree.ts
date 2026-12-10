/**
 * Pure folder-tree operations. Every function that changes something takes a *draft*
 * FolderTree (a copy owned by the caller) and mutates it in place; the store takes care of
 * copying, persisting and undo. Invalid operations throw a TreeError and leave the draft
 * untouched.
 */
import { DEFAULT_FOLDER_COLOR, isHexColor } from './colors';
import { newFolderId } from './ids';
import {
  MAX_DEPTH,
  type Folder,
  type FolderId,
  type FolderTree,
  type PlaylistId,
  type VideoId,
} from './model';

export class TreeError extends Error {
  constructor(
    public readonly code:
      | 'not-found'
      | 'too-deep'
      | 'cycle'
      | 'invalid-name'
      | 'invalid-color',
    message: string,
  ) {
    super(message);
    this.name = 'TreeError';
  }
}

export const MAX_NAME_LENGTH = 100;

// ───────────────────────────── queries ─────────────────────────────

export function getFolder(tree: FolderTree, id: FolderId): Folder {
  const f = tree.folders[id];
  if (!f) throw new TreeError('not-found', `Folder ${id} not found`);
  return f;
}

/** Ordered child IDs of a folder, or the top-level list for `null`. */
export function childIdsOf(tree: FolderTree, parentId: FolderId | null): FolderId[] {
  return parentId === null ? tree.rootFolderIds : getFolder(tree, parentId).childFolderIds;
}

export function childrenOf(tree: FolderTree, parentId: FolderId | null): Folder[] {
  return childIdsOf(tree, parentId)
    .map((id) => tree.folders[id])
    .filter((f): f is Folder => !!f);
}

/** Folders from the top level down to `id` (inclusive). */
export function getPath(tree: FolderTree, id: FolderId): Folder[] {
  const path: Folder[] = [];
  let cur: Folder | undefined = tree.folders[id];
  const seen = new Set<FolderId>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? tree.folders[cur.parentId] : undefined;
  }
  return path;
}

/** 1 for a top-level folder. */
export const depthOf = (tree: FolderTree, id: FolderId) => getPath(tree, id).length;

/** Levels in the subtree rooted at `id` (1 for a folder without subfolders). */
export function subtreeHeight(tree: FolderTree, id: FolderId): number {
  const f = tree.folders[id];
  if (!f) return 0;
  let max = 0;
  for (const c of f.childFolderIds) max = Math.max(max, subtreeHeight(tree, c));
  return 1 + max;
}

/** All folder IDs below `id` (not including it), depth-first. */
export function descendantIds(tree: FolderTree, id: FolderId): FolderId[] {
  const out: FolderId[] = [];
  const walk = (fid: FolderId) => {
    for (const c of tree.folders[fid]?.childFolderIds ?? []) {
      out.push(c);
      walk(c);
    }
  };
  walk(id);
  return out;
}

export function isSelfOrDescendant(tree: FolderTree, ancestor: FolderId, candidate: FolderId): boolean {
  let cur: FolderId | null = candidate;
  const seen = new Set<FolderId>();
  while (cur && !seen.has(cur)) {
    if (cur === ancestor) return true;
    seen.add(cur);
    cur = tree.folders[cur]?.parentId ?? null;
  }
  return false;
}

/** Can `id` be moved under `newParentId` without creating a cycle or exceeding MAX_DEPTH? */
export function canMoveFolder(tree: FolderTree, id: FolderId, newParentId: FolderId | null): boolean {
  if (!tree.folders[id]) return false;
  if (newParentId === null) return subtreeHeight(tree, id) <= MAX_DEPTH;
  if (!tree.folders[newParentId]) return false;
  if (isSelfOrDescendant(tree, id, newParentId)) return false;
  return depthOf(tree, newParentId) + subtreeHeight(tree, id) <= MAX_DEPTH;
}

/** Can a new subfolder be created under `parentId`? */
export const canCreateIn = (tree: FolderTree, parentId: FolderId | null) =>
  parentId === null || (!!tree.folders[parentId] && depthOf(tree, parentId) < MAX_DEPTH);

/** Depth-first list of all folders in display order, with their depth (1-based). */
export function flatten(tree: FolderTree): { folder: Folder; depth: number }[] {
  const out: { folder: Folder; depth: number }[] = [];
  const walk = (ids: FolderId[], depth: number) => {
    for (const id of ids) {
      const f = tree.folders[id];
      if (!f) continue;
      out.push({ folder: f, depth });
      walk(f.childFolderIds, depth + 1);
    }
  };
  walk(tree.rootFolderIds, 1);
  return out;
}

/** Map playlist ID -> folder ID holding it. */
export function playlistFolderIndex(tree: FolderTree): Map<PlaylistId, FolderId> {
  const m = new Map<PlaylistId, FolderId>();
  for (const f of Object.values(tree.folders)) for (const p of f.playlistIds) m.set(p, f.id);
  return m;
}

export function folderOfPlaylist(tree: FolderTree, playlistId: PlaylistId): FolderId | null {
  for (const f of Object.values(tree.folders)) if (f.playlistIds.includes(playlistId)) return f.id;
  return null;
}

/** IDs of folders that hold `videoId` directly. */
export function foldersContainingVideo(tree: FolderTree, videoId: VideoId): FolderId[] {
  return Object.values(tree.folders)
    .filter((f) => f.videos.some((v) => v.videoId === videoId))
    .map((f) => f.id);
}

export function allVideoIds(tree: FolderTree): Set<VideoId> {
  const s = new Set<VideoId>();
  for (const f of Object.values(tree.folders)) for (const v of f.videos) s.add(v.videoId);
  return s;
}

export interface FolderCounts {
  folders: number;
  playlists: number;
  videos: number;
}

/** Direct contents of a folder. */
export function countsFor(tree: FolderTree, id: FolderId): FolderCounts {
  const f = getFolder(tree, id);
  return { folders: f.childFolderIds.length, playlists: f.playlistIds.length, videos: f.videos.length };
}

/** Everything inside a folder, recursively (not counting the folder itself). */
export function deepCountsFor(tree: FolderTree, id: FolderId): FolderCounts {
  const ids = [id, ...descendantIds(tree, id)];
  const c: FolderCounts = { folders: ids.length - 1, playlists: 0, videos: 0 };
  for (const fid of ids) {
    const f = tree.folders[fid];
    if (!f) continue;
    c.playlists += f.playlistIds.length;
    c.videos += f.videos.length;
  }
  return c;
}

// ───────────────────────────── helpers ─────────────────────────────

function cleanName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim();
  if (!n) throw new TreeError('invalid-name', 'Folder name cannot be empty');
  return n.slice(0, MAX_NAME_LENGTH);
}

function clampIndex(i: number | undefined, len: number) {
  if (i === undefined || i < 0 || i > len) return len;
  return Math.floor(i);
}

/** Move `item` within `list` to `toIndex` (index in the list *after* removal). */
function moveWithin<T>(list: T[], fromIndex: number, toIndex: number) {
  const [item] = list.splice(fromIndex, 1);
  list.splice(clampIndex(toIndex, list.length), 0, item as T);
}

function removeFromList<T>(list: T[], item: T): number {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
  return i;
}

// ───────────────────────────── folder mutations ─────────────────────────────

export interface CreateFolderInput {
  name: string;
  parentId?: FolderId | null;
  color?: string;
  icon?: string;
  index?: number;
  id?: FolderId;
}

export function createFolder(tree: FolderTree, input: CreateFolderInput, now = Date.now()): Folder {
  const parentId = input.parentId ?? null;
  if (parentId !== null) getFolder(tree, parentId);
  if (!canCreateIn(tree, parentId)) {
    throw new TreeError('too-deep', `Folders can only be nested ${MAX_DEPTH} levels deep`);
  }
  const color = input.color ?? DEFAULT_FOLDER_COLOR;
  if (!isHexColor(color)) throw new TreeError('invalid-color', `Invalid color ${color}`);
  const folder: Folder = {
    id: input.id ?? newFolderId(),
    name: cleanName(input.name),
    color,
    ...(input.icon ? { icon: input.icon } : {}),
    parentId,
    childFolderIds: [],
    playlistIds: [],
    videos: [],
    createdAt: now,
    updatedAt: now,
  };
  tree.folders[folder.id] = folder;
  const siblings = childIdsOf(tree, parentId);
  siblings.splice(clampIndex(input.index, siblings.length), 0, folder.id);
  if (parentId) getFolder(tree, parentId).updatedAt = now;
  return folder;
}

export interface FolderPatch {
  name?: string;
  color?: string;
  /** Empty string or null removes the icon. */
  icon?: string | null;
}

export function updateFolder(tree: FolderTree, id: FolderId, patch: FolderPatch, now = Date.now()) {
  const f = getFolder(tree, id);
  const name = patch.name !== undefined ? cleanName(patch.name) : undefined;
  if (patch.color !== undefined && !isHexColor(patch.color)) {
    throw new TreeError('invalid-color', `Invalid color ${patch.color}`);
  }
  if (name !== undefined) f.name = name;
  if (patch.color !== undefined) f.color = patch.color;
  if (patch.icon !== undefined) {
    if (patch.icon) f.icon = patch.icon;
    else delete f.icon;
  }
  f.updatedAt = now;
}

/**
 * Move a folder under a new parent (or to the top level with `null`) at `index`
 * (default: end). Also used to reorder a folder among its siblings.
 */
export function moveFolder(
  tree: FolderTree,
  id: FolderId,
  newParentId: FolderId | null,
  index?: number,
  now = Date.now(),
) {
  const f = getFolder(tree, id);
  if (newParentId !== null) getFolder(tree, newParentId);
  if (newParentId !== null && isSelfOrDescendant(tree, id, newParentId)) {
    throw new TreeError('cycle', 'A folder cannot be moved into itself or one of its subfolders');
  }
  if (!canMoveFolder(tree, id, newParentId)) {
    throw new TreeError('too-deep', `Folders can only be nested ${MAX_DEPTH} levels deep`);
  }
  const oldSiblings = childIdsOf(tree, f.parentId);
  if (f.parentId === newParentId) {
    moveWithin(oldSiblings, oldSiblings.indexOf(id), clampIndex(index, oldSiblings.length - 1));
  } else {
    removeFromList(oldSiblings, id);
    if (f.parentId) getFolder(tree, f.parentId).updatedAt = now;
    const newSiblings = childIdsOf(tree, newParentId);
    newSiblings.splice(clampIndex(index, newSiblings.length), 0, id);
    f.parentId = newParentId;
    if (newParentId) getFolder(tree, newParentId).updatedAt = now;
  }
  f.updatedAt = now;
}

export type DeleteMode = 'moveContentsUp' | 'recursive';

export interface DeleteResult {
  /** Folders removed (including the target). */
  removedFolderIds: FolderId[];
  /** Playlists that are now in no folder ("Unsorted"). */
  unsortedPlaylistIds: PlaylistId[];
  /** Videos that were removed from at least one folder (candidates for metadata GC). */
  touchedVideoIds: VideoId[];
}

/**
 * Delete a folder.
 * - `moveContentsUp`: subfolders, playlists and videos move to the parent folder, in the
 *   deleted folder's position. For a top-level folder, subfolders become top-level and
 *   playlists become unsorted; its *videos are removed*, because the top level holds no
 *   videos (the UI warns about this).
 * - `recursive`: the folder and all its subfolders are removed. Their playlists become
 *   unsorted and their videos are removed from them. Nothing on YouTube is touched.
 */
export function deleteFolder(tree: FolderTree, id: FolderId, mode: DeleteMode, now = Date.now()): DeleteResult {
  const f = getFolder(tree, id);
  const siblings = childIdsOf(tree, f.parentId);
  const pos = siblings.indexOf(id);
  const result: DeleteResult = { removedFolderIds: [], unsortedPlaylistIds: [], touchedVideoIds: [] };

  if (mode === 'moveContentsUp') {
    siblings.splice(pos, 1, ...f.childFolderIds);
    for (const c of f.childFolderIds) getFolder(tree, c).parentId = f.parentId;
    if (f.parentId) {
      const parent = getFolder(tree, f.parentId);
      for (const p of f.playlistIds) if (!parent.playlistIds.includes(p)) parent.playlistIds.push(p);
      for (const v of f.videos) {
        if (!parent.videos.some((pv) => pv.videoId === v.videoId)) parent.videos.push(v);
        else result.touchedVideoIds.push(v.videoId);
      }
      parent.updatedAt = now;
    } else {
      result.unsortedPlaylistIds.push(...f.playlistIds);
      result.touchedVideoIds.push(...f.videos.map((v) => v.videoId));
    }
    delete tree.folders[id];
    result.removedFolderIds.push(id);
  } else {
    siblings.splice(pos, 1);
    for (const fid of [id, ...descendantIds(tree, id)]) {
      const d = tree.folders[fid];
      if (!d) continue;
      result.unsortedPlaylistIds.push(...d.playlistIds);
      result.touchedVideoIds.push(...d.videos.map((v) => v.videoId));
      delete tree.folders[fid];
      result.removedFolderIds.push(fid);
    }
    if (f.parentId) getFolder(tree, f.parentId).updatedAt = now;
  }
  return result;
}

// ───────────────────────────── playlists ─────────────────────────────

/** Put a playlist in a folder (removing it from any other), or make it unsorted with `null`. */
export function assignPlaylist(
  tree: FolderTree,
  playlistId: PlaylistId,
  folderId: FolderId | null,
  index?: number,
  now = Date.now(),
) {
  const target = folderId ? getFolder(tree, folderId) : null;
  for (const f of Object.values(tree.folders)) {
    if (f === target) continue;
    if (removeFromList(f.playlistIds, playlistId) >= 0) f.updatedAt = now;
  }
  if (!target) return;
  const i = target.playlistIds.indexOf(playlistId);
  if (i >= 0) moveWithin(target.playlistIds, i, clampIndex(index, target.playlistIds.length - 1));
  else target.playlistIds.splice(clampIndex(index, target.playlistIds.length), 0, playlistId);
  target.updatedAt = now;
}

// ───────────────────────────── videos ─────────────────────────────

/** Returns false if the video was already in the folder. */
export function addVideo(tree: FolderTree, folderId: FolderId, videoId: VideoId, index?: number, now = Date.now()) {
  const f = getFolder(tree, folderId);
  if (f.videos.some((v) => v.videoId === videoId)) return false;
  f.videos.splice(clampIndex(index, f.videos.length), 0, { videoId, addedAt: now });
  f.updatedAt = now;
  return true;
}

/** Returns false if the video was not in the folder. */
export function removeVideo(tree: FolderTree, folderId: FolderId, videoId: VideoId, now = Date.now()) {
  const f = getFolder(tree, folderId);
  const i = f.videos.findIndex((v) => v.videoId === videoId);
  if (i < 0) return false;
  f.videos.splice(i, 1);
  f.updatedAt = now;
  return true;
}

export function moveVideo(tree: FolderTree, fromId: FolderId, toId: FolderId, videoId: VideoId, now = Date.now()) {
  const from = getFolder(tree, fromId);
  getFolder(tree, toId);
  if (fromId === toId) return;
  const entry = from.videos.find((v) => v.videoId === videoId);
  if (!entry) throw new TreeError('not-found', `Video ${videoId} not in folder ${fromId}`);
  removeVideo(tree, fromId, videoId, now);
  addVideo(tree, toId, videoId, undefined, now);
}

/** Reorder an item within one of a folder's lists. `toIndex` is the final position. */
export function reorderInFolder(
  tree: FolderTree,
  folderId: FolderId,
  list: 'playlists' | 'videos' | 'folders',
  fromIndex: number,
  toIndex: number,
  now = Date.now(),
) {
  const f = getFolder(tree, folderId);
  const arr: unknown[] =
    list === 'playlists' ? f.playlistIds : list === 'videos' ? f.videos : f.childFolderIds;
  if (fromIndex < 0 || fromIndex >= arr.length) return;
  moveWithin(arr, fromIndex, Math.min(Math.max(toIndex, 0), arr.length - 1));
  f.updatedAt = now;
}

/** Reorder top-level folders. */
export function reorderRoot(tree: FolderTree, fromIndex: number, toIndex: number) {
  const arr = tree.rootFolderIds;
  if (fromIndex < 0 || fromIndex >= arr.length) return;
  moveWithin(arr, fromIndex, Math.min(Math.max(toIndex, 0), arr.length - 1));
}
