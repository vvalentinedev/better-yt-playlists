/** SPA routing helpers (PLAN.md §3.1). */
import { log } from '../lib/log';

export const PLAYLISTS_PATH = '/feed/playlists';
const FOLDER_HASH = /^#btyp-folder=([\w-]+)$/;

export type Route =
  | { kind: 'playlists'; folderId: string | null }
  | { kind: 'watch'; videoId: string | null }
  | { kind: 'other' };

export function currentRoute(loc: Pick<Location, 'pathname' | 'hash' | 'search'> = location): Route {
  if (loc.pathname === PLAYLISTS_PATH) {
    const m = loc.hash.match(FOLDER_HASH);
    return { kind: 'playlists', folderId: m?.[1] ?? null };
  }
  if (loc.pathname === '/watch') return { kind: 'watch', videoId: new URLSearchParams(loc.search).get('v') };
  if (loc.pathname.startsWith('/shorts/')) return { kind: 'watch', videoId: loc.pathname.split('/')[2] ?? null };
  return { kind: 'other' };
}

export const folderUrl = (folderId: string | null) =>
  folderId ? `${PLAYLISTS_PATH}#btyp-folder=${folderId}` : PLAYLISTS_PATH;

/** Open a folder view (or the folder list with null). Stays in the SPA when possible. */
export function openFolder(folderId: string | null) {
  if (location.pathname === PLAYLISTS_PATH) {
    const hash = folderId ? `#btyp-folder=${folderId}` : '';
    if (location.hash !== hash) {
      history.pushState(history.state, '', PLAYLISTS_PATH + location.search + hash);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
    window.scrollTo({ top: 0 });
  } else {
    location.assign(folderUrl(folderId));
  }
}

/** Calls `cb` whenever the URL changes (YouTube navigation, back/forward, hash). */
export function onRouteChange(cb: (route: Route) => void): () => void {
  let last = '';
  const fire = () => {
    const href = location.href;
    if (href === last) return;
    last = href;
    const route = currentRoute();
    log.debug('route', route);
    cb(route);
  };
  const events: [EventTarget, string][] = [
    [document, 'yt-navigate-finish'],
    [window, 'popstate'],
    [window, 'hashchange'],
  ];
  for (const [t, e] of events) t.addEventListener(e, fire);
  // yt-navigate-finish can be missed if we load late; also poll cheaply as a safety net.
  const timer = setInterval(fire, 1000);
  fire();
  return () => {
    for (const [t, e] of events) t.removeEventListener(e, fire);
    clearInterval(timer);
  };
}
