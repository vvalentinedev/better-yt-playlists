import { browser } from 'wxt/browser';
import type { StorageArea } from './storage';

/** `browser.storage.local` as a StorageArea. */
export const browserStorage: StorageArea = {
  get: (keys) => browser.storage.local.get(keys) as Promise<Record<string, unknown>>,
  set: (items) => browser.storage.local.set(items),
  remove: (keys) => browser.storage.local.remove(keys),
  onChanged(listener) {
    const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'local') return;
      const out: Record<string, unknown> = {};
      for (const [k, c] of Object.entries(changes)) out[k] = c.newValue;
      listener(out);
    };
    browser.storage.onChanged.addListener(handler);
    return () => browser.storage.onChanged.removeListener(handler);
  },
};
