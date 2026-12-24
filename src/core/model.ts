/** Data model. See PLAN.md §5.2. */

export type FolderId = string;
/** YouTube list ID: "PL…", plus specials such as "WL" (Watch later) and "LL" (Liked videos). */
export type PlaylistId = string;
/** 11-character YouTube video ID. */
export type VideoId = string;

/** Deepest allowed nesting. A top-level folder has depth 1. */
export const MAX_DEPTH = 8;

export const SCHEMA_VERSION = 1;

export interface Folder {
  id: FolderId;
  name: string;
  /** Hex color, e.g. "#3ea6ff". */
  color: string;
  /** Optional emoji. */
  icon?: string;
  parentId: FolderId | null;
  /** Ordered subfolders. */
  childFolderIds: FolderId[];
  /** Ordered. A playlist is in at most one folder. */
  playlistIds: PlaylistId[];
  /** Ordered. A video appears at most once per folder, but may be in many folders. */
  videos: FolderVideo[];
  createdAt: number;
  updatedAt: number;
}

export interface FolderVideo {
  videoId: VideoId;
  addedAt: number;
}

export interface FolderTree {
  folders: Record<FolderId, Folder>;
  /** Ordered top-level folders. */
  rootFolderIds: FolderId[];
}

export interface VideoMeta {
  title: string;
  channelName: string;
  channelId?: string;
  durationSeconds?: number;
  /** When the metadata was captured or last refreshed. */
  capturedAt: number;
  unavailable?: boolean;
}

export interface PlaylistMeta {
  title: string;
  thumbnailUrl?: string;
  videoCount?: number;
  lastSeenAt: number;
}

export interface UiState {
  /** Folders collapsed in the save dialog tree. Absent = default (collapsed unless relevant). */
  collapsed: Record<FolderId, boolean>;
  /** Default parent for "New folder" in the save dialog. */
  lastParentId: FolderId | null;
  /** The whole "Folders" section of the save dialog is folded into one row. */
  foldersSectionCollapsed: boolean;
}

export interface Settings {
  hideFolderedPlaylistsInGrid: boolean;
  unsortedPosition: 'top' | 'bottom';
  debug: boolean;
}

/** Everything the extension stores. Each top-level property lives under its own storage key. */
export interface State {
  tree: FolderTree;
  videos: Record<VideoId, VideoMeta>;
  playlists: Record<PlaylistId, PlaylistMeta>;
  ui: UiState;
  settings: Settings;
}

export type StateKey = keyof State;

export const STORAGE_KEYS: Record<StateKey, string> = {
  tree: 'btyp:folders',
  videos: 'btyp:videos',
  playlists: 'btyp:playlists',
  ui: 'btyp:ui',
  settings: 'btyp:settings',
};
export const META_KEY = 'btyp:meta';

export const DEFAULT_SETTINGS: Settings = {
  hideFolderedPlaylistsInGrid: true,
  unsortedPosition: 'bottom',
  debug: false,
};

export function emptyState(): State {
  return {
    tree: { folders: {}, rootFolderIds: [] },
    videos: {},
    playlists: {},
    ui: { collapsed: {}, lastParentId: null, foldersSectionCollapsed: false },
    settings: { ...DEFAULT_SETTINGS },
  };
}

export const isVideoId = (s: unknown): s is VideoId => typeof s === 'string' && /^[\w-]{11}$/.test(s);
export const isPlaylistId = (s: unknown): s is PlaylistId => typeof s === 'string' && /^[\w-]{2,64}$/.test(s);

export const thumbnailUrl = (videoId: VideoId) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
