/**
 * Locating and laying out YouTube's "Save video to…" dialog (PLAN.md §4.1).
 *
 * Locating is markup-agnostic where it can be: rows are found through known selectors,
 * and otherwise through the playlist titles the bridge saw in the dialog's own API
 * response. The rows' container is their lowest common ancestor.
 */
import type { FolderId, FolderTree, PlaylistMeta } from '../core/model';
import * as T from '../core/tree';
import { norm } from '../lib/util';
import type { DialogPlaylist } from './innertube';
import * as S from './selectors';

export interface DialogRow {
  el: HTMLElement;
  title: string;
  playlistId?: string;
  saved?: boolean;
}

export interface LocatedDialog {
  container: HTMLElement;
  rows: DialogRow[];
}

type VisibleFn = (el: Element) => boolean;

export function rowTitle(el: Element): string {
  const t = S.qText(el, S.SAVE_DIALOG_ROW_TITLE);
  if (t) return t;
  const text = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return norm(text.split('\n').find((l) => l.trim()));
}

/** Whether the video is in this row's playlist, read from the row's accessibility state. */
export function rowSaved(el: Element): boolean | undefined {
  for (const attr of ['aria-pressed', 'aria-checked', 'aria-selected']) {
    const target = el.hasAttribute(attr) ? el : el.querySelector(`[${attr}]`);
    const v = target?.getAttribute(attr);
    if (v === 'true') return true;
    if (v === 'false') return false;
  }
  const cb = el.querySelector('tp-yt-paper-checkbox, [role="checkbox"]');
  if (cb) return cb.hasAttribute('checked') || cb.getAttribute('aria-checked') === 'true';
  return undefined;
}

function lowestCommonAncestor(els: Element[]): Element | null {
  if (!els.length) return null;
  let cand: Element | null = els[0]!.parentElement;
  while (cand && !els.every((e) => cand!.contains(e))) cand = cand.parentElement;
  return cand;
}

/** The child of `ancestor` that contains `el`. */
function childOf(ancestor: Element, el: Element): HTMLElement | null {
  let cur: Element | null = el;
  while (cur && cur.parentElement !== ancestor) cur = cur.parentElement;
  return cur as HTMLElement | null;
}

function popupRoots(doc: Document, visible: VisibleFn): Element[] {
  const roots = new Set<Element>();
  for (const sel of S.POPUP_ROOTS) doc.querySelectorAll(sel).forEach((el) => visible(el) && roots.add(el));
  // Keep outermost roots only.
  return [...roots].filter((r) => ![...roots].some((o) => o !== r && o.contains(r)));
}

function rowsBySelector(scope: Element, visible: VisibleFn): HTMLElement[] {
  for (const sel of S.SAVE_DIALOG_ROWS) {
    const found = [...scope.querySelectorAll<HTMLElement>(sel)].filter((el) => visible(el) && !el.closest('btyp-host'));
    const outer = found.filter((el) => !found.some((o) => o !== el && o.contains(el)));
    if (outer.length) return outer;
  }
  return [];
}

function elementsWithText(scope: Element, titles: Set<string>): Element[] {
  const out: Element[] = [];
  const walker = scope.ownerDocument.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || seen.has(p) || p.closest('btyp-host')) continue;
    seen.add(p);
    if (titles.has(norm(p.textContent))) out.push(p);
  }
  return out;
}

/**
 * Save-dialog rows are toggles (each shows whether the video is in that playlist). YouTube's
 * three-dot video menu ("Add to queue", "Share", …) is built from the same list components
 * but its items are plain actions, so we tell them apart by the toggle state, or failing
 * that by the rows' titles matching the playlists the bridge saw.
 */
function looksLikeSaveRows(rowEls: Element[], known: DialogPlaylist[] | null): boolean {
  const toggles = rowEls.filter((el) => rowSaved(el) !== undefined).length;
  if (toggles * 2 >= rowEls.length) return true;
  if (!known?.length) return false;
  const titles = new Set(known.map((p) => norm(p.title)));
  return rowEls.filter((el) => titles.has(norm(rowTitle(el)))).length * 2 >= rowEls.length;
}

