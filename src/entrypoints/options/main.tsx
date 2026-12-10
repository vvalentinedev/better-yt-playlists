import { useRef, useState } from 'preact/hooks';
import type { Settings } from '../../core/model';
import { allVideoIds } from '../../core/tree';
import { getStore, useAppState } from '../../ui/app-state';
import { bootExtPage } from '../../ui/ext-page';
import { plural } from '../../lib/util';

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button class="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

function Options() {
  const settings = useAppState((s) => s.settings);
  const tree = useAppState((s) => s.tree);
  const [status, setStatus] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReset, setConfirmReset] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const store = getStore();
  const set = (patch: Partial<Settings>) => store.updateSettings(patch);

  const exportData = () => {
    const blob = new Blob([JSON.stringify(store.exportBackup(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `better-yt-playlists-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setStatus('Backup downloaded.');
  };

  const importData = async (f: File) => {
    try {
      const { result } = store.importBackup(await f.text(), importMode);
      await store.flush();
      setStatus(
        `Imported (${importMode}). ${result.problems.length ? `${plural(result.problems.length, 'problem')} fixed while importing.` : ''}`,
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div class="options">
      <h1>
        <img src="/icons/48.png" alt="" />
        Better YT Playlists
      </h1>

      <section class="card-box">
        <h2>Settings</h2>
        <div class="setting">
          <div class="text">
            <b>Hide playlists that are in a folder</b>
            <span class="hint">On your Playlists page, show only playlists that aren’t in a folder yet.</span>
          </div>
          <Switch label="Hide foldered playlists" on={settings.hideFolderedPlaylistsInGrid} onChange={(v) => set({ hideFolderedPlaylistsInGrid: v })} />
        </div>
        <div class="setting">
          <div class="text">
            <b>Playlists without a folder go first</b>
            <span class="hint">In the “Save video to…” dialog. Off: they go below your folders.</span>
          </div>
          <Switch label="Unsorted first" on={settings.unsortedPosition === 'top'} onChange={(v) => set({ unsortedPosition: v ? 'top' : 'bottom' })} />
        </div>
        <div class="setting">
          <div class="text">
            <b>Debug logging</b>
            <span class="hint">Log details to the browser console on YouTube (useful for bug reports).</span>
          </div>
          <Switch label="Debug logging" on={settings.debug} onChange={(v) => set({ debug: v })} />
        </div>
      </section>

      <section class="card-box">
        <h2>Your data</h2>
        <p class="hint">
          {plural(Object.keys(tree.folders).length, 'folder')} and {plural(allVideoIds(tree).size, 'saved video')}, stored only in this
          browser. Export a backup now and then: uninstalling the extension deletes its data.
        </p>
        <div class="buttons">
          <button class="btn filled" onClick={exportData}>
            Export backup
          </button>
          <button class="btn" onClick={() => file.current?.click()}>
            Import backup…
          </button>
          <select class="input" style={{ width: 'auto' }} value={importMode} onChange={(e) => setImportMode((e.target as HTMLSelectElement).value as 'merge' | 'replace')} aria-label="Import mode">
            <option value="merge">Merge with current data</option>
            <option value="replace">Replace current data</option>
          </select>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f) importData(f);
              (e.target as HTMLInputElement).value = '';
            }}
          />
        </div>
        <div class="buttons" style={{ marginTop: '16px' }}>
          {!confirmReset ? (
            <button class="btn" onClick={() => setConfirmReset(true)}>
              Delete all data…
            </button>
          ) : (
            <>
              <span style={{ alignSelf: 'center' }}>Delete every folder and saved video?</span>
              <button
                class="btn danger"
                onClick={async () => {
                  store.resetAll();
                  await store.flush();
                  setConfirmReset(false);
                  setStatus('All data deleted.');
                }}
              >
                Delete
              </button>
              <button class="btn text" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </>
          )}
        </div>
        {status && (
          <div class="status" role="status">
            {status}
          </div>
        )}
      </section>

      <p class="hint">Nothing ever leaves your browser. Nothing on YouTube is changed by folders.</p>
    </div>
  );
}

bootExtPage(() => <Options />);
