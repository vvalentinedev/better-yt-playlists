/** Rows we inject into YouTube's "Save video to…" dialog (PLAN.md §4.1). */
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_FOLDER_COLOR, FOLDER_COLORS } from '../../core/colors';
import type { Folder, FolderId } from '../../core/model';
import * as T from '../../core/tree';
import { getStore, useAppState } from '../app-state';
import { FolderGlyph, Icon } from '../icons';
import { toast, toastError } from '../overlay';

export interface HeaderRowProps {
  folderId: FolderId;
  depth: number;
  expanded: boolean;
  /** Something inside is saved (shown as a dot while collapsed). */
  hasSaved: boolean;
  videoId: string | undefined;
  onToggle: (expanded: boolean) => void;
  onSaveToggle: (folder: Folder, save: boolean) => void;
  onNewSubfolder: (folderId: FolderId) => void;
  onNewPlaylistHere: (folderId: FolderId) => void;
}

const indent = (depth: number) => `${Math.min(depth, 6) * 16}px`;

export function FolderHeaderRow(p: HeaderRowProps) {
  const tree = useAppState((s) => s.tree);
  const [menu, setMenu] = useState(false);
  const folder = tree.folders[p.folderId];
  if (!folder) return null;
  const checked = !!p.videoId && folder.videos.some((v) => v.videoId === p.videoId);
  const total = folder.playlistIds.length + folder.videos.length + folder.childFolderIds.length;
  return (
    <div style={{ '--indent': indent(p.depth) }}>
      <div
        class="row"
        role="treeitem"
        aria-level={p.depth + 1}
        aria-expanded={p.expanded}
        tabIndex={0}
        onClick={() => p.onToggle(!p.expanded)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && !p.expanded) p.onToggle(true);
          else if (e.key === 'ArrowLeft' && p.expanded) p.onToggle(false);
          else if (e.key === 'Enter') p.onToggle(!p.expanded);
          else return;
          e.preventDefault();
        }}
      >
        <Icon name="chevronRight" class="chev" />
        <FolderGlyph color={folder.color} icon={folder.icon} size={22} />
        <span class="name" title={folder.name}>
          {folder.name}
        </span>
        {!p.expanded && p.hasSaved && <span class="dot" title="Saved somewhere in this folder" />}
        {!p.expanded && <span class="count">{total}</span>}
        <button
          type="button"
          class="cb-btn add-btn"
          aria-label={`Add to ${folder.name}`}
          aria-expanded={menu}
          onClick={(e) => {
            e.stopPropagation();
            setMenu(!menu);
          }}
        >
          <Icon name="add" size={20} />
        </button>
        <button
          type="button"
          class="cb-btn"
          role="checkbox"
          aria-checked={checked}
          aria-label={`Save video directly in ${folder.name}`}
          title={p.videoId ? (checked ? `Saved in “${folder.name}”` : `Save in “${folder.name}”`) : 'Couldn’t identify this video'}
          disabled={!p.videoId}
          onClick={(e) => {
            e.stopPropagation();
            p.onSaveToggle(folder, !checked);
          }}
        >
          <span class={`cb${checked ? ' on' : ''}`}>{checked && <Icon name="check" />}</span>
        </button>
      </div>
      {menu && (
        <div class="sub-actions">
          <button
            type="button"
            class="btn small has-icon"
            disabled={!T.canCreateIn(tree, folder.id)}
            onClick={() => {
              setMenu(false);
              p.onNewSubfolder(folder.id);
            }}
          >
            <Icon name="newFolder" size={18} />
            New subfolder
          </button>
          <button
            type="button"
            class="btn small has-icon"
            onClick={() => {
              setMenu(false);
              p.onNewPlaylistHere(folder.id);
            }}
          >
            <Icon name="playlist" size={18} />
            New playlist here
          </button>
        </div>
      )}
    </div>
  );
}

export function UnsortedLabel() {
  return <div class="group-label">Not in a folder</div>;
}

export interface SectionRowProps {
  expanded: boolean;
  folderCount: number;
  /** The video is saved somewhere among the folders (shown as a dot while folded). */
  hasSaved: boolean;
  anyFolderExpanded: boolean;
  onToggle: (expanded: boolean) => void;
  onSetAll: (expand: boolean) => void;
  onNewFolder: () => void;
}

/**
 * "Folders" row, always at the top of the folder section (and of the dialog when there are no
 * folders yet). It folds the whole folder tree into this one line, so a long list of folders
 * doesn't push the regular playlists out of reach; while open it offers collapse/expand all.
 * Its "New folder" button opens the inline form right below it.
 */
