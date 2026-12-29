/**
 * Background script: only does something for users who turned on automatic backups
 * (Settings → Your data). See core/auto-backup.ts for the rules.
 */
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { AutoBackup, type AutoBackupMessage } from '../core/auto-backup';
import { browserStorage } from '../core/browser-storage';
import { STORAGE_KEYS } from '../core/model';

const ALARM = 'btyp-auto-backup';
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** Save a file below the download folder, replacing one with the same name. */
async function saveFile(filename: string, json: string): Promise<string> {
  // Optional permission: the API is missing until it's granted (and if it's revoked later).
  const { downloads } = browser;
  if (!downloads) throw new Error('The browser no longer allows the extension to save files. Turn automatic backups off and on again.');
  // Chrome's service worker can't create blob: URLs; Firefox refuses to download data: URLs.
  const blobUrl = typeof URL.createObjectURL === 'function';
  const url = blobUrl
    ? URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    : `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;

  let onChanged: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const id = await downloads.download({ url, filename, conflictAction: 'overwrite', saveAs: false });
    return await new Promise<string>((resolve, reject) => {
      const check = async () => {
        const [item] = await downloads.search({ id });
        if (item?.state === 'complete') resolve(item.filename);
        else if (item?.state === 'interrupted') reject(new Error(`The browser couldn't save the file (${item.error ?? 'interrupted'}).`));
      };
      onChanged = () => void check().catch(reject);
      downloads.onChanged.addListener(onChanged);
      timer = setTimeout(() => reject(new Error('The browser took too long to save the file.')), DOWNLOAD_TIMEOUT_MS);
      onChanged(); // it may have finished already
    });
  } finally {
    clearTimeout(timer);
    if (onChanged) downloads.onChanged.removeListener(onChanged);
    if (blobUrl) URL.revokeObjectURL(url);
  }
}

export default defineBackground(() => {
  const backup = new AutoBackup(browserStorage, saveFile);
  const fail = (e: unknown) => console.error('[btyp] automatic backup failed', e);

  const schedule = async () => {
    const when = await backup.nextRunAt();
    // Keep a pending alarm: more changes must not push the backup further away.
    if (when !== null && !(await browser.alarms.get(ALARM))) await browser.alarms.create(ALARM, { when });
  };

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && STORAGE_KEYS.tree in changes) schedule().catch(fail);
  });
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) backup.run().then(schedule).catch(fail);
  });
  // Alarms may not survive a browser restart; this also retries a backup that failed.
  browser.runtime.onStartup.addListener(() => {
    backup.run().then(schedule).catch(fail);
  });
  browser.runtime.onMessage.addListener((msg: AutoBackupMessage, _sender, sendResponse) => {
    if (msg?.type !== 'btyp:auto-backup') return;
    const job = msg.action === 'enable' ? backup.enable() : msg.action === 'disable' ? backup.disable() : backup.run(true);
    if (msg.action === 'disable') browser.alarms.clear(ALARM).catch(fail);
    job.then(schedule).catch(fail);
    job.then(sendResponse, (e) => {
      fail(e);
      sendResponse(null);
    });
    return true; // answers asynchronously
  });
});
