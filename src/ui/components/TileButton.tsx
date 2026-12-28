/** Small "folder" chip overlaid on native playlist tiles: shows/sets the playlist's folder. */
import * as T from '../../core/tree';
import { useAppState } from '../app-state';
import { Icon } from '../icons';
import { movePlaylistDialog } from './FolderDialogs';

/** Our row in YouTube's ⋮ menu of a playlist tile (see adapters/playlist-menu.ts). */
export function PlaylistMenuItem({ playlistId, onPick }: { playlistId: string; onPick: () => void }) {
  const tree = useAppState((s) => s.tree);
  const folderId = T.folderOfPlaylist(tree, playlistId);
  const folder = folderId ? tree.folders[folderId] : undefined;
  return (
    <button type="button" class="menu-item yt-menu-item" role="menuitem" title={folder ? `In “${folder.name}”` : undefined} onClick={onPick}>
      <Icon name={folder ? 'move' : 'newFolder'} />
      <span>{folder ? 'Move to folder…' : 'Add to folder…'}</span>
    </button>
  );
}

export function TileButton({ playlistId, title }: { playlistId: string; title: string }) {
  const tree = useAppState((s) => s.tree);
  const folderId = T.folderOfPlaylist(tree, playlistId);
  const folder = folderId ? tree.folders[folderId] : undefined;
  return (
    <button
      type="button"
      class="tile-btn"
      title={folder ? `In “${folder.name}” · click to move` : 'Add to a folder'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        movePlaylistDialog(playlistId, title);
      }}
    >
      <Icon name={folder ? 'folderFilled' : 'newFolder'} style={folder ? { color: folder.color } : undefined} />
      {folder ? folder.name : 'Add to folder'}
    </button>
  );
}
