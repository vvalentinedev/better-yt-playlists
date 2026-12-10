/**
 * Light/dark theme detection for the UI we inject into YouTube.
 *
 * YouTube marks dark mode with a `dark` attribute on <html> (also when it follows the
 * device theme). When that attribute is missing (layout experiments, embedded pages),
 * we look at the page's actual background color, and finally at the OS preference.
 *
 * The result goes on every shadow host as `data-theme="light|dark"`, so ui.css can pick
 * a palette and `color-scheme` (native selects, checkboxes and scrollbars) to match.
 */
export type Theme = 'light' | 'dark';

const THEME_ATTR = 'data-theme';

/** Parse `rgb()`/`rgba()` into [r, g, b, a]; null for anything else. */
export function parseRgb(color: string): [number, number, number, number] | null {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(color.trim());
  if (!m) return null;
  let a = m[4] === undefined ? 1 : parseFloat(m[4]);
  if (m[4]?.endsWith('%')) a /= 100;
  return [Number(m[1]), Number(m[2]), Number(m[3]), a];
}

/** Relative luminance (0 black – 1 white) of an opaque-enough color, or null. */
export function luminance(color: string): number | null {
  const c = parseRgb(color);
  if (!c || c[3] < 0.5) return null;
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

export function detectTheme(doc: Document = document): Theme {
  const html = doc.documentElement;
  if (html.hasAttribute('dark')) return 'dark';
  // YouTube sets `dark` only in dark mode, so on its own pages a missing attribute means light,
  // but only once the app has booted (before that, nothing is decided yet).
  const app = doc.querySelector('ytd-app');
  const win = doc.defaultView;
  if (win) {
    for (const el of [app, doc.body, html]) {
      if (!el) continue;
      const l = luminance(win.getComputedStyle(el).backgroundColor);
      if (l !== null) return l < 0.4 ? 'dark' : 'light';
    }
    if (!app && win.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  }
  return 'light';
}

let current: Theme | null = null;
const hosts = new Set<HTMLElement>();
const listeners = new Set<(t: Theme) => void>();
let stopWatching: (() => void) | null = null;

export function currentTheme(): Theme {
  return (current ??= detectTheme());
}

/** Tag a shadow host with the current theme and keep it updated until it leaves the DOM. */
export function themeHost(host: HTMLElement) {
  host.setAttribute(THEME_ATTR, currentTheme());
  hosts.add(host);
}

export function untrackHost(host: HTMLElement) {
  hosts.delete(host);
}

export function onThemeChange(fn: (t: Theme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Re-detect and push the theme to every host; returns the theme. */
export function refreshTheme(doc: Document = document): Theme {
  const next = detectTheme(doc);
  const changed = next !== current;
  current = next;
  // Detached hosts stay tracked: YouTube re-parents popups, and destroy() untracks ours.
  for (const h of hosts) if (h.getAttribute(THEME_ATTR) !== next) h.setAttribute(THEME_ATTR, next);
  if (changed) for (const fn of listeners) fn(next);
  return next;
}

/**
 * Follow YouTube's theme: <html>'s `dark` attribute (flipped live when the user changes
 * Appearance), its style/class, and the OS preference (for "Use device theme").
 */
export function watchTheme(doc: Document = document): () => void {
  if (stopWatching) return stopWatching;
  refreshTheme(doc);
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      refreshTheme(doc);
    });
  };
  const mo = new MutationObserver(schedule);
  mo.observe(doc.documentElement, { attributes: true, attributeFilter: ['dark', 'class', 'style'] });
  // <body>/<ytd-app> appear later; their background is a secondary signal.
  const bodyMo = new MutationObserver(schedule);
  const observeBody = () => doc.body && bodyMo.observe(doc.body, { attributes: true, attributeFilter: ['class', 'style', 'dark'] });
  if (doc.body) observeBody();
  else doc.addEventListener('DOMContentLoaded', () => (observeBody(), schedule()), { once: true });
  const mql = doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
  mql?.addEventListener?.('change', schedule);
  // YouTube may restyle without touching observed attributes (e.g. after an SPA navigation).
  doc.addEventListener('yt-navigate-finish', schedule);
  stopWatching = () => {
    mo.disconnect();
    bodyMo.disconnect();
    mql?.removeEventListener?.('change', schedule);
    doc.removeEventListener('yt-navigate-finish', schedule);
    stopWatching = null;
  };
  return stopWatching;
}

/** Test helper. */
export function resetThemeForTests() {
  stopWatching?.();
  current = null;
  hosts.clear();
  listeners.clear();
}
