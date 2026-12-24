/**
 * Validation + repair for data coming from storage or from an imported backup.
 * Never throws: malformed entries are dropped or fixed, and each fix is reported, so a
 * corrupted store can never crash the UI. See PLAN.md §5.2 ("Tree invariants").
 */
import { DEFAULT_FOLDER_COLOR, isHexColor } from './colors';
import {
  DEFAULT_SETTINGS,
  MAX_DEPTH,
  isPlaylistId,
  isVideoId,
  type Folder,
  type FolderId,
  type FolderTree,
  type FolderVideo,
  type PlaylistMeta,
  type Settings,
  type UiState,
  type VideoMeta,
} from './model';
import { MAX_NAME_LENGTH, allVideoIds } from './tree';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function repairTree(input: unknown, problems: string[] = []): FolderTree {
  const tree: FolderTree = { folders: {}, rootFolderIds: [] };
  const rawFolders = isObj(input) && isObj(input.folders) ? input.folders : {};
  const now = Date.now();

  // 1. Sanitize every folder on its own.
  for (const [key, raw] of Object.entries(rawFolders)) {
    if (!isObj(raw)) {
      problems.push(`dropped malformed folder ${key}`);
      continue;
    }
    const id = typeof raw.id === 'string' && raw.id ? raw.id : key;
    const name = (str(raw.name) ?? '').trim().slice(0, MAX_NAME_LENGTH) || 'Untitled folder';
    const seenVideos = new Set<string>();
    const videos: FolderVideo[] = [];
    for (const v of Array.isArray(raw.videos) ? raw.videos : []) {
      if (isObj(v) && isVideoId(v.videoId) && !seenVideos.has(v.videoId)) {
        seenVideos.add(v.videoId);
        videos.push({ videoId: v.videoId, addedAt: num(v.addedAt, now) });
      }
    }
    const folder: Folder = {
      id,
      name,
      color: isHexColor(raw.color) ? raw.color : DEFAULT_FOLDER_COLOR,
      ...(str(raw.icon) ? { icon: str(raw.icon)!.slice(0, 16) } : {}),
      parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
      childFolderIds: Array.isArray(raw.childFolderIds)
        ? [...new Set(raw.childFolderIds.filter((c): c is string => typeof c === 'string'))]
        : [],
      playlistIds: Array.isArray(raw.playlistIds) ? [...new Set(raw.playlistIds.filter(isPlaylistId))] : [],
      videos,
      createdAt: num(raw.createdAt, now),
      updatedAt: num(raw.updatedAt, now),
    };
    tree.folders[id] = folder;
  }

  // 2. Rebuild parent/child links from a single walk starting at the root list, so every
  //    folder is reachable exactly once and there can be no cycles.
  const rawRoot =
    isObj(input) && Array.isArray(input.rootFolderIds)
      ? input.rootFolderIds.filter((x): x is string => typeof x === 'string')
      : [];
  const placed = new Set<FolderId>();
  const declaredChildren = new Map<FolderId, FolderId[]>();
  for (const f of Object.values(tree.folders)) {
    declaredChildren.set(f.id, f.childFolderIds);
    f.childFolderIds = [];
  }
  const place = (id: FolderId, parentId: FolderId | null, depth: number) => {
    const f = tree.folders[id];
    if (!f || placed.has(id)) return false;
    if (depth > MAX_DEPTH) {
      problems.push(`folder ${id} exceeded max depth; moved to top level`);
      return false;
    }
    placed.add(id);
    if (f.parentId !== parentId) problems.push(`fixed parent of folder ${id}`);
    f.parentId = parentId;
    for (const c of declaredChildren.get(id) ?? []) {
      if (place(c, id, depth + 1)) f.childFolderIds.push(c);
    }
    return true;
  };
  for (const id of rawRoot) if (place(id, null, 1)) tree.rootFolderIds.push(id);

  // 3. Folders not reached: re-attach to their declared parent if that is valid, else top level.
  let progress = true;
  while (progress) {
    progress = false;
    for (const f of Object.values(tree.folders)) {
      if (placed.has(f.id)) continue;
      const parent = f.parentId ? tree.folders[f.parentId] : undefined;
      if (parent && placed.has(parent.id) && depthIn(tree, parent.id) < MAX_DEPTH) {
        if (place(f.id, parent.id, depthIn(tree, parent.id) + 1)) {
          parent.childFolderIds.push(f.id);
          problems.push(`re-attached orphan folder ${f.id}`);
          progress = true;
        }
      }
    }
  }
  for (const f of Object.values(tree.folders)) {
    if (placed.has(f.id)) continue;
    if (place(f.id, null, 1)) {
      tree.rootFolderIds.push(f.id);
      problems.push(`moved orphan folder ${f.id} to top level`);
    }
  }

  // 4. A playlist lives in at most one folder: first in display order wins.
  const owner = new Map<string, FolderId>();
  const visit = (ids: FolderId[]) => {
    for (const id of ids) {
      const f = tree.folders[id]!;
      f.playlistIds = f.playlistIds.filter((p) => {
        if (owner.has(p)) {
          problems.push(`playlist ${p} was in several folders; kept in ${owner.get(p)}`);
          return false;
        }
        owner.set(p, id);
        return true;
      });
      visit(f.childFolderIds);
    }
  };
  visit(tree.rootFolderIds);

  return tree;
}

