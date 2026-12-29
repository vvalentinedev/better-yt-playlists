/** "Automatic backups" setting. The background script does the work and owns the stored state. */
import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { AUTO_BACKUP_KEY, BACKUP_DIR, type AutoBackupMessage, type AutoBackupState } from '../../core/auto-backup';
import { browserStorage } from '../../core/browser-storage';
import { Switch } from './Switch';

const PERMISSION = { permissions: ['downloads' as const] };

export function AutoBackupSetting({ hasFolders }: { hasFolders: boolean }) {
  const [state, setState] = useState<AutoBackupState | null>(null);
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    browser.runtime.getPlatformInfo().then((p) => setSupported(p.os !== 'android'), () => {});
    browserStorage.get([AUTO_BACKUP_KEY]).then((r) => setState((r[AUTO_BACKUP_KEY] as AutoBackupState) ?? null));
    return browserStorage.onChanged((c) => {
      if (AUTO_BACKUP_KEY in c) setState((c[AUTO_BACKUP_KEY] as AutoBackupState) ?? null);
    });
  }, []);

  const send = async (action: AutoBackupMessage['action']) => {
    setBusy(true);
    try {
      const msg: AutoBackupMessage = { type: 'btyp:auto-backup', action };
      if (!(await browser.runtime.sendMessage(msg))) throw new Error();
    } catch {
      setNote('Something went wrong. Reload this page and try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (on: boolean) => {
    setNote('');
    if (!on) {
      await send('disable');
      await browser.permissions.remove(PERMISSION).catch(() => {});
      return;
    }
    // Must be the first call after the click: browsers only show the prompt for a user action.
    const granted = await browser.permissions.request(PERMISSION).catch(() => false);
    if (granted) await send('enable');
    else setNote('Automatic backups need permission to save files in your Downloads folder.');
  };

  if (!supported) return null;
  const on = state?.enabled === true;
  return (
    <div class="setting auto-backup">
      <div class="text">
        <b>Automatic backups</b>
        <span class="hint">
          Saves a copy of your folders in “{BACKUP_DIR}” inside your Downloads folder within about 10 minutes of a
          change, one file per day. The files stay on this computer even if you uninstall the extension; use Import backup to
          restore them.{!on && ' Your browser will ask for permission to manage downloads.'}
        </span>
        {on && !state.lastError && (
          <span class="hint backup-state" role="status">
            {state.lastBackupAt
              ? `Last backup: ${new Date(state.lastBackupAt).toLocaleString()} (${state.lastFile})`
              : !hasFolders && 'The first backup is saved once you have a folder.'}
          </span>
        )}
        {on && state.lastError && (
          <span class="error-text" role="alert">
            The last backup failed. {state.lastError}
          </span>
        )}
        {note && (
          <span class="error-text" role="alert">
            {note}
          </span>
        )}
        {on && hasFolders && (
          <button class="btn small" disabled={busy} onClick={() => send('run')}>
            Back up now
          </button>
        )}
      </div>
      <Switch label="Automatic backups" on={on} onChange={toggle} />
    </div>
  );
}
