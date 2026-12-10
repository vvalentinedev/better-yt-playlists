/**
 * MAIN-world bridge (PLAN.md §3). Runs in the page's own JS context at document_start and
 * observes YouTube's internal API calls, read-only:
 *  - "Save video to…" dialog data: which video, which playlists (with IDs), saved state
 *  - playlist creation (to auto-assign "New playlist here" to a folder)
 *  - playlist edits (to keep "saved here" indicators fresh)
 * Findings are sent to the isolated-world content script as a CustomEvent whose detail is a
 * JSON string (strings cross the world boundary safely in both Chrome and Firefox).
 *
 * This script never modifies requests or responses.
 */
import { defineContentScript } from 'wxt/utils/define-content-script';
import {
  BRIDGE_EVENT,
  ENDPOINTS,
  parseAddToPlaylistResponse,
  parseCreatePlaylist,
  parseEditPlaylist,
  videoIdsFromRequest,
  type BridgeMessage,
} from '../youtube/innertube';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const w = window as typeof window & { __btypBridge?: boolean };
    if (w.__btypBridge) return;
    w.__btypBridge = true;

    const emit = (msg: BridgeMessage) =>
      document.dispatchEvent(new CustomEvent(BRIDGE_EVENT, { detail: JSON.stringify(msg) }));

    const watched = Object.values(ENDPOINTS);
    const parseJson = (s: unknown) => {
      if (typeof s !== 'string') return undefined;
      try {
        return JSON.parse(s);
      } catch {
        return undefined;
      }
    };

    function handle(url: string, reqBody: unknown, res: unknown) {
      try {
        if (url.includes(ENDPOINTS.getAddToPlaylist)) {
          emit({ type: 'add-to-playlist', videoIds: videoIdsFromRequest(reqBody), playlists: parseAddToPlaylistResponse(res) });
        } else if (url.includes(ENDPOINTS.createPlaylist)) {
          const playlist = parseCreatePlaylist(reqBody, res);
          if (playlist) emit({ type: 'playlist-created', playlist });
        } else if (url.includes(ENDPOINTS.editPlaylist)) {
          const edit = parseEditPlaylist(reqBody);
          if (edit) emit({ type: 'playlist-edited', edit });
        }
      } catch (e) {
        console.debug('[btyp bridge] parse failed', e);
      }
    }

    const origFetch = window.fetch;
    window.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>) {
      const [input, init] = args;
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (!watched.some((e) => url.includes(e))) return origFetch.apply(this, args);

      let bodyText: unknown = init?.body;
      if (bodyText === undefined && input instanceof Request) {
        try {
          bodyText = await input.clone().text();
        } catch {
          /* ignore */
        }
      }
      const res = await origFetch.apply(this, args);
      if (res.ok) {
        res
          .clone()
          .json()
          .then((json) => handle(url, parseJson(bodyText), json))
          .catch(() => {});
      }
      return res;
    } as typeof fetch;

    // Some InnerTube calls still go through XHR.
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest & { __btypUrl?: string }, ...args: unknown[]) {
      this.__btypUrl = String(args[1]);
      return (origOpen as (...a: unknown[]) => void).apply(this, args);
    } as typeof XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.send = function (this: XMLHttpRequest & { __btypUrl?: string }, body) {
      const url = this.__btypUrl ?? '';
      if (watched.some((e) => url.includes(e))) {
        this.addEventListener('load', () => {
          if (this.status >= 200 && this.status < 300) {
            const res = this.responseType === 'json' ? this.response : parseJson(this.responseText);
            handle(url, parseJson(body), res);
          }
        });
      }
      return origSend.call(this, body);
    };
  },
});
