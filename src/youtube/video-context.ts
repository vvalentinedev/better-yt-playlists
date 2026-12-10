/**
 * "Which video is this Save dialog for, and what is it called?" (PLAN.md §3.3)
 * - The video ID comes from the bridge (the dialog's own request), falling back to the last
 *   clicked tile and then to the current watch page.
 * - Metadata comes from the clicked tile or the watch page DOM, then from YouTube's oEmbed
 *   endpoint (same origin) for anything missing.
 */
import type { VideoMeta } from '../core/model';
import { log } from '../lib/log';
import { norm, parseDuration, videoIdFromUrl } from '../lib/util';
import * as S from './selectors';

export type CapturedMeta = Omit<VideoMeta, 'capturedAt'>;

interface Clicked {
  videoId: string;
  meta: Partial<CapturedMeta>;
  at: number;
}

let lastClicked: Clicked | null = null;

function metaFromTile(tile: Element): Clicked | null {
  const links = [...tile.querySelectorAll<HTMLAnchorElement>('a[href]')];
  const videoId = links.map((a) => videoIdFromUrl(a.getAttribute('href'))).find(Boolean);
  if (!videoId) return null;
  const titleEl = S.q(tile, S.TILE_TITLE);
  const title = norm(titleEl?.getAttribute('title') || titleEl?.textContent);
  const channelName = norm(S.q(tile, S.TILE_CHANNEL)?.textContent);
  const durationSeconds = parseDuration(S.q(tile, S.TILE_DURATION)?.textContent);
  return {
    videoId,
    meta: {
      ...(title ? { title } : {}),
      ...(channelName ? { channelName } : {}),
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    },
    at: Date.now(),
  };
}

/** Start remembering which video tile the user last interacted with. */
export function trackClicks() {
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element | null;
      const tile = target?.closest?.(S.VIDEO_TILES);
      if (!tile) return;
      const c = metaFromTile(tile);
      if (c) lastClicked = c;
    },
    true,
  );
}

function metaFromWatchPage(videoId: string): Partial<CapturedMeta> | null {
  const current = videoIdFromUrl(location.href);
  if (current !== videoId) return null;
  const title = norm(S.q(document, S.WATCH_TITLE)?.textContent);
  const channelName = norm(S.q(document, S.WATCH_CHANNEL)?.textContent);
  const durationSeconds = parseDuration(S.q(document, S.WATCH_DURATION)?.textContent);
  return {
    ...(title ? { title } : {}),
    ...(channelName ? { channelName } : {}),
    ...(durationSeconds ? { durationSeconds } : {}),
  };
}

/** Fallback when no request data is available: the most likely video for an open Save dialog. */
export function guessDialogVideoId(): string | undefined {
  if (lastClicked && Date.now() - lastClicked.at < 15_000) return lastClicked.videoId;
  return videoIdFromUrl(location.href);
}

export type OEmbedResult = { ok: true; title: string; channelName: string } | { ok: false; unavailable: boolean };

export async function fetchOEmbed(videoId: string): Promise<OEmbedResult> {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`;
    const res = await fetch(url, { credentials: 'omit' });
    if (res.status === 401 || res.status === 403 || res.status === 404) return { ok: false, unavailable: true };
    if (!res.ok) return { ok: false, unavailable: false };
    const j = (await res.json()) as { title?: string; author_name?: string };
    return { ok: true, title: j.title ?? '', channelName: j.author_name ?? '' };
  } catch (e) {
    log.debug('oembed failed', e);
    return { ok: false, unavailable: false };
  }
}

/** Best available metadata for a video. Never rejects. */
export async function resolveVideoMeta(videoId: string): Promise<CapturedMeta> {
  const fromClick = lastClicked?.videoId === videoId ? lastClicked.meta : null;
  const fromPage = metaFromWatchPage(videoId);
  const meta: Partial<CapturedMeta> = { ...fromPage, ...fromClick };
  if (!meta.title || !meta.channelName) {
    const o = await fetchOEmbed(videoId);
    if (o.ok) {
      meta.title ||= o.title;
      meta.channelName ||= o.channelName;
    }
  }
  return { title: meta.title ?? '', channelName: meta.channelName ?? '', ...(meta.durationSeconds ? { durationSeconds: meta.durationSeconds } : {}) };
}

/** Metadata of the video on the current watch page, if it has rendered. */
export function currentWatchMeta(videoId: string): Partial<CapturedMeta> & { unavailable?: boolean } {
  const m = metaFromWatchPage(videoId) ?? {};
  const unavailable = !!S.q(document, S.WATCH_UNAVAILABLE) && !m.title;
  return { ...m, ...(unavailable ? { unavailable: true } : {}) };
}
