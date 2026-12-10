/** "Folders" shelf shown above the native grid on /feed/playlists (PLAN.md §4.2). */
import { useAppState } from '../app-state';
import { FolderCard, NewFolderCard } from '../components/Cards';
import { openCreateFolder } from '../components/FolderDialogs';
import { Icon } from '../icons';

export function FolderShelf() {
  const tree = useAppState((s) => s.tree);
  const playlists = useAppState((s) => s.playlists);
  const roots = tree.rootFolderIds.map((id) => tree.folders[id]).filter((f) => !!f);
  return (
    <section class="section" aria-label="Folders">
      <div class="section-head">
        <h2 class="section-title">
          Folders
          {roots.length > 0 && <span class="section-count">{roots.length}</span>}
        </h2>
        <button type="button" class="btn has-icon" onClick={() => openCreateFolder(null)}>
          <Icon name="newFolder" size={20} />
          New folder
        </button>
      </div>
      <div class="grid">
        {roots.map((f) => (
          <FolderCard key={f.id} folder={f} state={{ tree, playlists }} />
        ))}
        <NewFolderCard parentId={null} />
      </div>
      <div class="shelf-sep" style={{ marginTop: '32px' }} />
    </section>
  );
}