/**
 * Whether a list we already laid out still holds save-dialog rows (YouTube reuses popup
 * elements, so the same container may later show the three-dot menu instead). Hidden rows
 * count: collapsed folders hide them.
 */
export function stillSaveList(container: HTMLElement, visible: VisibleFn = S.isVisible): boolean {
  if (!container.isConnected || !visible(container)) return false;
  const rows = ([...container.children] as HTMLElement[]).filter((el) => el.tagName !== 'BTYP-HOST');
  return rows.length > 0 && looksLikeSaveRows(rows, null);
}

/**
 * Find the dialog's playlist rows. `known` are the playlists from the dialog's API response
 * (in display order), when the bridge saw it.
 */
export function locateDialog(doc: Document, known: DialogPlaylist[] | null, visible: VisibleFn = S.isVisible): LocatedDialog | null {
  const roots = popupRoots(doc, visible);
  let best: { container: HTMLElement; rowEls: HTMLElement[] } | null = null;

  for (const root of roots) {
    let rowEls = rowsBySelector(root, visible);
    let container: Element | null = null;
    if (rowEls.length) {
      container = rowEls.length > 1 ? lowestCommonAncestor(rowEls) : rowEls[0]!.parentElement;
      if (container) rowEls = rowEls.map((r) => childOf(container!, r)).filter((r): r is HTMLElement => !!r);
    } else if (known?.length) {
      const matches = elementsWithText(root, new Set(known.map((p) => norm(p.title))));
      if (matches.length >= Math.min(2, known.length)) {
        container = matches.length > 1 ? lowestCommonAncestor(matches) : matches[0]!.parentElement?.parentElement ?? null;
        if (container) rowEls = [...new Set(matches.map((m) => childOf(container!, m)).filter((r): r is HTMLElement => !!r))];
      }
    }
    if (container && rowEls.length && looksLikeSaveRows(rowEls, known) && (!best || rowEls.length > best.rowEls.length)) {
      best = { container: container as HTMLElement, rowEls };
    }
  }
  if (!best) return null;

  const rows: DialogRow[] = best.rowEls.map((el) => ({ el, title: rowTitle(el) }));
  // Match rows to the API's playlists: by position when counts agree, else by title.
  if (known?.length) {
    const sameCount = known.length === rows.length;
    const byTitle = new Map<string, DialogPlaylist[]>();
    for (const p of known) {
      const k = norm(p.title);
      byTitle.set(k, [...(byTitle.get(k) ?? []), p]);
    }
    rows.forEach((r, i) => {
      const atIndex = sameCount ? known[i] : undefined;
      const p = atIndex && norm(atIndex.title) === norm(r.title) ? atIndex : byTitle.get(norm(r.title))?.shift() ?? (sameCount ? atIndex : undefined);
      if (p) {
        r.playlistId = p.playlistId;
        if (p.saved !== undefined) r.saved = p.saved;
      }
    });
  }
  for (const r of rows) {
    const s = rowSaved(r.el);
    if (s !== undefined) r.saved = s;
  }
  return { container: best.container, rows };
}

/** Fill missing playlist IDs from the playlist index, when the title is unique. */
export function fillIdsFromIndex(rows: DialogRow[], playlists: Record<string, PlaylistMeta>) {
  const byTitle = new Map<string, string | null>();
  for (const [id, m] of Object.entries(playlists)) {
    const k = norm(m.title);
    byTitle.set(k, byTitle.has(k) ? null : id);
  }
  for (const r of rows) {
    if (!r.playlistId) {
      const id = byTitle.get(norm(r.title));
      if (id) r.playlistId = id;
    }
  }
}

// ───────────────────────────── layout ─────────────────────────────

export type LayoutEntry =
  | { kind: 'header'; folderId: FolderId; depth: number; expanded: boolean }
  | { kind: 'row'; row: DialogRow; depth: number }
  | { kind: 'label'; id: 'unsorted' }
  /** The "Folders" row that folds every folder into one line. */
  | { kind: 'section'; expanded: boolean };

