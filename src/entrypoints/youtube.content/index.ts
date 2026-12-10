import { defineContentScript } from 'wxt/utils/define-content-script';
import { startApp } from '../../app';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    startApp([]).catch((e) => console.error('[btyp] failed to start', e));
  },
});
