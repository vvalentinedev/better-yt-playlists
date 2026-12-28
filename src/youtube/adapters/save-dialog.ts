/**
 * "Save video to…" dialog (PLAN.md §4.1). YouTube's own playlist rows are kept (their
 * checkboxes still do the real saving); we only reorder them with CSS `order`, hide rows of
 * collapsed folders, and add a "Folders" row (with "New folder"), folder header rows and the
 * new-folder form as siblings.
 */
import { h } from 'preact';
import type { Folder, FolderId } from '../../core/model';
import { log } from '../../lib/log';
import { debounce } from '../../lib/util';
import { getStore } from '../../ui/app-state';
import { DialogFooter, FolderHeaderRow, FoldersSectionRow, savedToast, UnsortedLabel, type FooterRequest } from '../../ui/components/DialogRows';
import { createShadowHost, type Mounted } from '../../ui/mount';
import { toast } from '../../ui/overlay';
import dialogCss from '../../ui/styles/dialog.css?inline';
import { onBridge } from '../bridge-client';
import type { DialogPlaylist } from '../innertube';
import type { Route } from '../navigation';
import { computeLayout, fillIdsFromIndex, locateDialog, stillSaveList, subtreeHasSaved, type DialogRow, type LocatedDialog } from '../save-dialog-dom';
import * as S from '../selectors';
import { guessDialogVideoId, resolveVideoMeta } from '../video-context';
import type { Adapter } from './types';

const ARM_MS = 6000;
const NEW_PLAYLIST_WINDOW_MS = 5 * 60_000;

interface Pending {
  videoIds: string[];
  playlists: DialogPlaylist[];
  at: number;
}

export class SaveDialogAdapter implements Adapter {
  name = 'save-dialog';
  private pending: Pending | null = null;
  private armedUntil = 0;
  private bodyObserver: MutationObserver | null = null;
  private dialog: LocatedDialog | null = null;
  private containerObserver: MutationObserver | null = null;
  private headers = new Map<string, Mounted>();
  private footer: Mounted | null = null;
  private touched = new Set<HTMLElement>();
  private footerRequest: FooterRequest | null = null;
  private newPlaylistFolder: { folderId: FolderId; at: number } | null = null;
  private videoId: string | undefined;
  private started = false;
  private trySync = debounce(() => this.sync(), 60);

  update(_route: Route) {
    if (this.started) return;
    this.started = true;
    onBridge('add-to-playlist', (m) => {
      this.pending = { videoIds: m.videoIds, playlists: m.playlists, at: Date.now() };
      this.arm();
    });
    onBridge('playlist-created', (m) => this.onPlaylistCreated(m.playlist.playlistId, m.playlist.title));
    onBridge('playlist-edited', () => this.trySync());
    // Fallback when the bridge sees nothing: any click may open the dialog.
    document.addEventListener('click', (e) => !(e.target as Element)?.closest?.('btyp-host') && this.arm(), true);
    getStore().subscribe((s, prev) => {
      if (this.dialog && (s.tree !== prev.tree || s.ui !== prev.ui || s.settings !== prev.settings)) this.trySync();
    });
    // The extension starts at document_idle after an async storage load: a dialog opened
    // before that (its click and API response already gone) must still be picked up.
    this.arm();
  }

  stop() {
    /* lives for the whole page */
  }

