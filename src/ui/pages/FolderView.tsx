/** Folder view at /feed/playlists#btyp-folder=<id> (PLAN.md §4.3). */
import { Fragment } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Folder, FolderId, State } from '../../core/model';
import * as T from '../../core/tree';
import { plural } from '../../lib/util';
import { openFolder, PLAYLISTS_PATH } from '../../youtube/navigation';
import { fetchOEmbed } from '../../youtube/video-context';
import { getStore, useAppState } from '../app-state';
import { countsLabel, FolderCard, folderMenuItems, NewFolderCard, PlaylistCard, VideoCard } from '../components/Cards';
import { movePlaylistDialog, openCreateFolder, openEditFolder, pickFolder } from '../components/FolderDialogs';
import { Modal } from '../components/Modal';
import { FolderGlyph, Icon } from '../icons';
import { openLayer, openMenu, toast, toastError, type MenuItem } from '../overlay';

const PLAY_ALL_LIMIT = 50;
const STALE_MS = 30 * 86_400_000;
const refreshed = new Set<string>();

/** Fill in missing/old video metadata via oEmbed, a few at a time, once per session. */
function useRefreshVideoMeta(folder: Folder | undefined, videos: State['videos']) {
  useEffect(() => {
    if (!folder) return;
    const todo = folder.videos
      .map((v) => v.videoId)
      .filter((id) => !refreshed.has(id) && (!videos[id]?.title || Date.now() - (videos[id]?.capturedAt ?? 0) > STALE_MS));
    if (!todo.length) return;
    let cancelled = false;
    (async () => {
      const queue = [...todo];
      const worker = async () => {
        while (queue.length && !cancelled) {
          const id = queue.shift()!;
          refreshed.add(id);
          const r = await fetchOEmbed(id);
          if (r.ok) getStore().refreshVideoMeta(id, { title: r.title, channelName: r.channelName, unavailable: false });
          else if (r.unavailable) getStore().refreshVideoMeta(id, { unavailable: true });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    })();
    return () => {
      cancelled = true;
    };
  }, [folder?.id, folder?.videos.length]);
}

function moveItems(list: 'playlists' | 'videos' | 'folders', folderId: FolderId, index: number, length: number): MenuItem[] {
  const store = getStore();
  const items: MenuItem[] = [];
  const [back, fwd] = list === 'folders' ? ['Move left', 'Move right'] : ['Move up', 'Move down'];
  if (index > 0) items.push({ label: back, icon: 'up', run: () => store.reorderInFolder(folderId, list, index, index - 1) });
  if (index < length - 1) items.push({ label: fwd, icon: 'down', run: () => store.reorderInFolder(folderId, list, index, index + 1) });
  return items;
}

export function FolderView({ folderId }: { folderId: FolderId }) {
  const tree = useAppState((s) => s.tree);
  const playlists = useAppState((s) => s.playlists);
  const videos = useAppState((s) => s.videos);
  const folder = tree.folders[folderId];
  useRefreshVideoMeta(folder, videos);

  if (!folder) {
    return (
      <div class="empty">
        <Icon name="folder" />
        <h2>This folder doesn’t exist</h2>
        <p>It may have been deleted, or it was created in another browser.</p>
        <button type="button" class="btn filled" onClick={() => openFolder(null)}>
          Back to playlists
        </button>
      </div>
    );
  }

  const path = T.getPath(tree, folder.id);
  const counts = T.countsFor(tree, folder.id);
  const subfolders = folder.childFolderIds.map((id) => tree.folders[id]).filter((f): f is Folder => !!f);
  const isEmpty = !counts.folders && !counts.playlists && !counts.videos;
  const store = getStore();
  const playAll = folder.videos.slice(0, PLAY_ALL_LIMIT).map((v) => v.videoId);

  return (
    <div style={{ '--folder-color': folder.color }}>
      <nav class="crumbs" aria-label="Folder path">
        <a
          href={PLAYLISTS_PATH}
          onClick={(e) => {
            e.preventDefault();
            openFolder(null);
          }}
        >
          Playlists
        </a>
        {path.length > 4 && (
          <>
            <Icon name="chevronRight" />
            <span title={path.slice(0, -3).map((f) => f.name).join(' › ')}>…</span>
          </>
        )}
        {path.slice(path.length > 4 ? -3 : 0).map((f, i, arr) => (
          <Fragment key={f.id}>
            <Icon name="chevronRight" />
            {i === arr.length - 1 ? (
              <span class="current" aria-current="page">
                {f.name}
              </span>
            ) : (
              <button type="button" onClick={() => openFolder(f.id)}>
                {f.name}
              </button>
            )}
          </Fragment>
        ))}
      </nav>

      <header class="folder-head">
        <div class="folder-head-glyph">
          <FolderGlyph color={folder.color} icon={folder.icon} size={44} />
        </div>
        <div class="folder-head-text">
          <h1>{folder.name}</h1>
          <div class="muted">{countsLabel(counts)}</div>
          <div class="actions">
            {playAll.length > 0 && (
              <a class="btn filled has-icon" href={`/watch_videos?video_ids=${playAll.join(',')}`}>
                <Icon name="play" size={20} />
                {folder.videos.length > PLAY_ALL_LIMIT ? `Play first ${PLAY_ALL_LIMIT}` : 'Play all'}
              </a>
            )}
            <button type="button" class="btn has-icon" onClick={() => openEditFolder(folder.id)}>
              <Icon name="edit" size={20} />
              Edit
            </button>
            <button type="button" class="btn has-icon" onClick={() => openAddPlaylists(folder.id)}>
              <Icon name="playlist" size={20} />
              Add playlists
            </button>
            <button type="button" class="btn has-icon" disabled={!T.canCreateIn(tree, folder.id)} onClick={() => openCreateFolder(folder.id)}>
              <Icon name="newFolder" size={20} />
              New subfolder
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="More actions"
              onClick={(e) => openMenu(e.currentTarget as Element, folderMenuItems(folder).filter((m) => m.label !== 'Edit folder' && m.label !== 'New subfolder'))}
            >
              <Icon name="more" />
            </button>
          </div>
        </div>
      </header>

      {isEmpty && (
        <div class="empty">
          <Icon name="folder" />
          <h2>This folder is empty</h2>
          <p>
            Add playlists with <b>Add playlists</b>, or save a video here from YouTube’s <b>Save</b> button: your folders appear in the
            “Save video to…” dialog.
          </p>
        </div>
      )}

      {(subfolders.length > 0 || !isEmpty) && (
        <section class="section">
          <div class="section-head">
            <h2 class="section-title">
              Folders<span class="section-count">{subfolders.length}</span>
            </h2>
          </div>
          <div class="grid">
            {subfolders.map((f, i) => (
              <FolderCard key={f.id} folder={f} state={{ tree, playlists }} extraMenu={moveItems('folders', folder.id, i, subfolders.length)} />
            ))}
            {T.canCreateIn(tree, folder.id) && <NewFolderCard parentId={folder.id} />}
          </div>
        </section>
      )}

      {folder.playlistIds.length > 0 && (
        <section class="section">
          <div class="section-head">
            <h2 class="section-title">
              Playlists<span class="section-count">{folder.playlistIds.length}</span>
            </h2>
          </div>
          <div class="grid">
            {folder.playlistIds.map((pid, i) => {
              const title = playlists[pid]?.title ?? pid;
              return (
                <PlaylistCard
                  key={pid}
                  playlistId={pid}
                  meta={playlists[pid]}
                  folderId={folder.id}
                  index={i}
                  menu={[
                    ...moveItems('playlists', folder.id, i, folder.playlistIds.length),
                    { label: 'Move to folder…', icon: 'move', run: () => movePlaylistDialog(pid, title) },
                    {
                      label: 'Remove from folder',
                      icon: 'remove',
                      separatorBefore: true,
                      run: () => toast(`Removed “${title}” from this folder`, { undo: store.assignPlaylist(pid, null).undo }),
                    },
                  ]}
                />
              );
            })}
          </div>
        </section>
      )}

      {folder.videos.length > 0 && (
        <section class="section">
          <div class="section-head">
            <h2 class="section-title">
              Videos<span class="section-count">{folder.videos.length}</span>
            </h2>
          </div>
          <div class="grid">
            {folder.videos.map((v, i) => (
              <VideoCard
                key={v.videoId}
                videoId={v.videoId}
                meta={videos[v.videoId]}
                addedAt={v.addedAt}
                folderId={folder.id}
                index={i}
                menu={[
                  ...moveItems('videos', folder.id, i, folder.videos.length),
                  { label: 'Move to folder…', icon: 'move', run: () => videoToFolder(folder, v.videoId, 'move') },
                  { label: 'Copy to folder…', icon: 'copy', run: () => videoToFolder(folder, v.videoId, 'copy') },
                  {
                    label: 'Remove from folder',
                    icon: 'remove',
                    separatorBefore: true,
                    run: () => toast('Removed from this folder', { undo: store.removeVideo(folder.id, v.videoId).undo }),
                  },
                ]}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

async function videoToFolder(from: Folder, videoId: string, mode: 'move' | 'copy') {
  const store = getStore();
  const target = await pickFolder({
    title: mode === 'move' ? 'Move video to…' : 'Copy video to…',
    confirmLabel: mode === 'move' ? 'Move' : 'Copy',
    isDisabled: (tree, id) => id === null || id === from.id || T.foldersContainingVideo(tree, videoId).includes(id),
  });
  if (!target) return;
  try {
    const r = mode === 'move' ? store.moveVideo(from.id, target, videoId) : store.copyVideo(target, videoId);
    toast(`${mode === 'move' ? 'Moved' : 'Copied'} to “${store.get().tree.folders[target]?.name}”`, { undo: r.undo });
  } catch (e) {
    toastError(e);
  }
}

// ───────────────────────────── add playlists ─────────────────────────────

function AddPlaylists({ folderId, close }: { folderId: FolderId; close: () => void }) {
  const tree = useAppState((s) => s.tree);
  const playlists = useAppState((s) => s.playlists);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const index = useMemo(() => T.playlistFolderIndex(tree), [tree]);
  const folder = tree.folders[folderId];
  const candidates = Object.entries(playlists)
    .filter(([id]) => index.get(id) !== folderId)
    .filter(([, m]) => m.title.toLowerCase().includes(filter.toLowerCase()))
    .sort(([ia, a], [ib, b]) => Number(index.has(ia)) - Number(index.has(ib)) || a.title.localeCompare(b.title));

  const submit = () => {
    if (!selected.size) return close();
    const store = getStore();
    const before = store.get();
    for (const id of selected) store.assignPlaylist(id, folderId);
    toast(`Added ${plural(selected.size, 'playlist')} to “${folder?.name}”`, {
      undo: async () => {
        // Restore each playlist's previous folder.
        for (const id of selected) store.assignPlaylist(id, T.folderOfPlaylist(before.tree, id));
        await store.flush();
      },
    });
    close();
  };

  return (
    <Modal
      title={`Add playlists to “${folder?.name ?? ''}”`}
      wide
      onClose={close}
      onSubmit={submit}
      footer={
        <>
          <button type="button" class="btn text" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="btn filled" disabled={!selected.size}>
            Add {selected.size ? selected.size : ''}
          </button>
        </>
      }
    >
      <div class="field">
        <input class="input" placeholder="Search your playlists" autofocus value={filter} onInput={(e) => setFilter((e.target as HTMLInputElement).value)} />
      </div>
      <div class="pick-list">
        {candidates.map(([id, m]) => {
          const inFolder = index.get(id);
          const on = selected.has(id);
          return (
            <label class="pick-row" key={id}>
              <input
                type="checkbox"
                checked={on}
                onChange={() => {
                  const next = new Set(selected);
                  if (on) next.delete(id);
                  else next.add(id);
                  setSelected(next);
                }}
              />
              {m.thumbnailUrl ? <img src={m.thumbnailUrl} alt="" referrerpolicy="no-referrer" /> : <div class="ph" />}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span class="ellipsis" style={{ display: 'block' }}>
                  {m.title}
                </span>
                {inFolder && <span class="hint">In “{tree.folders[inFolder]?.name}”: will be moved</span>}
              </span>
            </label>
          );
        })}
        {!candidates.length && (
          <p class="hint">
            {Object.keys(playlists).length
              ? 'No other playlists match.'
              : 'No playlists known yet. Open your Playlists page once so the extension can see them.'}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function openAddPlaylists(folderId: FolderId) {
  openLayer((close) => <AddPlaylists folderId={folderId} close={close} />);
}
