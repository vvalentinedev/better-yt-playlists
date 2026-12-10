export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const d = (...args: A) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  d.cancel = () => clearTimeout(t);
  return d;
}

/** Normalize text for comparisons: collapse whitespace, trim. */
export const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "1:02:03" / "4:05" -> seconds. */
export function parseDuration(text: string | null | undefined): number | undefined {
  const t = norm(text);
  if (!/^\d+(:\d{1,2}){1,2}$/.test(t)) return undefined;
  return t.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function plural(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}

/** Extract a video ID from a YouTube URL or path (watch?v=, /shorts/, youtu.be/). */
export function videoIdFromUrl(href: string | null | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const u = new URL(href, 'https://www.youtube.com');
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/) ?? (u.hostname === 'youtu.be' ? u.pathname.match(/^\/([\w-]{11})/) : null);
    return m?.[1];
  } catch {
    return undefined;
  }
}

export function playlistIdFromUrl(href: string | null | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const list = new URL(href, 'https://www.youtube.com').searchParams.get('list');
    return list && /^[\w-]{2,64}$/.test(list) ? list : undefined;
  } catch {
    return undefined;
  }
}
