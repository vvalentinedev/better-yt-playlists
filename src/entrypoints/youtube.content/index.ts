import { defineContentScript } from 'wxt/utils/define-content-script';
import { startApp } from '../../app';
import { PlaylistMenuAdapter } from '../../youtube/adapters/playlist-menu';
import { PlaylistsPageAdapter } from '../../youtube/adapters/playlists-page';
import { SaveDialogAdapter } from '../../youtube/adapters/save-dialog';
import { WatchPageAdapter } from '../../youtube/adapters/watch-page';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    startApp([new PlaylistsPageAdapter(), new PlaylistMenuAdapter(), new WatchPageAdapter(), new SaveDialogAdapter()]).catch((e) => console.error('[btyp] failed to start', e));
  },
});
