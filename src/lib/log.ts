/** Tiny logger. Debug output is enabled by the "debug" setting (see app.ts). */
let debugEnabled = false;
export const setDebug = (on: boolean) => {
  debugEnabled = on;
};
export const log = {
  debug: (...args: unknown[]) => debugEnabled && console.debug('[btyp]', ...args),
  info: (...args: unknown[]) => console.info('[btyp]', ...args),
  warn: (...args: unknown[]) => console.warn('[btyp]', ...args),
  error: (...args: unknown[]) => console.error('[btyp]', ...args),
};
