/** YouTube-style tiles for folders, playlists and videos, with drag-and-drop. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { thumbnailUrl, type Folder, type FolderId, type PlaylistMeta, type State, type VideoMeta } from '../../core/model';
import * as T from '../../core/tree';
import { formatDuration, plural } from '../../lib/util';
import { folderUrl, openFolder } from '../../youtube/navigation';
import { getStore } from '../app-state';
import { FolderGlyph, Icon } from '../icons';
import { openMenu, toast, toastError, type MenuItem } from '../overlay';
import { moveFolderDialog, openCreateFolder, openDeleteFolder, openEditFolder } from './FolderDialogs';

// ───────────────────────────── drag and drop ─────────────────────────────

export type DragItem =
  | { kind: 'folder'; id: FolderId }
  | { kind: 'playlist'; id: string; from: FolderId | null; index: number }
  | { kind: 'video'; id: string; from: FolderId; index: number };

const MIME = 'application/x-btyp';
let currentDrag: DragItem | null = null; // dataTransfer is unreadable during dragover

function dragProps(item: DragItem, setDragging: (b: boolean) => void) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      currentDrag = item;
      e.dataTransfer?.setData(MIME, JSON.stringify(item));
      e.dataTransfer!.effectAllowed = 'move';
      setDragging(true);
    },
    onDragEnd: () => {
      currentDrag = null;
      setDragging(false);
    },
  };
}

function useDropTarget(accept: (d: DragItem) => boolean, onDrop: (d: DragItem) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (currentDrag && accept(currentDrag)) {
          e.preventDefault();
          e.dataTransfer!.dropEffect = 'move';
          setOver(true);
        }
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        const d = currentDrag;
        currentDrag = null;
        if (d && accept(d)) {
          e.preventDefault();
          try {
            onDrop(d);
          } catch (err) {
            toastError(err);
          }
        }
      },
    },
  };
}

/** Drop handler for dropping things *into* a folder. */
function dropIntoFolder(folder: Folder) {
  return {
    accept: (d: DragItem) => {
      const tree = getStore().get().tree;
      if (d.kind === 'folder') return d.id !== folder.id && T.canMoveFolder(tree, d.id, folder.id) && tree.folders[d.id]?.parentId !== folder.id;
      if (d.kind === 'playlist') return d.from !== folder.id;
      return d.from !== folder.id;
    },
    drop: (d: DragItem) => {
      const store = getStore();
      const r =
        d.kind === 'folder'
          ? store.moveFolder(d.id, folder.id)
          : d.kind === 'playlist'
            ? store.assignPlaylist(d.id, folder.id)
            : store.moveVideo(d.from, folder.id, d.id);
      toast(`Moved to “${folder.name}”`, { undo: r.undo });
    },
  };
}

// ───────────────────────────── shared bits ─────────────────────────────

function MenuButton({ items, label }: { items: () => MenuItem[]; label: string }) {
  return (
    <button
      type="button"
      class="icon-btn sm menu-btn"
      aria-label={label}
      aria-haspopup="menu"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.currentTarget as Element, items());
      }}
    >
      <Icon name="more" />
    </button>
  );
}

