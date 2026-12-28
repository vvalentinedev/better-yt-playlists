/**
 * ALL knowledge about YouTube's markup lives here (PLAN.md §3.2). Each entry lists several
 * variants (newest first). Adapters must cope with none of them matching.
 */

/** Containers YouTube renders popups/dialogs into. */
export const POPUP_ROOTS = ['ytd-popup-container', 'tp-yt-iron-dropdown', 'tp-yt-paper-dialog', 'yt-sheet-view-model', '[role="dialog"]'];

/** A playlist row in the "Save video to…" dialog. */
export const SAVE_DIALOG_ROWS = [
  'toggleable-list-item-view-model',
  'yt-list-item-view-model',
  'ytd-playlist-add-to-option-renderer',
];

/** Inside a row: whether the video is saved in that playlist. */
export const ROW_SAVED_STATE = ['[aria-pressed]', '[aria-checked]', 'tp-yt-paper-checkbox[checked]', '[aria-selected]'];

/** Native "New playlist" button in the save dialog. */
export const SAVE_DIALOG_NEW_PLAYLIST = [
  'ytd-add-to-playlist-create-renderer #button',
  'ytd-add-to-playlist-create-renderer',
  'yt-panel-footer-view-model button',
  '.yt-panel-footer-view-model button',
];

/** Video tiles across the site (home, search, subscriptions, sidebar, playlist pages, Shorts shelves). */
export const VIDEO_TILES = [
  'yt-lockup-view-model',
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-playlist-video-renderer',
  'ytd-playlist-panel-video-renderer',
  'ytd-reel-item-renderer',
  'ytm-shorts-lockup-view-model',
  'ytm-shorts-lockup-view-model-v2',
  'ytd-reel-video-renderer',
].join(',');

export const TILE_TITLE = [
  '#video-title',
  '.yt-lockup-metadata-view-model__title',
  '.yt-lockup-metadata-view-model-wiz__title',
  'h3',
  '.shortsLockupViewModelHostMetadataTitle',
];

export const TILE_CHANNEL = ['ytd-channel-name a', 'ytd-channel-name #text', 'a[href^="/@"]', '.yt-content-metadata-view-model__metadata-text'];

export const TILE_DURATION = [
  'ytd-thumbnail-overlay-time-status-renderer #text',
  'badge-shape .yt-badge-shape__text',
  '.badge-shape-wiz__text',
  '.yt-badge-shape__text',
];

export const WATCH_TITLE = ['ytd-watch-metadata h1 yt-formatted-string', 'ytd-watch-metadata h1', 'h1.ytd-watch-metadata', '#title h1'];
export const WATCH_CHANNEL = ['ytd-watch-metadata ytd-channel-name a', '#owner ytd-channel-name a', 'ytd-video-owner-renderer ytd-channel-name a'];
export const WATCH_DURATION = ['.ytp-time-duration'];
export const WATCH_UNAVAILABLE = ['ytd-player-error-message-renderer', '.ytp-error', 'yt-playability-error-supported-renderers'];

/** The visible browse page (YouTube keeps hidden ones around). */
export const ACTIVE_BROWSE = 'ytd-browse:not([hidden])';

/** Playlists page grid and its tiles. */
export const PLAYLISTS_GRID = ['ytd-rich-grid-renderer', 'ytd-grid-renderer', 'ytd-section-list-renderer'];
export const PLAYLISTS_GRID_CONTENTS = ['#contents'];
export const PLAYLIST_TILES = [
  'ytd-rich-item-renderer',
  'ytd-grid-playlist-renderer',
  'ytd-playlist-renderer',
  'yt-lockup-view-model',
].join(',');
export const PLAYLIST_TILE_TITLE = [
  '.yt-lockup-metadata-view-model__title',
  '.yt-lockup-metadata-view-model-wiz__title',
  '#video-title',
  'h3',
];
export const PLAYLIST_TILE_COUNT = ['.yt-badge-shape__text', '.badge-shape-wiz__text', 'ytd-thumbnail-overlay-side-panel-renderer', '#video-count-text'];

/** The list inside YouTube's ⋮ (three-dot) menu popup: new sheet menus, then the legacy one. */
export const POPUP_MENU_LIST = [
  'ytd-popup-container yt-sheet-view-model yt-list-view-model[role="menu"]',
  'ytd-popup-container yt-list-view-model[role="menu"]',
  'ytd-popup-container ytd-menu-popup-renderer tp-yt-paper-listbox',
];

/** First element matching any selector in `list`. */
export function q<E extends Element = HTMLElement>(root: ParentNode, list: string | string[]): E | null {
  for (const sel of Array.isArray(list) ? list : [list]) {
    try {
      const el = root.querySelector<E>(sel as string);
      if (el) return el;
    } catch {
      /* invalid selector in this browser: skip */
    }
  }
  return null;
}

export function qText(root: ParentNode, list: string[]): string {
  const el = q(root, list);
  return (el?.getAttribute('title') || el?.textContent || '').replace(/\s+/g, ' ').trim();
}

export function isVisible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect?.();
  return !!r && r.width > 0 && r.height > 0;
}

/** Title text inside a save-dialog row. */
export const SAVE_DIALOG_ROW_TITLE = [
  '.yt-list-item-view-model__title',
  '.yt-list-item-view-model-wiz__title',
  '.ytListItemViewModelTitle',
  'yt-formatted-string#label',
  '#label',
];
