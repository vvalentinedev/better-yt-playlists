/**
 * "Add to folder" / "Move to folder" inside YouTube's own ⋮ menu of playlist tiles on the
 * Playlists page, where people look first (the hover chip on the thumbnail stays too).
 *
 * YouTube builds that menu lazily in <ytd-popup-container> and reuses it for every ⋮ menu, so:
 * - a capture-phase click on a button inside a recognized playlist tile records the target;
 * - when a menu list shows up within a moment, one row is inserted right AFTER YouTube's list
 *   (a sibling, never inside it, so YouTube's own rendering of the list is untouched);
 * - the row is removed on the next click anywhere, on Escape, when the menu hides, and when
 *   leaving the page, so it can never leak into another menu.
 */
import { h } from 'preact';
import { log } from '../../lib/log';
import { PlaylistMenuItem } from '../../ui/components/TileButton';
import { movePlaylistDialog } from '../../ui/components/FolderDialogs';
import { createShadowHost, type Mounted } from '../../ui/mount';
import pageCss from '../../ui/styles/page.css?inline';
import type { Route } from '../navigation';
import * as S from '../selectors';
import { scanTiles } from './playlists-page';
import type { Adapter } from './types';

/** How long after the ⋮ click a menu may still appear and get our row. */
const OPEN_WINDOW_MS = 2500;

interface Target {
  playlistId: string;
  title: string;
  at: number;
}

export class PlaylistMenuAdapter implements Adapter {
  name = 'playlist-menu';
  private active = false;
  private started = false;
  private target: Target | null = null;
  private item: Mounted | null = null;
  private list: HTMLElement | null = null;
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  update(route: Route) {
    this.active = route.kind === 'playlists' && !route.folderId;
    if (!this.active) this.reset();
    if (this.started) return;
    this.started = true;
    document.addEventListener('click', (e) => this.safe(() => this.onClick(e)), true);
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.reset(), true);
  }

  stop() {
    this.active = false;
    this.reset();
  }

  private safe(fn: () => void) {
    try {
      fn();
    } catch (e) {
      log.error('playlist menu failed', e);
    }
  }

  private onClick(e: MouseEvent) {
    const el = e.target as Element | null;
    if (el?.closest?.('btyp-host')) return; // our own UI (including our menu row)
    this.reset();
    if (!this.active || !el?.closest) return;
    const tile = el.closest<HTMLElement>('[data-btyp-tile]');
    const button = el.closest('button, [role="button"]');
    // The ⋮ button: any button in the tile that isn't part of a link (thumbnail, title).
    if (!tile || !button || !tile.contains(button) || button.closest('a')) return;
    const t = scanTiles(tile)[0];
    if (!t) return;
    this.target = { playlistId: t.playlistId, title: t.meta.title || t.playlistId, at: Date.now() };
    this.watch();
  }

  /** Watch the popup container for the menu while a target is pending or our row is shown. */
  private watch() {
    const root = document.querySelector('ytd-popup-container') ?? document.body;
    this.observer?.disconnect();
    this.observer = new MutationObserver(() => this.safe(() => this.sync()));
    this.observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'aria-hidden'] });
    // Stop waiting if no menu opened in time.
    this.timer = setTimeout(() => !this.item && this.reset(), OPEN_WINDOW_MS);
    this.sync();
  }

  private sync() {
    const target = this.target;
    if (!target) return;
    const list = visibleMenuList();
    if (!list) {
      if (this.item) this.reset(); // the menu closed
      return;
    }
    if (this.item && this.list === list && this.item.host.previousElementSibling === list) return;
    if (!this.item && Date.now() - target.at > OPEN_WINDOW_MS) return this.reset();
    this.removeItem();
    const m = createShadowHost('playlist-menu-item', pageCss);
    for (const type of ['click', 'mousedown', 'pointerdown', 'keydown', 'tap']) m.host.addEventListener(type, (ev) => ev.stopPropagation());
    list.after(m.host);
    m.render(h(PlaylistMenuItem, { playlistId: target.playlistId, onPick: () => this.pick(target) }));
    this.item = m;
    this.list = list;
  }

  private pick(target: Target) {
    closeYouTubeMenu();
    this.reset();
    movePlaylistDialog(target.playlistId, target.title);
  }

  private removeItem() {
    this.item?.destroy();
    this.item = null;
    this.list = null;
  }

  private reset() {
    this.removeItem();
    this.target = null;
    this.observer?.disconnect();
    this.observer = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

function visibleMenuList(): HTMLElement | null {
  for (const sel of S.POPUP_MENU_LIST) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) if (S.isVisible(el)) return el;
  }
  return null;
}

/**
 * YouTube's popups close on Escape (handled on the document, so a synthetic key works). Sent
 * from <body>, not the focused element: focus is on our row, whose host stops key events.
 */
function closeYouTubeMenu() {
  const init: KeyboardEventInit = { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, composed: true, cancelable: true };
  (document.activeElement as HTMLElement | null)?.blur?.();
  document.body.dispatchEvent(new KeyboardEvent('keydown', init));
  document.body.dispatchEvent(new KeyboardEvent('keyup', init));
}