function Img({ src, alt = '' }: { src?: string | undefined; alt?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div style={{ width: '100%', height: '100%', background: 'var(--b-chip)' }} />;
  return <img src={src} alt={alt} loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** Up to four thumbnails representing a folder's contents. */
export function folderThumbs(state: Pick<State, 'tree' | 'playlists'>, folder: Folder): string[] {
  const out: string[] = [];
  for (const p of folder.playlistIds) {
    const t = state.playlists[p]?.thumbnailUrl;
    if (t) out.push(t);
    if (out.length === 4) return out;
  }
  for (const v of folder.videos) {
    out.push(thumbnailUrl(v.videoId));
    if (out.length === 4) return out;
  }
  for (const c of folder.childFolderIds) {
    const child = state.tree.folders[c];
    if (child) for (const t of folderThumbs(state, child)) if (out.length < 4 && !out.includes(t)) out.push(t);
  }
  return out;
}

export function countsLabel(c: T.FolderCounts): string {
  const parts = [c.folders && plural(c.folders, 'folder'), c.playlists && plural(c.playlists, 'playlist'), c.videos && plural(c.videos, 'video')].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Empty';
}

// ───────────────────────────── folder card ─────────────────────────────

export function folderMenuItems(folder: Folder): MenuItem[] {
  return [
    { label: 'Edit folder', icon: 'edit', run: () => openEditFolder(folder.id) },
    { label: 'New subfolder', icon: 'newFolder', run: () => openCreateFolder(folder.id) },
    { label: 'Move to…', icon: 'move', run: () => moveFolderDialog(folder.id) },
    { label: 'Delete folder', icon: 'delete', run: () => openDeleteFolder(folder.id), separatorBefore: true },
  ];
}

export function FolderCard({ folder, state, extraMenu = [] }: { folder: Folder; state: Pick<State, 'tree' | 'playlists'>; extraMenu?: MenuItem[] }) {
  const [dragging, setDragging] = useState(false);
  const target = dropIntoFolder(folder);
  const drop = useDropTarget(target.accept, target.drop);
  const thumbs = folderThumbs(state, folder);
  const counts = T.countsFor(state.tree, folder.id);
  const total = counts.folders + counts.playlists + counts.videos;
  const open = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    openFolder(folder.id);
  };
  return (
    <div
      class={`card${dragging ? ' dragging' : ''}${drop.over ? ' drop-target' : ''}`}
      style={{ '--folder-color': folder.color, '--stack-color': folder.color }}
      {...dragProps({ kind: 'folder', id: folder.id }, setDragging)}
      {...drop.props}
    >
      <a class="thumb-link" href={folderUrl(folder.id)} onClick={open} aria-label={`Open folder ${folder.name}`} draggable={false}>
        <div class="thumb stacked">
          {thumbs.length ? (
            <div class={`mosaic n${Math.min(thumbs.length, 4)}`}>
              {thumbs.map((t) => (
                <Img key={t} src={t} />
              ))}
            </div>
          ) : (
            <div class="folder-empty-thumb">
              <FolderGlyph color={folder.color} icon={folder.icon} size={56} />
            </div>
          )}
          <div class="color-bar" />
          <span class="badge">
            <Icon name="folderFilled" />
            {total}
          </span>
        </div>
      </a>
      <div class="meta">
        <div class="meta-text">
          <a href={folderUrl(folder.id)} onClick={open} draggable={false}>
            <h3 class="card-title" title={folder.name}>
              {folder.icon ? `${folder.icon} ` : ''}
              {folder.name}
            </h3>
          </a>
          <div class="card-sub">{countsLabel(counts)}</div>
          <a class="card-sub card-sub-link" href={folderUrl(folder.id)} onClick={open} draggable={false}>
            View folder
          </a>
        </div>
        <MenuButton label={`Actions for ${folder.name}`} items={() => [...extraMenu, ...folderMenuItems(folder)]} />
      </div>
    </div>
  );
}

export function NewFolderCard({ parentId }: { parentId: FolderId | null }) {
  return (
    <div class="card">
      <button
        type="button"
        class="new-card"
        onClick={() => openCreateFolder(parentId)}
      >
        <Icon name="newFolder" />
        {parentId ? 'New subfolder' : 'New folder'}
      </button>
    </div>
  );
}

// ───────────────────────────── playlist card ─────────────────────────────

export function PlaylistCard(props: { playlistId: string; meta: PlaylistMeta | undefined; folderId: FolderId; index: number; menu: MenuItem[] }) {
  const [dragging, setDragging] = useState(false);
  const { playlistId, meta, folderId, index } = props;
  const drop = useDropTarget(
    (d) => d.kind === 'playlist' && d.id !== playlistId,
    (d) => {
      if (d.kind !== 'playlist') return;
      const store = getStore();
      if (d.from === folderId) store.reorderInFolder(folderId, 'playlists', d.index, index);
      else {
        const r = store.assignPlaylist(d.id, folderId, index);
        toast('Moved here', { undo: r.undo });
      }
    },
  );
  const href = `/playlist?list=${encodeURIComponent(playlistId)}`;
  const title = meta?.title ?? (playlistId === 'WL' ? 'Watch later' : playlistId === 'LL' ? 'Liked videos' : 'Unknown playlist');
  const stale = !meta;
  return (
    <Card
      class={`${dragging ? 'dragging' : ''} ${drop.over ? 'drop-target' : ''} ${stale ? 'unavailable' : ''}`}
      drag={dragProps({ kind: 'playlist', id: playlistId, from: folderId, index }, setDragging)}
      drop={drop.props}
      href={href}
      thumb={
        <div class="thumb stacked">
          <Img src={meta?.thumbnailUrl} />
          <span class="badge">
            <Icon name="playlist" />
            {meta?.videoCount !== undefined ? plural(meta.videoCount, 'video') : 'Playlist'}
          </span>
        </div>
      }
      title={title}
      sub={
        <>
          <div class="card-sub">{stale ? 'Not seen on your playlists page yet' : 'Playlist'}</div>
          <a class="card-sub card-sub-link" href={href} draggable={false}>
            View full playlist
          </a>
        </>
      }
      menu={props.menu}
    />
  );
}

// ───────────────────────────── video card ─────────────────────────────

export function VideoCard(props: { videoId: string; meta: VideoMeta | undefined; addedAt: number; folderId: FolderId; index: number; menu: MenuItem[] }) {
  const [dragging, setDragging] = useState(false);
  const { videoId, meta, folderId, index } = props;
  const drop = useDropTarget(
    (d) => d.kind === 'video' && d.id !== videoId,
    (d) => {
      if (d.kind !== 'video') return;
      const store = getStore();
      if (d.from === folderId) store.reorderInFolder(folderId, 'videos', d.index, index);
      else {
        const r = store.moveVideo(d.from, folderId, d.id);
        toast('Moved here', { undo: r.undo });
      }
    },
  );
  const href = `/watch?v=${videoId}`;
  const unavailable = !!meta?.unavailable;
  return (
    <Card
      class={`${dragging ? 'dragging' : ''} ${drop.over ? 'drop-target' : ''} ${unavailable ? 'unavailable' : ''}`}
      drag={dragProps({ kind: 'video', id: videoId, from: folderId, index }, setDragging)}
      drop={drop.props}
      href={href}
      thumb={
        <div class="thumb">
          <Img src={thumbnailUrl(videoId)} />
          {meta?.durationSeconds ? <span class="badge plain">{formatDuration(meta.durationSeconds)}</span> : null}
        </div>
      }
      title={unavailable ? 'Unavailable video' : meta?.title || 'Untitled video'}
      sub={
        <>
          {meta?.channelName && <div class="card-sub ellipsis">{meta.channelName}</div>}
          <div class="card-sub">Added {new Date(props.addedAt).toLocaleDateString()}</div>
        </>
      }
      menu={props.menu}
    />
  );
}

function Card(props: {
  class: string;
  drag: ReturnType<typeof dragProps>;
  drop: ReturnType<typeof useDropTarget>['props'];
  href: string;
  thumb: ComponentChildren;
  title: string;
  sub: ComponentChildren;
  menu: MenuItem[];
}) {
  return (
    <div class={`card ${props.class}`} {...props.drag} {...props.drop}>
      <a class="thumb-link" href={props.href} draggable={false}>
        {props.thumb}
      </a>
      <div class="meta">
        <div class="meta-text">
          <a href={props.href} draggable={false}>
            <h3 class="card-title" title={props.title}>
              {props.title}
            </h3>
          </a>
          {props.sub}
        </div>
        <MenuButton label={`Actions for ${props.title}`} items={() => props.menu} />
      </div>
    </div>
  );
}
