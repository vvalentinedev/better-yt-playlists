/**
 * Watch / Shorts pages: refresh metadata of videos saved in folders, and mark videos that
 * turned out to be unavailable (PLAN.md §5.2, "Video metadata lifecycle").
 */
import { getStore } from '../../ui/app-state';
import type { Route } from '../navigation';
import { currentWatchMeta } from '../video-context';
import type { Adapter } from './types';

export class WatchPageAdapter implements Adapter {
  name = 'watch-page';
  private timers: ReturnType<typeof setTimeout>[] = [];

  update(route: Route) {
    this.stop();
    if (route.kind !== 'watch' || !route.videoId) return;
    const videoId = route.videoId;
    if (!getStore().get().videos[videoId]) return; // not saved in any folder
    // The title renders a moment after navigation; check twice.
    for (const delay of [2500, 6000]) {
      this.timers.push(
        setTimeout(() => {
          const m = currentWatchMeta(videoId);
          if (m.title || m.unavailable) getStore().refreshVideoMeta(videoId, { ...m, ...(m.title ? { unavailable: false } : {}) });
        }, delay),
      );
    }
  }

  stop() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