export interface Layout {
  entries: LayoutEntry[];
  /** Rows inside collapsed folders (or a folded "Folders" section). */
  hidden: DialogRow[];
}

/** Does this folder (or anything below it) hold the video or a playlist it is saved in? */
export function subtreeHasSaved(tree: FolderTree, folderId: FolderId, savedPlaylists: Set<string>, videoId: string | undefined): boolean {
  for (const id of [folderId, ...T.descendantIds(tree, folderId)]) {
    const f = tree.folders[id];
    if (!f) continue;
    if (videoId && f.videos.some((v) => v.videoId === videoId)) return true;
    if (f.playlistIds.some((p) => savedPlaylists.has(p))) return true;
  }
  return false;
}

export function computeLayout(opts: {
  rows: DialogRow[];
  tree: FolderTree;
  collapsed: Record<FolderId, boolean>;
  unsortedPosition: 'top' | 'bottom';
  videoId: string | undefined;
  /** Fold the whole folder tree into the single "Folders" row. */
  sectionCollapsed?: boolean;
}): Layout {
  const { rows, tree, collapsed, videoId } = opts;
  const rowById = new Map<string, DialogRow>();
  for (const r of rows) if (r.playlistId && !rowById.has(r.playlistId)) rowById.set(r.playlistId, r);
  const savedPlaylists = new Set(rows.filter((r) => r.saved && r.playlistId).map((r) => r.playlistId!));
  const placed = new Set<DialogRow>();
  const entries: LayoutEntry[] = [];
  const hidden: DialogRow[] = [];

  const isExpanded = (id: FolderId) => {
    const explicit = collapsed[id];
    if (explicit !== undefined) return !explicit;
    return subtreeHasSaved(tree, id, savedPlaylists, videoId);
  };

  const walk = (ids: FolderId[], depth: number, visible: boolean) => {
    for (const id of ids) {
      const f = tree.folders[id];
      if (!f) continue;
      const expanded = isExpanded(id);
      if (visible) entries.push({ kind: 'header', folderId: id, depth, expanded });
      for (const p of f.playlistIds) {
        const r = rowById.get(p);
        if (!r) continue;
        placed.add(r);
        if (visible && expanded) entries.push({ kind: 'row', row: r, depth: depth + 1 });
        else hidden.push(r);
      }
      walk(f.childFolderIds, depth + 1, visible && expanded);
    }
  };

  const unsorted = () => rows.filter((r) => !placed.has(r));
  // No folders yet: the "Folders" row still goes first, so "New folder" is the first thing
  // people see; YouTube's rows keep their own order.
  if (!tree.rootFolderIds.length) {
    return { entries: [{ kind: 'section', expanded: true }, ...rows.map((row): LayoutEntry => ({ kind: 'row', row, depth: 0 }))], hidden: [] };
  }

  // Pre-mark placement so "unsorted" is known before walking when it goes first.
  const folderIndex = T.playlistFolderIndex(tree);
  for (const r of rows) if (r.playlistId && folderIndex.has(r.playlistId) && tree.folders[folderIndex.get(r.playlistId)!]) placed.add(r);
  const loose = unsorted();
  // Watch later stays on top, as in YouTube's own dialog, unless it was put in a folder.
  const pinned = loose.filter((r) => r.playlistId === 'WL');
  const rest = loose.filter((r) => r.playlistId !== 'WL');

  for (const r of pinned) entries.push({ kind: 'row', row: r, depth: 0 });
  if (opts.unsortedPosition === 'top' && rest.length) {
    entries.push({ kind: 'label', id: 'unsorted' });
    for (const r of rest) entries.push({ kind: 'row', row: r, depth: 0 });
  }
  entries.push({ kind: 'section', expanded: !opts.sectionCollapsed });
  walk(tree.rootFolderIds, 0, !opts.sectionCollapsed);
  if (opts.unsortedPosition === 'bottom' && rest.length) {
    entries.push({ kind: 'label', id: 'unsorted' });
    for (const r of rest) entries.push({ kind: 'row', row: r, depth: 0 });
  }
  return { entries, hidden };
}
