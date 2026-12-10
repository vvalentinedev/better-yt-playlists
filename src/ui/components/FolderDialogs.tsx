/** Folder dialogs shared by every page: create/edit, pick a folder, move, delete. */
import { useMemo, useState } from 'preact/hooks';
import { DEFAULT_FOLDER_COLOR, FOLDER_COLORS } from '../../core/colors';
import { MAX_DEPTH, type Folder, type FolderId, type FolderTree } from '../../core/model';
import * as T from '../../core/tree';
import { plural } from '../../lib/util';
import { getStore, useAppState } from '../app-state';
import { FolderGlyph, Icon } from '../icons';
import { openLayer, toast, toastError } from '../overlay';
import { Modal } from './Modal';

const QUICK_EMOJI = ['', '📚', '🔬', '🎵', '🎮', '🍳', '💼', '🧠', '🎬', '✈️', '⭐', '💡'];

export function ColorField({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const custom = !FOLDER_COLORS.includes(value as (typeof FOLDER_COLORS)[number]);
  return (
    <div class="swatches" role="radiogroup" aria-label="Folder color">
      {FOLDER_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          class="swatch"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          style={{ background: c }}
          onClick={() => onChange(c)}
        />
      ))}
      <label class="swatch" aria-checked={custom} title="Custom color" style={{ background: custom ? value : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)', position: 'relative', overflow: 'hidden' }}>
        <input
          type="color"
          value={value}
          aria-label="Custom color"
          onInput={(e) => onChange((e.target as HTMLInputElement).value)}
          style={{ opacity: 0, position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }}
        />
      </label>
    </div>
  );
}

export function EmojiField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div class="swatches">
      {QUICK_EMOJI.map((e) => (
        <button
          type="button"
          key={e || 'none'}
          class="icon-btn sm"
          aria-pressed={value === e}
          title={e ? e : 'No icon'}
          style={value === e ? { background: 'var(--b-chip)', outline: '2px solid var(--b-text)' } : undefined}
          onClick={() => onChange(e)}
        >
          {e ? <span class="emoji">{e}</span> : <Icon name="folderFilled" size={20} />}
        </button>
      ))}
      <input
        class="input"
        style={{ width: '64px', textAlign: 'center' }}
        maxLength={4}
        placeholder="…"
        aria-label="Custom emoji"
        value={QUICK_EMOJI.includes(value) ? '' : value}
        onInput={(e) => onChange((e.target as HTMLInputElement).value.trim())}
      />
    </div>
  );
}

/** Indented folder list for choosing a folder. `null` = top level. */
export function FolderTreePicker(props: {
  tree: FolderTree;
  selected: FolderId | null | undefined;
  onSelect: (id: FolderId | null) => void;
  isDisabled?: (id: FolderId | null) => boolean;
  rootLabel?: string;
}) {
  const rows = useMemo(() => T.flatten(props.tree), [props.tree]);
  return (
    <div class="tree" role="listbox" aria-label="Folders">
      {props.rootLabel && (
        <button
          type="button"
          class="tree-row"
          role="option"
          aria-selected={props.selected === null}
          disabled={props.isDisabled?.(null)}
          onClick={() => props.onSelect(null)}
        >
          <Icon name="home" size={20} />
          <span class="name">{props.rootLabel}</span>
        </button>
      )}
      {rows.map(({ folder, depth }) => (
        <button
          type="button"
          key={folder.id}
          class="tree-row"
          role="option"
          aria-selected={props.selected === folder.id}
          disabled={props.isDisabled?.(folder.id)}
          style={{ paddingLeft: `${12 + (depth - 1) * 20}px` }}
          onClick={() => props.onSelect(folder.id)}
        >
          <FolderGlyph color={folder.color} icon={folder.icon} size={20} />
          <span class="name">{folder.name}</span>
        </button>
      ))}
      {!rows.length && !props.rootLabel && <div class="hint" style={{ padding: '8px 12px' }}>No folders yet.</div>}
    </div>
  );
}

// ───────────────────────────── create / edit ─────────────────────────────