function depthIn(tree: FolderTree, id: FolderId) {
  let d = 0;
  let cur: FolderId | null = id;
  while (cur && d <= MAX_DEPTH + 1) {
    d++;
    cur = tree.folders[cur]?.parentId ?? null;
  }
  return d;
}

export function repairVideos(input: unknown, tree: FolderTree, problems: string[] = []): Record<string, VideoMeta> {
  const out: Record<string, VideoMeta> = {};
  const used = allVideoIds(tree);
  const raw = isObj(input) ? input : {};
  for (const [id, v] of Object.entries(raw)) {
    if (!isVideoId(id) || !isObj(v)) continue;
    if (!used.has(id)) continue; // garbage-collect unreferenced metadata
    out[id] = {
      title: str(v.title) ?? '',
      channelName: str(v.channelName) ?? '',
      ...(str(v.channelId) ? { channelId: str(v.channelId)! } : {}),
      ...(typeof v.durationSeconds === 'number' ? { durationSeconds: v.durationSeconds } : {}),
      capturedAt: num(v.capturedAt, 0),
      ...(v.unavailable === true ? { unavailable: true } : {}),
    };
  }
  for (const id of used) {
    if (!out[id]) {
      out[id] = { title: '', channelName: '', capturedAt: 0 };
      problems.push(`added placeholder metadata for video ${id}`);
    }
  }
  return out;
}

export function repairPlaylists(input: unknown): Record<string, PlaylistMeta> {
  const out: Record<string, PlaylistMeta> = {};
  const raw = isObj(input) ? input : {};
  for (const [id, p] of Object.entries(raw)) {
    if (!isPlaylistId(id) || !isObj(p)) continue;
    out[id] = {
      title: str(p.title) ?? id,
      ...(str(p.thumbnailUrl) ? { thumbnailUrl: str(p.thumbnailUrl)! } : {}),
      ...(typeof p.videoCount === 'number' ? { videoCount: p.videoCount } : {}),
      lastSeenAt: num(p.lastSeenAt, 0),
    };
  }
  return out;
}

export function repairUi(input: unknown, tree: FolderTree): UiState {
  const raw = isObj(input) ? input : {};
  const collapsed: Record<string, boolean> = {};
  if (isObj(raw.collapsed)) {
    for (const [id, v] of Object.entries(raw.collapsed)) if (tree.folders[id] && typeof v === 'boolean') collapsed[id] = v;
  }
  const lp = raw.lastParentId;
  return {
    collapsed,
    lastParentId: typeof lp === 'string' && tree.folders[lp] ? lp : null,
    foldersSectionCollapsed: raw.foldersSectionCollapsed === true,
  };
}

export function repairSettings(input: unknown): Settings {
  const raw = isObj(input) ? input : {};
  return {
    hideFolderedPlaylistsInGrid:
      typeof raw.hideFolderedPlaylistsInGrid === 'boolean'
        ? raw.hideFolderedPlaylistsInGrid
        : DEFAULT_SETTINGS.hideFolderedPlaylistsInGrid,
    unsortedPosition: raw.unsortedPosition === 'top' ? 'top' : 'bottom',
    debug: raw.debug === true,
  };
}
