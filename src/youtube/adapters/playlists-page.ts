/**
 * /feed/playlists (PLAN.md §4.2, §4.3):
 * - records the playlists YouTube shows (ID, title, thumbnail, count) into the store
 * - shows the Folders shelf above the native grid, or a folder view (#btyp-folder=<id>)
 * - hides playlists that are in a folder (setting) and adds a folder chip to each tile
 */
import { h } from 'preact';
import type { PlaylistMeta } from '../../core/model';
import * as T from '../../core/tree';
import { log } from '../../lib/log';
import { debounce, norm, playlistIdFromUrl } from '../../lib/util';
import { getStore } from '../../ui/app-state';
import { TileButton } from '../../ui/components/TileButton';
import { createShadowHost, removeHosts, type Mounted } from '../../ui/mount';
import { FolderShelf } from '../../ui/pages/FolderShelf';
import { FolderView } from '../../ui/pages/FolderView';
import pageCss from '../../ui/styles/page.css?inline';
import type { Route } from '../navigation';
import * as S from '../selectors';
import type { Adapter } from './types';

const HIDDEN = 'data-btyp-hidden';
const TILE = 'data-btyp-tile';

interface Tile {
  item: HTMLElement;
  playlistId: string;
  meta: Omit<PlaylistMeta, 'lastSeenAt'>;
}

function activeBrowse(): HTMLElement | null {
  return document.querySelector<HTMLElement>(S.ACTIVE_BROWSE);
}

function findGrid(browse: HTMLElement): HTMLElement | null {
  return S.q(browse, S.PLAYLISTS_GRID);
}

/** Playlist tiles in the grid. Language-agnostic: relies on `list=` links only. */
export function scanTiles(grid: ParentNode): Tile[] {
  const byItem = new Map<HTMLElement, Tile>();
  for (const a of grid.querySelectorAll<HTMLAnchorElement>('a[href*="list="]')) {
    const playlistId = playlistIdFromUrl(a.getAttribute('href'));
    if (!playlistId) continue;
    const item = (a.closest('ytd-rich-item-renderer') ?? a.closest(S.PLAYLIST_TILES)) as HTMLElement | null;
    if (!item || byItem.has(item) || item.closest('btyp-host')) continue;
    const title = S.qText(item, S.PLAYLIST_TILE_TITLE) || norm(a.getAttribute('title')) || norm(a.getAttribute('aria-label'));
    const img = item.querySelector<HTMLImageElement>('img');
    const src = img?.currentSrc || img?.src || '';
    const countText = norm(S.q(item, S.PLAYLIST_TILE_COUNT)?.textContent);
    const countMatch = countText.match(/\d[\d.,\s]*/);
    const videoCount = countMatch ? Number(countMatch[0].replace(/[^\d]/g, '')) : undefined;
    byItem.set(item, {
      item,
      playlistId,
      meta: {
        title,
        ...(src.startsWith('http') ? { thumbnailUrl: src } : {}),
        ...(videoCount !== undefined && Number.isFinite(videoCount) ? { videoCount } : {}),
      },
    });
  }
  return [...byItem.values()];
}

export class PlaylistsPageAdapter implements Adapter {
  name = 'playlists-page';
  private active = false;
  private folderId: string | null = null;
  private page: Mounted | null = null;
  private renderedFor: string | null | undefined = undefined;
  private observer: MutationObserver | null = null;
  private observed: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private tileButtons = new Map<HTMLElement, { m: Mounted; playlistId: string }>();
  private startedAt = 0;
  private scan = debounce(() => this.safeSync(), 120);

  update(route: Route) {
    if (route.kind !== 'playlists') return this.stop();
    this.folderId = route.folderId;
    if (!this.active) {
      this.active = true;
      this.startedAt = Date.now();
      this.unsubscribe = getStore().subscribe((s, prev) => {
        if (s.tree !== prev.tree || s.settings !== prev.settings) this.scan();
      });
    }
    this.safeSync();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.scan.cancel();
    this.observer?.disconnect();
    this.observer = null;
    this.observed = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.page?.destroy();
    this.page = null;
    this.renderedFor = undefined;
    for (const { m } of this.tileButtons.values()) m.destroy();
    this.tileButtons.clear();
    removeHosts('playlists-page');
    removeHosts('tile-btn');
    document.querySelectorAll(`[${HIDDEN}="playlists"]`).forEach((el) => el.removeAttribute(HIDDEN));
    document.querySelectorAll(`[${TILE}]`).forEach((el) => el.removeAttribute(TILE));
  }

  private safeSync() {
    try {
      this.sync();
    } catch (e) {
      log.error('playlists page sync failed', e);
    }
  }

  private observe(browse: HTMLElement) {
    if (this.observed === browse) return;
    this.observer?.disconnect();
    this.observer = new MutationObserver(() => this.scan());
    this.observer.observe(browse, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'hidden', 'src'] });
    this.observed = browse;
  }

  private sync() {
    if (!this.active) return;
    const browse = activeBrowse();
    if (!browse) {
      setTimeout(() => this.scan(), 300);
      return;
    }
    this.observe(browse);
    const grid = findGrid(browse);
    const store = getStore();

    // 1. Mount point: right before the native grid (fallback: top of the primary column).
    const anchor = grid ?? (Date.now() - this.startedAt > 3000 ? S.q(browse, ['#primary', '#contents']) : null);
    if (!anchor) return;
    if (!this.page) this.page = createShadowHost('playlists-page', pageCss);
    const host = this.page.host;
    if (grid) {
      if (host.nextElementSibling !== grid) grid.before(host);
    } else if (host.parentElement !== anchor) {
      anchor.prepend(host);
    }
    if (this.renderedFor !== this.folderId) {
      this.renderedFor = this.folderId;
      this.page.render(this.renderPage(this.folderId));
    }

    // 2. Folder view hides the native grid entirely.
    if (grid) setAttr(grid, HIDDEN, this.folderId ? 'playlists' : null);
    if (!grid) return;

    // 3. Tiles: record playlists, hide foldered ones, add folder chips.
    const tiles = scanTiles(grid);
    if (tiles.length) store.recordPlaylists(Object.fromEntries(tiles.map((t) => [t.playlistId, t.meta])));
    const state = store.get();
    const index = T.playlistFolderIndex(state.tree);
    const hide = state.settings.hideFolderedPlaylistsInGrid;
    const seen = new Set<HTMLElement>();
    for (const t of tiles) {
      seen.add(t.item);
      setAttr(t.item, HIDDEN, hide && index.has(t.playlistId) ? 'playlists' : null);
      setAttr(t.item, TILE, '');
      this.ensureTileButton(t);
    }
    for (const [item, { m }] of this.tileButtons) {
      if (!seen.has(item) || !item.isConnected) {
        m.destroy();
        this.tileButtons.delete(item);
      }
    }
  }

  protected renderPage(folderId: string | null) {
    return folderId ? h(FolderView, { folderId, key: folderId }) : h(FolderShelf, {});
  }

  private ensureTileButton(t: Tile) {
    const cur = this.tileButtons.get(t.item);
    if (cur && cur.playlistId === t.playlistId && cur.m.host.parentElement === t.item) return;
    cur?.m.destroy();
    const m = createShadowHost('tile-btn', pageCss);
    t.item.appendChild(m.host);
    m.render(h(TileButton, { playlistId: t.playlistId, title: t.meta.title || t.playlistId }));
    this.tileButtons.set(t.item, { m, playlistId: t.playlistId });
  }
}

function setAttr(el: Element, name: string, value: string | null) {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
}