function FolderEditor(props: { folder?: Folder; parentId?: FolderId | null; close: () => void; onCreated?: (f: Folder) => void }) {
  const tree = useAppState((s) => s.tree);
  const editing = !!props.folder;
  const [name, setName] = useState(props.folder?.name ?? '');
  const [color, setColor] = useState(props.folder?.color ?? DEFAULT_FOLDER_COLOR);
  const [icon, setIcon] = useState(props.folder?.icon ?? '');
  const [parentId, setParentId] = useState<FolderId | null>(props.folder?.parentId ?? props.parentId ?? null);
  const [error, setError] = useState('');

  const submit = () => {
    try {
      const store = getStore();
      if (editing) {
        const f = props.folder!;
        store.updateFolder(f.id, { name, color, icon: icon || null });
        if (parentId !== f.parentId) store.moveFolder(f.id, parentId);
        toast('Folder updated');
      } else {
        const { result, undo } = store.createFolder({ name, color, ...(icon ? { icon } : {}), parentId });
        toast(`Created “${result.name}”`, { undo });
        props.onCreated?.(result);
      }
      props.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Modal
      title={editing ? 'Edit folder' : 'New folder'}
      onClose={props.close}
      onSubmit={submit}
      footer={
        <>
          <button type="button" class="btn text" onClick={props.close}>
            Cancel
          </button>
          <button type="submit" class="btn filled" disabled={!name.trim()}>
            {editing ? 'Save' : 'Create'}
          </button>
        </>
      }
    >
      <div class="field">
        <label for="btyp-name">Name</label>
        <input
          id="btyp-name"
          class="input"
          autofocus
          maxLength={T.MAX_NAME_LENGTH}
          value={name}
          placeholder="e.g. Science"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
      </div>
      <div class="field">
        <span class="label">Color</span>
        <ColorField value={color} onChange={setColor} />
      </div>
      <div class="field">
        <span class="label">Icon</span>
        <EmojiField value={icon} onChange={setIcon} />
      </div>
      <div class="field">
        <span class="label">Location</span>
        <FolderTreePicker
          tree={tree}
          selected={parentId}
          onSelect={setParentId}
          rootLabel="Top level"
          isDisabled={(id) =>
            editing
              ? id !== props.folder!.parentId && !T.canMoveFolder(tree, props.folder!.id, id)
              : !T.canCreateIn(tree, id)
          }
        />
        <span class="hint">Folders can be nested up to {MAX_DEPTH} levels deep.</span>
      </div>
      {error && <div class="error-text">{error}</div>}
    </Modal>
  );
}

export function openCreateFolder(parentId: FolderId | null = null, onCreated?: (f: Folder) => void) {
  openLayer((close) => <FolderEditor parentId={parentId} close={close} {...(onCreated ? { onCreated } : {})} />);
}

export function openEditFolder(folderId: FolderId) {
  const folder = getStore().get().tree.folders[folderId];
  if (!folder) return;
  openLayer((close) => <FolderEditor folder={folder} close={close} />);
}

// ───────────────────────────── pick a folder ─────────────────────────────

function PickFolder(props: {
  title: string;
  confirmLabel: string;
  initial?: FolderId | null;
  rootLabel?: string;
  isDisabled?: (tree: FolderTree, id: FolderId | null) => boolean;
  close: () => void;
  resolve: (id: FolderId | null | undefined) => void;
}) {
  const tree = useAppState((s) => s.tree);
  const [sel, setSel] = useState<FolderId | null | undefined>(props.initial);
  const done = (v: FolderId | null | undefined) => {
    props.resolve(v);
    props.close();
  };
  return (
    <Modal
      title={props.title}
      onClose={() => done(undefined)}
      onSubmit={() => sel !== undefined && done(sel)}
      footer={
        <>
          <button type="button" class="btn has-icon" style={{ marginRight: 'auto' }} onClick={() => openCreateFolder(typeof sel === 'string' ? sel : null, (f) => setSel(f.id))}>
            <Icon name="newFolder" size={20} />
            New folder
          </button>
          <button type="button" class="btn text" onClick={() => done(undefined)}>
            Cancel
          </button>
          <button type="submit" class="btn filled" disabled={sel === undefined || !!props.isDisabled?.(tree, sel)}>
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <FolderTreePicker
        tree={tree}
        selected={sel}
        onSelect={setSel}
        {...(props.rootLabel ? { rootLabel: props.rootLabel } : {})}
        isDisabled={(id) => !!props.isDisabled?.(tree, id)}
      />
    </Modal>
  );
}

/** Resolves with the chosen folder, `null` for the root option, or undefined if cancelled. */
export function pickFolder(opts: Omit<Parameters<typeof PickFolder>[0], 'close' | 'resolve'>): Promise<FolderId | null | undefined> {
  return new Promise((resolve) => openLayer((close) => <PickFolder {...opts} close={close} resolve={resolve} />));
}

export async function moveFolderDialog(folderId: FolderId) {
  const store = getStore();
  const folder = store.get().tree.folders[folderId];
  if (!folder) return;
  const target = await pickFolder({
    title: `Move “${folder.name}” to…`,
    confirmLabel: 'Move',
    initial: folder.parentId,
    rootLabel: 'Top level',
    isDisabled: (tree, id) => id === folder.parentId || !T.canMoveFolder(tree, folderId, id),
  });
  if (target === undefined) return;
  try {
    const { undo } = store.moveFolder(folderId, target);
    const dest = target ? store.get().tree.folders[target]?.name : 'top level';
    toast(`Moved to ${dest}`, { undo });
  } catch (e) {
    toastError(e);
  }
}

/** Ask for a folder and put the playlist there. */
export async function movePlaylistDialog(playlistId: string, title: string) {
  const store = getStore();
  const current = T.folderOfPlaylist(store.get().tree, playlistId);
  const target = await pickFolder({
    title: `Move “${title}” to…`,
    confirmLabel: 'Move',
    initial: current,
    rootLabel: 'No folder (Unsorted)',
    isDisabled: (_t, id) => id === current,
  });
  if (target === undefined) return;
  const { undo } = store.assignPlaylist(playlistId, target);
  toast(target ? `Moved to ${store.get().tree.folders[target]?.name}` : 'Removed from folder', { undo });
}

// ───────────────────────────── delete ─────────────────────────────

function DeleteFolder({ folder, close }: { folder: Folder; close: () => void }) {
  const tree = useAppState((s) => s.tree);
  const deep = T.deepCountsFor(tree, folder.id);
  const empty = !deep.folders && !deep.playlists && !deep.videos;
  const [mode, setMode] = useState<T.DeleteMode>('moveContentsUp');
  const parentName = folder.parentId ? tree.folders[folder.parentId]?.name : null;
  const direct = T.countsFor(tree, folder.id);

  const submit = () => {
    try {
      const { undo } = getStore().deleteFolder(folder.id, empty ? 'recursive' : mode);
      toast(`Deleted “${folder.name}”`, { undo });
      close();
    } catch (e) {
      toastError(e);
    }
  };

  const summary = [
    deep.folders && plural(deep.folders, 'subfolder'),
    deep.playlists && plural(deep.playlists, 'playlist'),
    deep.videos && plural(deep.videos, 'saved video'),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Modal
      title={`Delete “${folder.name}”?`}
      onClose={close}
      onSubmit={submit}
      footer={
        <>
          <button type="button" class="btn text" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="btn danger">
            Delete
          </button>
        </>
      }
    >
      {empty ? (
        <p>This folder is empty.</p>
      ) : (
        <>
          <p style={{ marginTop: 0 }}>It contains {summary}.</p>
          <label class="check" style={{ alignItems: 'flex-start', marginBottom: '12px' }}>
            <input type="radio" name="mode" checked={mode === 'moveContentsUp'} onChange={() => setMode('moveContentsUp')} />
            <span>
              Move its contents to {parentName ? `“${parentName}”` : 'the top level'}
              {!folder.parentId && direct.videos > 0 && (
                <span class="hint" style={{ display: 'block' }}>
                  Playlists become unsorted. The {plural(direct.videos, 'video')} saved directly in it will be removed, because videos
                  can only be saved inside folders.
                </span>
              )}
            </span>
          </label>
          <label class="check" style={{ alignItems: 'flex-start' }}>
            <input type="radio" name="mode" checked={mode === 'recursive'} onChange={() => setMode('recursive')} />
            <span>
              Delete it and everything inside
              <span class="hint" style={{ display: 'block' }}>
                Playlists become unsorted; saved videos are removed from these folders.
              </span>
            </span>
          </label>
        </>
      )}
      <p class="hint">Nothing is deleted from YouTube. You can undo this right after.</p>
    </Modal>
  );
}

export function openDeleteFolder(folderId: FolderId) {
  const folder = getStore().get().tree.folders[folderId];
  if (!folder) return;
  openLayer((close) => <DeleteFolder folder={folder} close={close} />);
}