export function FoldersSectionRow(p: SectionRowProps) {
  const newFolder = (
    <button
      type="button"
      class="btn text small has-icon"
      onClick={(e) => {
        e.stopPropagation();
        p.onNewFolder();
      }}
    >
      <Icon name="newFolder" size={18} />
      New folder
    </button>
  );
  if (!p.folderCount) {
    return (
      <div class="row section-row empty">
        <span class="name">Folders</span>
        <span class="hint">Group your playlists</span>
        {newFolder}
      </div>
    );
  }
  return (
    <div
      class="row section-row"
      role="treeitem"
      aria-level={1}
      aria-expanded={p.expanded}
      tabIndex={0}
      onClick={() => p.onToggle(!p.expanded)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && !p.expanded) p.onToggle(true);
        else if (e.key === 'ArrowLeft' && p.expanded) p.onToggle(false);
        else if (e.key === 'Enter') p.onToggle(!p.expanded);
        else return;
        e.preventDefault();
      }}
    >
      <Icon name="chevronRight" class="chev" />
      <span class="name">Folders</span>
      {!p.expanded && p.hasSaved && <span class="dot" title="Saved somewhere in your folders" />}
      {!p.expanded && <span class="count">{p.folderCount}</span>}
      {p.expanded && (
        <button
          type="button"
          class="btn text small has-icon"
          title={p.anyFolderExpanded ? 'Collapse every folder' : 'Expand every folder'}
          onClick={(e) => {
            e.stopPropagation();
            p.onSetAll(!p.anyFolderExpanded);
          }}
        >
          <Icon name={p.anyFolderExpanded ? 'unfoldLess' : 'unfoldMore'} size={18} />
          {p.anyFolderExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      )}
      {newFolder}
    </div>
  );
}

export interface FooterRequest {
  parentId: FolderId | null;
  nonce: number;
}

/** Inline "New folder" form, shown below the "Folders" row when asked for (`request`). */
export function DialogFooter({ videoId, request, onCreated }: { videoId: string | undefined; request: FooterRequest | null; onCreated: (f: Folder, saved: boolean) => void }) {
  const tree = useAppState((s) => s.tree);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(DEFAULT_FOLDER_COLOR);
  const [parentId, setParentId] = useState<FolderId | null>(null);
  const [saveHere, setSaveHere] = useState(true);
  const input = useRef<HTMLInputElement>(null);

  const start = (parent: FolderId | null) => {
    setOpen(true);
    setName('');
    setParentId(parent && tree.folders[parent] ? parent : null);
    setSaveHere(!!videoId);
    setTimeout(() => {
      input.current?.focus();
      input.current?.scrollIntoView({ block: 'nearest' });
    }, 0);
  };
  useEffect(() => {
    if (request) start(request.parentId);
  }, [request?.nonce]);

  const submit = () => {
    try {
      const store = getStore();
      const { result } = store.createFolder({ name, color, parentId });
      store.setLastParent(parentId);
      onCreated(result, saveHere && !!videoId);
      setOpen(false);
    } catch (e) {
      toastError(e);
    }
  };

  if (!open) return null;
  const rows = T.flatten(tree);
  return (
    <form
      class="footer new-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <input
        ref={input}
        class="input"
        placeholder="Folder name"
        aria-label="Folder name"
        maxLength={T.MAX_NAME_LENGTH}
        value={name}
        onInput={(e) => setName((e.target as HTMLInputElement).value)}
      />
      <select class="input" aria-label="Location" value={parentId ?? ''} onChange={(e) => setParentId((e.target as HTMLSelectElement).value || null)}>
        <option value="">Top level</option>
        {rows.map(({ folder, depth }) => (
          <option key={folder.id} value={folder.id} disabled={!T.canCreateIn(tree, folder.id)}>
            {'   '.repeat(depth)}
            {folder.name}
          </option>
        ))}
      </select>
      <div class="swatches" role="radiogroup" aria-label="Color">
        {FOLDER_COLORS.slice(0, 8).map((c) => (
          <button type="button" key={c} class="swatch" role="radio" aria-checked={color === c} aria-label={c} style={{ background: c }} onClick={() => setColor(c)} />
        ))}
      </div>
      <label class="check">
        <input type="checkbox" checked={saveHere} disabled={!videoId} onChange={(e) => setSaveHere((e.target as HTMLInputElement).checked)} />
        Save video here
      </label>
      <div class="actions">
        <button type="button" class="btn text small" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" class="btn filled small" disabled={!name.trim()}>
          Create
        </button>
      </div>
    </form>
  );
}

export function savedToast(folder: Folder, saved: boolean, undo: () => Promise<void>) {
  toast(saved ? `Saved to “${folder.name}”` : `Removed from “${folder.name}”`, { undo });
}
