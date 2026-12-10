import { defineContentScript } from 'wxt/utils/define-content-script';
import { startApp } from '../../app';
import { PlaylistsPageAdapter } from '../../youtube/adapters/playlists-page';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    startApp([new PlaylistsPageAdapter()]).catch((e) => console.error('[btyp] failed to start', e));
  },
});
