/** Content-script app controller: loads the store and drives the page adapters. */
import { browserStorage } from './core/browser-storage';
import { FolderStore } from './core/store';
import { log, setDebug } from './lib/log';
import { setStore } from './ui/app-state';
import { injectGlobalStyles } from './ui/mount';
import { watchTheme } from './ui/theme';
import { guard, type Adapter } from './youtube/adapters/types';
import { onRouteChange } from './youtube/navigation';
import { trackClicks } from './youtube/video-context';

export async function startApp(adapters: Adapter[]) {
  const store = await FolderStore.load(browserStorage);
  setStore(store);
  if (store.loadProblems.length) log.warn('repaired stored data:', store.loadProblems);
  setDebug(store.get().settings.debug);
  store.subscribe((s) => setDebug(s.settings.debug));

  injectGlobalStyles();
  watchTheme();
  trackClicks();
  const updates = adapters.map((a) => ({ a, update: guard(a.name, a.update.bind(a)) }));
  onRouteChange((route) => {
    for (const { update } of updates) update(route);
  });
  // Marks the page as handled (the e2e tests wait for it before interacting).
  document.documentElement.setAttribute('data-btyp-ready', '');
  log.debug('started', adapters.map((a) => a.name));
}