  private arm() {
    this.armedUntil = Date.now() + ARM_MS;
    if (!this.bodyObserver) {
      this.bodyObserver = new MutationObserver(() => {
        if (Date.now() > this.armedUntil) {
          this.bodyObserver?.disconnect();
          this.bodyObserver = null;
          return;
        }
        this.trySync();
      });
      this.bodyObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'aria-hidden', 'opened'] });
    }
    this.trySync();
  }

  private sync() {
    try {
      this.syncUnsafe();
    } catch (e) {
      log.error('save dialog sync failed', e);
    }
  }

  private syncUnsafe() {
    const known = this.pending && Date.now() - this.pending.at < 60_000 ? this.pending.playlists : null;
    const found = locateDialog(document, known);
    if (!found) {
      // Gone, hidden, or reused by YouTube for another popup (e.g. the three-dot menu).
      if (this.dialog && !stillSaveList(this.dialog.container)) this.cleanup();
      return;
    }
    if (this.dialog && this.dialog.container !== found.container) this.cleanup();
    this.dialog = found;
    this.observeContainer(found.container);

    const store = getStore();
    const state = store.get();
    fillIdsFromIndex(found.rows, state.playlists);
    const titles = Object.fromEntries(found.rows.filter((r) => r.playlistId && r.title).map((r) => [r.playlistId!, { title: r.title }]));
    if (Object.keys(titles).length) store.recordPlaylists(titles);

    this.videoId = this.pending?.videoIds.length === 1 && Date.now() - this.pending.at < 60_000 ? this.pending.videoIds[0] : guessDialogVideoId();
    const layout = computeLayout({
      rows: found.rows,
      tree: state.tree,
      collapsed: state.ui.collapsed,
      unsortedPosition: state.settings.unsortedPosition,
      videoId: this.videoId,
      sectionCollapsed: state.ui.foldersSectionCollapsed,
    });
    const savedPlaylists = new Set(found.rows.filter((r) => r.saved && r.playlistId).map((r) => r.playlistId!));

    const container = found.container;
    setAttr(container, 'data-btyp-flexlist', '');
    container.setAttribute('role', container.getAttribute('role') ?? 'tree');

    // Native rows: order + indentation + collapse.
    const rowEls = new Set(found.rows.map((r) => r.el));
    const anyFolderExpanded = layout.entries.some((e) => e.kind === 'header' && e.expanded);
    let order = 0;
    let formOrder = 0;
    const usedHeaders = new Set<string>();
    for (const entry of layout.entries) {
      order += 10;
      if (entry.kind === 'row') {
        this.placeRow(entry.row, order, entry.depth, false);
      } else if (entry.kind === 'label') {
        const m = this.header('label:unsorted');
        usedHeaders.add('label:unsorted');
        m.render(h(UnsortedLabel, {}));
        this.placeHost(m, container, order);
      } else if (entry.kind === 'section') {
        const m = this.header('section:folders');
        usedHeaders.add('section:folders');
        m.render(
          h(FoldersSectionRow, {
            expanded: entry.expanded,
            folderCount: Object.keys(state.tree.folders).length,
            hasSaved: state.tree.rootFolderIds.some((id) => subtreeHasSaved(state.tree, id, savedPlaylists, this.videoId)),
            anyFolderExpanded,
            onToggle: (expand: boolean) => store.setFoldersSectionCollapsed(!expand),
            onSetAll: (expand: boolean) => store.setCollapsedMany(Object.keys(state.tree.folders), !expand),
            onNewFolder: () => this.requestNewFolder(state.ui.lastParentId ?? null),
          }),
        );
        this.placeHost(m, container, order);
        formOrder = order + 5; // the new-folder form opens right below this row
      } else {
        const key = `folder:${entry.folderId}`;
        usedHeaders.add(key);
        const m = this.header(key);
        m.render(
          h(FolderHeaderRow, {
            folderId: entry.folderId,
            depth: entry.depth,
            expanded: entry.expanded,
            hasSaved: subtreeHasSaved(state.tree, entry.folderId, savedPlaylists, this.videoId),
            videoId: this.videoId,
            onToggle: (exp) => store.setCollapsed(entry.folderId, !exp),
            onSaveToggle: (f, save) => this.toggleVideo(f, save),
            onNewSubfolder: (id) => this.requestNewFolder(id),
            onNewPlaylistHere: (id) => this.newPlaylistHere(id),
          }),
        );
        this.placeHost(m, container, order);
      }
    }
    for (const r of layout.hidden) this.placeRow(r, 0, 0, true);
    // Unknown children (e.g. YouTube's own "New playlist" entry) keep their place at the end.
    for (const child of [...container.children] as HTMLElement[]) {
      if (child.tagName === 'BTYP-HOST' || rowEls.has(child)) continue;
      setStyleOrder(child, 100_000);
      this.touched.add(child);
    }
    for (const [key, m] of this.headers) {
      if (!usedHeaders.has(key)) {
        m.destroy();
        this.headers.delete(key);
      }
    }
    // New-folder form (renders nothing until requested).
    if (!this.footer) this.footer = createShadowHost('dialog-footer', dialogCss);
    stopBubbling(this.footer.host);
    this.footer.render(
      h(DialogFooter, {
        videoId: this.videoId,
        request: this.footerRequest,
        onCreated: (f: Folder, save: boolean) => {
          if (save) this.toggleVideo(f, true);
          else toast(`Created “${f.name}”`);
          store.setFoldersSectionCollapsed(false);
          store.setCollapsed(f.id, false);
        },
      }),
    );
    this.placeHost(this.footer, container, formOrder || 99_000);
  }

  private header(key: string): Mounted {
    let m = this.headers.get(key);
    if (!m) {
      m = createShadowHost('dialog-row', dialogCss);
      stopBubbling(m.host);
      this.headers.set(key, m);
    }
    return m;
  }

  private placeHost(m: Mounted, container: HTMLElement, order: number) {
    if (m.host.parentElement !== container) container.appendChild(m.host);
    setStyleOrder(m.host, order);
  }

  private placeRow(row: DialogRow, order: number, depth: number, hidden: boolean) {
    this.touched.add(row.el);
    setStyleOrder(row.el, order);
    setAttr(row.el, 'data-btyp-hidden', hidden ? 'dialog' : null);
    setAttr(row.el, 'data-btyp-indent', depth > 0 ? String(Math.min(depth, 8)) : null);
  }

  private observeContainer(container: HTMLElement) {
    if (this.containerObserver) return;
    this.containerObserver = new MutationObserver((records) => {
      if (records.every((r) => r.target instanceof Element && r.target.tagName === 'BTYP-HOST')) return;
      this.trySync();
    });
    this.containerObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'aria-checked', 'checked', 'aria-selected'],
    });
  }

  private cleanup() {
    this.containerObserver?.disconnect();
    this.containerObserver = null;
    for (const m of this.headers.values()) m.destroy();
    this.headers.clear();
    this.footer?.destroy();
    this.footer = null;
    for (const el of this.touched) {
      el.style.removeProperty('order');
      el.removeAttribute('data-btyp-hidden');
      el.removeAttribute('data-btyp-indent');
    }
    this.touched.clear();
    this.dialog?.container.removeAttribute('data-btyp-flexlist');
    this.dialog = null;
  }

  // ───────────────────────────── actions ─────────────────────────────

  private toggleVideo(folder: Folder, save: boolean) {
    const videoId = this.videoId;
    if (!videoId) return;
    const store = getStore();
    try {
      if (save) {
        const { undo } = store.saveVideo(folder.id, videoId);
        savedToast(folder, true, undo);
        resolveVideoMeta(videoId).then((meta) => store.refreshVideoMeta(videoId, meta));
      } else {
        const { undo } = store.removeVideo(folder.id, videoId);
        savedToast(folder, false, undo);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    }
  }

  private requestNewFolder(parentId: FolderId | null) {
    this.footerRequest = { parentId, nonce: Date.now() };
    this.trySync();
  }

  private newPlaylistHere(folderId: FolderId) {
    this.newPlaylistFolder = { folderId, at: Date.now() };
    const name = getStore().get().tree.folders[folderId]?.name ?? '';
    const btn = this.findNativeNewPlaylistButton();
    if (btn) {
      btn.click();
      toast(`The new playlist will go into “${name}”`);
    } else {
      toast(`Use YouTube’s “New playlist” button: the playlist will go into “${name}”`, { ms: 6000 });
    }
  }

  private findNativeNewPlaylistButton(): HTMLElement | null {
    const root = this.dialog?.container.closest(S.POPUP_ROOTS.join(',')) ?? null;
    if (!root) return null;
    const known = S.q<HTMLElement>(root, S.SAVE_DIALOG_NEW_PLAYLIST);
    if (known) return known;
    // Heuristic: the last button after the list that isn't one of ours or inside a row.
    const container = this.dialog!.container;
    const buttons = [...root.querySelectorAll<HTMLElement>('button')].filter(
      (b) => !container.contains(b) && !b.closest('btyp-host') && container.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    return buttons[buttons.length - 1] ?? null;
  }

  private onPlaylistCreated(playlistId: string, title: string) {
    const store = getStore();
    if (title) store.recordPlaylists({ [playlistId]: { title } });
    const p = this.newPlaylistFolder;
    if (!p || Date.now() - p.at > NEW_PLAYLIST_WINDOW_MS) return;
    this.newPlaylistFolder = null;
    const folder = store.get().tree.folders[p.folderId];
    if (!folder) return;
    const { undo } = store.assignPlaylist(playlistId, folder.id);
    store.setCollapsed(folder.id, false);
    toast(`Added “${title || 'new playlist'}” to “${folder.name}”`, { undo });
    this.trySync();
  }
}

function setAttr(el: Element, name: string, value: string | null) {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function setStyleOrder(el: HTMLElement, order: number) {
  const v = String(order);
  if (el.style.order !== v) el.style.order = v;
}

/** Keep clicks/keys on our rows from reaching YouTube's list handlers. */
function stopBubbling(host: HTMLElement) {
  if (host.dataset.btypStop) return;
  host.dataset.btypStop = '1';
  for (const type of ['click', 'mousedown', 'pointerdown', 'keydown', 'tap']) host.addEventListener(type, (e) => e.stopPropagation());
}
