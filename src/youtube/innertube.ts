/**
 * Parsing of YouTube's internal API ("InnerTube", /youtubei/v1/...) payloads seen by the
 * MAIN-world bridge. Pure functions, unit-tested against both the legacy renderer format
 * and the newer view-model format.
 *
 * We only *read* these payloads; the extension never calls the API itself.
 */

export const ENDPOINTS = {
  getAddToPlaylist: '/youtubei/v1/playlist/get_add_to_playlist',
  createPlaylist: '/youtubei/v1/playlist/create',
  editPlaylist: '/youtubei/v1/browse/edit_playlist',
} as const;

export interface DialogPlaylist {
  playlistId: string;
  title: string;
  /** Whether the video is already in the playlist, when the payload says so. */
  saved?: boolean;
}

type Json = unknown;
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Text from the various InnerTube text shapes: "x", {simpleText}, {runs:[{text}]}, {content}. */
export function textOf(v: Json): string | undefined {
  if (typeof v === 'string') return v;
  if (!isObj(v)) return undefined;
  if (typeof v.simpleText === 'string') return v.simpleText;
  if (typeof v.content === 'string') return v.content;
  if (Array.isArray(v.runs)) {
    const t = v.runs.map((r) => (isObj(r) && typeof r.text === 'string' ? r.text : '')).join('');
    return t || undefined;
  }
  return undefined;
}

const PLAYLIST_ID_RE = /^[\w-]{2,64}$/;

/** All distinct playlist IDs found anywhere below `node` (stops after `limit`). */
function playlistIdsIn(node: Json, out = new Set<string>(), limit = 2): Set<string> {
  if (out.size >= limit) return out;
  if (Array.isArray(node)) {
    for (const x of node) playlistIdsIn(x, out, limit);
  } else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'playlistId' && typeof v === 'string' && PLAYLIST_ID_RE.test(v)) out.add(v);
      else playlistIdsIn(v, out, limit);
      if (out.size >= limit) break;
    }
  }
  return out;
}

const SAVED_KEYS = new Set(['isToggled', 'toggled', 'isSelected', 'selected', 'isChecked', 'checked']);

function savedFlagIn(node: Json, depth = 0): boolean | undefined {
  if (depth > 12) return undefined;
  if (Array.isArray(node)) {
    for (const x of node) {
      const r = savedFlagIn(x, depth + 1);
      if (r !== undefined) return r;
    }
  } else if (isObj(node)) {
    if (typeof node.containsSelectedVideos === 'string') return node.containsSelectedVideos === 'ALL';
    for (const [k, v] of Object.entries(node)) {
      if (SAVED_KEYS.has(k) && typeof v === 'boolean') return v;
    }
    for (const v of Object.values(node)) {
      const r = savedFlagIn(v, depth + 1);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

/**
 * Ordered playlists of a "Save video to…" response. Handles:
 * - legacy `playlistAddToOptionRenderer { playlistId, title, containsSelectedVideos }`
 * - view-model items: any object with a `title` whose subtree references exactly one
 *   playlist ID (e.g. `listItemViewModel` with a `playlistEditEndpoint` command).
 */
export function parseAddToPlaylistResponse(json: Json): DialogPlaylist[] {
  const out: DialogPlaylist[] = [];
  const seen = new Set<string>();
  const walk = (node: Json, depth: number) => {
    if (depth > 40) return;
    if (Array.isArray(node)) {
      for (const x of node) walk(x, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    const legacy = node.playlistAddToOptionRenderer;
    if (isObj(legacy) && typeof legacy.playlistId === 'string') {
      if (!seen.has(legacy.playlistId)) {
        seen.add(legacy.playlistId);
        out.push({
          playlistId: legacy.playlistId,
          title: textOf(legacy.title) ?? legacy.playlistId,
          ...(typeof legacy.containsSelectedVideos === 'string'
            ? { saved: legacy.containsSelectedVideos === 'ALL' }
            : {}),
        });
      }
      return;
    }
    const title = textOf(node.title);
    if (title) {
      const ids = playlistIdsIn(node);
      if (ids.size === 1) {
        const [playlistId] = ids as unknown as [string];
        if (!seen.has(playlistId)) {
          seen.add(playlistId);
          const saved = savedFlagIn(node);
          out.push({ playlistId, title, ...(saved !== undefined ? { saved } : {}) });
        }
        return;
      }
    }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };
  walk(json, 0);
  return out;
}

/** Video IDs in a get_add_to_playlist / create request body. */
export function videoIdsFromRequest(body: Json): string[] {
  if (!isObj(body)) return [];
  const ids = Array.isArray(body.videoIds) ? body.videoIds : typeof body.videoId === 'string' ? [body.videoId] : [];
  return ids.filter((x): x is string => typeof x === 'string' && /^[\w-]{11}$/.test(x));
}

export interface CreatedPlaylist {
  playlistId: string;
  title: string;
  videoIds: string[];
}

export function parseCreatePlaylist(reqBody: Json, res: Json): CreatedPlaylist | undefined {
  const playlistId = isObj(res) && typeof res.playlistId === 'string' ? res.playlistId : [...playlistIdsIn(res, new Set(), 1)][0];
  if (!playlistId) return undefined;
  const title = isObj(reqBody) && typeof reqBody.title === 'string' ? reqBody.title : '';
  return { playlistId, title, videoIds: videoIdsFromRequest(reqBody) };
}

export interface PlaylistEdit {
  playlistId: string;
  added: string[];
  removed: string[];
}

export function parseEditPlaylist(reqBody: Json): PlaylistEdit | undefined {
  if (!isObj(reqBody) || typeof reqBody.playlistId !== 'string') return undefined;
  const added: string[] = [];
  const removed: string[] = [];
  for (const a of Array.isArray(reqBody.actions) ? reqBody.actions : []) {
    if (!isObj(a)) continue;
    if (typeof a.addedVideoId === 'string') added.push(a.addedVideoId);
    if (typeof a.removedVideoId === 'string') removed.push(a.removedVideoId);
  }
  return { playlistId: reqBody.playlistId, added, removed };
}

// ───────────────────────────── bridge protocol ─────────────────────────────

export const BRIDGE_EVENT = 'btyp:bridge';

export type BridgeMessage =
  | { type: 'add-to-playlist'; videoIds: string[]; playlists: DialogPlaylist[] }
  | { type: 'playlist-created'; playlist: CreatedPlaylist }
  | { type: 'playlist-edited'; edit: PlaylistEdit };
