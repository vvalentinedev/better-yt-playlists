/**
 * Schema migrations. Each entry upgrades raw stored data from version N to N+1.
 * They work on raw key/value data (before validation), keyed by storage key.
 *
 * To add a migration: bump SCHEMA_VERSION in model.ts and add `[oldVersion]: (data) => {...}`.
 */
import { SCHEMA_VERSION } from '../model';

export type RawData = Record<string, unknown>;
export type Migration = (data: RawData) => RawData;

export const migrations: Record<number, Migration> = {
  // v1 is the baseline. Example for the future:
  // 1: (data) => ({ ...data, 'btyp:settings': { ...(data['btyp:settings'] as object), newFlag: true } }),
};

/** Upgrade `data` from `fromVersion` to the current SCHEMA_VERSION. */
export function migrate(data: RawData, fromVersion: number, table = migrations, target = SCHEMA_VERSION): RawData {
  if (fromVersion > target) {
    throw new Error(
      `Stored data is from a newer version of the extension (schema ${fromVersion} > ${target}). Update the extension.`,
    );
  }
  let out = data;
  for (let v = fromVersion; v < target; v++) {
    const m = table[v];
    if (!m) throw new Error(`Missing migration from schema ${v}`);
    out = m(out);
  }
  return out;
}
