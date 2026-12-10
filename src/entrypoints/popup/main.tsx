import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { allVideoIds } from '../../core/tree';
import { useAppState } from '../../ui/app-state';
import { bootExtPage } from '../../ui/ext-page';
import { FolderGlyph, Icon } from '../../ui/icons';
import { folderUrl } from '../../youtube/navigation';

const YT_ORIGINS = ['*://www.youtube.com/*'];

function openTab(path: string) {
  browser.tabs.create({ url: `https://www.youtube.com${path}` });
  window.close();
}

function Popup() {
  const tree = useAppState((s) => s.tree);
  const [hasAccess, setHasAccess] = useState(true);
  useEffect(() => {
    browser.permissions.contains({ origins: YT_ORIGINS }).then(setHasAccess, () => {});
  }, []);
  const folders = Object.keys(tree.folders).length;
  const playlists = Object.values(tree.folders).reduce((n, f) => n + f.playlistIds.length, 0);
  const videos = allVideoIds(tree).size;
  const roots = tree.rootFolderIds.map((id) => tree.folders[id]).filter((f) => !!f);
  return (
    <div class="popup">
      <div class="brand">
        <img src="/icons/48.png" alt="" />
        Better YT Playlists
      </div>
      {!hasAccess && (
        <div class="warn">
          <Icon name="warning" />
          <div>
            The extension can’t run on YouTube yet.
            <div class="buttons">
              <button
                class="btn filled small"
                onClick={() => browser.permissions.request({ origins: YT_ORIGINS }).then(setHasAccess)}
              >
                Allow on youtube.com
              </button>
            </div>
          </div>
        </div>
      )}
      <div class="stats">
        <div class="stat">
          <b>{folders}</b>
          <span>folders</span>
        </div>
        <div class="stat">
          <b>{playlists}</b>
          <span>playlists</span>
        </div>
        <div class="stat">
          <b>{videos}</b>
          <span>videos</span>
        </div>
      </div>
      {roots.length > 0 && (
        <div class="list">
          {roots.map((f) => (
            <button class="list-item" key={f.id} onClick={() => openTab(folderUrl(f.id))}>
              <FolderGlyph color={f.color} icon={f.icon} size={22} />
              <span class="name">{f.name}</span>
              <Icon name="chevronRight" size={20} />
            </button>
          ))}
        </div>
      )}
      {!roots.length && <p class="hint">No folders yet. Create one from your Playlists page or from YouTube’s Save button.</p>}
      <div class="row-actions">
        <button class="btn filled" onClick={() => openTab(folderUrl(null))}>
          Open my folders
        </button>
        <button class="btn" onClick={() => browser.runtime.openOptionsPage()}>
          <Icon name="settings" size={20} />
          Settings
        </button>
      </div>
    </div>
  );
}

bootExtPage(() => <Popup />);
