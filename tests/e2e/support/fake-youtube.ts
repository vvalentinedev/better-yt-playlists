/**
 * A tiny fake youtube.com served by request interception, so the real extension build runs
 * on deterministic pages at the real origin (content-script matches, paths and the MAIN-world
 * bridge all behave as on YouTube). The markup copies the element names and classes of the
 * HTML fixtures in tests/fixtures/, which mirror live YouTube (2025 view-model layout).
 *
 * Pages:  /  (video grid)  ·  /feed/playlists  ·  /watch?v=<id>
 * API:    /youtubei/v1/playlist/get_add_to_playlist, /youtubei/v1/browse/edit_playlist,
 *         /youtubei/v1/playlist/create, /oembed
 * Images: i.ytimg.com returns generated SVG thumbnails.
 *
 * Which playlists a video is in lives in the page's localStorage (key fake-yt-saved), so it
 * survives reloads within a session like the real account would.
 */

export interface FakePlaylist {
  id: string;
  title: string;
  privacy: string;
}
export interface FakeVideo {
  id: string;
  title: string;
  channel: string;
  duration: string;
}

export const PLAYLISTS: FakePlaylist[] = [
  { id: 'WL', title: 'Watch later', privacy: 'Private' },
  { id: 'PLe2ePhysics', title: 'Physics', privacy: 'Public' },
  { id: 'PLe2eBiology', title: 'Biology', privacy: 'Unlisted' },
  { id: 'PLe2eCooking', title: 'Cooking', privacy: 'Private' },
];

export const VIDEOS: FakeVideo[] = [
  { id: 'e2eVideo001', title: 'How magnets work', channel: 'E2E Science', duration: '4:20' },
  { id: 'e2eVideo002', title: 'The cell, explained', channel: 'E2E Science', duration: '12:03' },
  { id: 'e2eVideo003', title: 'Perfect fried rice', channel: 'E2E Kitchen', duration: '8:45' },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function videoTile(v: FakeVideo) {
  return `<ytd-rich-item-renderer data-video-id="${v.id}"><yt-lockup-view-model>
  <a class="fake-thumb" href="/watch?v=${v.id}"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="">
    <badge-shape><div class="yt-badge-shape__text">${v.duration}</div></badge-shape></a>
  <div class="fake-meta">
    <h3 class="yt-lockup-metadata-view-model__title"><a href="/watch?v=${v.id}">${esc(v.title)}</a></h3>
    <a class="fake-channel" href="/@${v.channel.replace(/\s/g, '')}">${esc(v.channel)}</a>
    <button class="fake-menu-btn" aria-label="More actions" data-fake="menu">⋮</button>
  </div>
</yt-lockup-view-model></ytd-rich-item-renderer>`;
}

function playlistTile(p: FakePlaylist, i: number) {
  const first = VIDEOS[i % VIDEOS.length]!.id;
  return `<ytd-rich-item-renderer><yt-lockup-view-model>
  <a class="fake-thumb" href="/watch?v=${first}&amp;list=${p.id}"><img src="https://i.ytimg.com/vi/${first}/hqdefault.jpg" alt="">
    <badge-shape><div class="yt-badge-shape__text">${3 + i} videos</div></badge-shape></a>
  <div class="fake-meta">
    <h3 class="yt-lockup-metadata-view-model__title"><a href="/watch?v=${first}&amp;list=${p.id}">${esc(p.title)}</a></h3>
    <a class="fake-channel" href="/playlist?list=${p.id}">View full playlist</a>
    <button class="fake-menu-btn" aria-label="More actions" data-fake="pl-menu">⋮</button>
  </div>
</yt-lockup-view-model></ytd-rich-item-renderer>`;
}

function browsePage(title: string, items: string) {
  return `<ytd-browse><ytd-two-column-browse-results-renderer><div id="primary">
  <ytd-rich-grid-renderer><div id="header"><h2 class="fake-h">${title}</h2></div><div id="contents">${items}</div></ytd-rich-grid-renderer>
</div></ytd-two-column-browse-results-renderer></ytd-browse>`;
}

function watchPage(v: FakeVideo) {
  return `<ytd-watch-flexy>
  <div class="fake-player"><img src="https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg" alt=""></div>
  <ytd-watch-metadata><h1><yt-formatted-string>${esc(v.title)}</yt-formatted-string></h1>
    <div id="owner"><ytd-channel-name><a href="/@${v.channel.replace(/\s/g, '')}">${esc(v.channel)}</a></ytd-channel-name></div>
    <button class="fake-pill" data-fake="save-button" aria-label="Save to playlist">Save</button>
  </ytd-watch-metadata>
</ytd-watch-flexy>`;
}

const CSS = `
html { --yt-spec-base-background:#fff; --yt-spec-text-primary:#0f0f0f; --yt-spec-text-secondary:#606060; --yt-spec-menu-background:#fff; --yt-spec-10-percent-layer:rgba(0,0,0,.1); }
html[dark] { --yt-spec-base-background:#0f0f0f; --yt-spec-text-primary:#f1f1f1; --yt-spec-text-secondary:#aaa; --yt-spec-menu-background:#282828; --yt-spec-10-percent-layer:rgba(255,255,255,.1); }
body { margin:0; font-family:Roboto,Arial,sans-serif; background:var(--yt-spec-base-background); color:var(--yt-spec-text-primary); }
a { color:inherit; text-decoration:none; }
ytd-app { display:block; padding:24px; }
ytd-browse, ytd-rich-grid-renderer, ytd-watch-flexy, ytd-watch-metadata { display:block; }
.fake-h { font-size:20px; margin:0 0 16px; }
ytd-rich-grid-renderer #contents { display:grid; grid-template-columns:repeat(4, 1fr); gap:24px 16px; }
yt-lockup-view-model { display:block; }
.fake-thumb { position:relative; display:block; aspect-ratio:16/9; border-radius:12px; overflow:hidden; background:#ccc; }
.fake-thumb img { width:100%; height:100%; object-fit:cover; display:block; }
badge-shape { position:absolute; right:6px; bottom:6px; background:rgba(0,0,0,.8); color:#fff; font-size:12px; padding:1px 4px; border-radius:4px; }
.fake-meta { position:relative; padding-right:28px; }
h3.yt-lockup-metadata-view-model__title { font-size:16px; margin:12px 0 4px; }
.fake-channel { color:var(--yt-spec-text-secondary); font-size:14px; }
.fake-menu-btn { position:absolute; right:0; top:10px; border:0; background:none; color:inherit; font-size:18px; cursor:pointer; }
.fake-player { max-width:854px; aspect-ratio:16/9; background:#000; border-radius:12px; overflow:hidden; }
.fake-player img { width:100%; height:100%; object-fit:cover; }
ytd-watch-metadata h1 { font-size:20px; }
.fake-pill { border:0; border-radius:18px; padding:8px 16px; background:var(--yt-spec-10-percent-layer); color:inherit; cursor:pointer; font:inherit; }
ytd-popup-container tp-yt-iron-dropdown { position:fixed; top:96px; left:50%; transform:translateX(-50%); z-index:2200; display:block; }
yt-sheet-view-model { display:block; width:360px; max-height:70vh; overflow:auto; background:var(--yt-spec-menu-background); border-radius:12px; box-shadow:0 4px 32px rgba(0,0,0,.2); padding:8px 0; }
yt-panel-header-view-model { display:flex; align-items:center; justify-content:space-between; padding:8px 16px; font-size:16px; }
yt-panel-header-view-model button { border:0; background:none; color:inherit; cursor:pointer; font-size:18px; }
yt-list-view-model { display:flex; flex-direction:column; }
yt-list-item-view-model button[role="menuitem"] { border:0; background:none; color:inherit; font:inherit; padding:0; cursor:pointer; }
yt-list-item-view-model { display:flex; gap:12px; align-items:center; padding:8px 16px; cursor:pointer; font-size:14px; }
yt-list-item-view-model:hover { background:var(--yt-spec-10-percent-layer); }
yt-list-item-view-model[aria-pressed]::before { content:''; width:18px; height:18px; border:2px solid currentColor; border-radius:2px; flex:none; }
yt-list-item-view-model[aria-pressed="true"]::before { background:currentColor; box-shadow:inset 0 0 0 3px var(--yt-spec-menu-background); }
yt-list-item-view-model > span:last-child:not(:first-child) { margin-left:auto; color:var(--yt-spec-text-secondary); font-size:12px; }
yt-panel-footer-view-model { display:block; padding:8px 16px; }
yt-panel-footer-view-model button { border:0; border-radius:18px; padding:8px 16px; background:var(--yt-spec-10-percent-layer); color:inherit; cursor:pointer; font:inherit; }
`;

/** Runs in the page (main world), after the extension's MAIN-world bridge has wrapped fetch. */
const PAGE_SCRIPT = `(() => {
  const PLAYLISTS = __PLAYLISTS__;
  const KEY = 'fake-yt-saved';
  const saved = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const setSaved = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const popup = document.querySelector('ytd-popup-container');
  let videoId = null;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const close = () => { popup.innerHTML = ''; };
  const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  function showMenu() {
    popup.innerHTML = '<tp-yt-iron-dropdown><yt-sheet-view-model><yt-list-view-model role="menu">'
      + ['Add to queue', 'Save to Watch later', 'Save to playlist', 'Share'].map((t) =>
          '<yt-list-item-view-model role="menuitem" data-fake="' + (t === 'Save to playlist' ? 'save-to-playlist' : 'noop') + '">'
          + '<span class="yt-list-item-view-model__title">' + t + '</span></yt-list-item-view-model>').join('')
      + '</yt-list-view-model></yt-sheet-view-model></tp-yt-iron-dropdown>';
  }

  // A playlist tile's ⋮ menu, shaped like the real one (2026-12): sheet > list[role=menu] >
  // yt-list-item-view-model[role=presentation] > button[role=menuitem].
  function showPlaylistMenu() {
    popup.innerHTML = '<tp-yt-iron-dropdown><yt-sheet-view-model><yt-contextual-sheet-layout><div class="ytContextualSheetLayoutContentContainer">'
      + '<yt-list-view-model role="menu">'
      + ['Add to queue', 'Share'].map((t) => '<yt-list-item-view-model role="presentation"><button role="menuitem" data-fake="noop">'
          + '<span class="yt-list-item-view-model__title">' + t + '</span></button></yt-list-item-view-model>').join('')
      + '</yt-list-view-model></div></yt-contextual-sheet-layout></yt-sheet-view-model></tp-yt-iron-dropdown>';
  }

  async function showSave() {
    const mine = saved()[videoId] || [];
    const rows = PLAYLISTS.map((p) => [p.id, p.title, mine.includes(p.id)]);
    const res = await post('/youtubei/v1/playlist/get_add_to_playlist?prettyPrint=false&fake=' + encodeURIComponent(JSON.stringify(rows)), { videoIds: [videoId] });
    const data = await res.json();
    const items = data.contents[0].addToPlaylistRenderer.playlists.map((x) => x.playlistAddToOptionRenderer);
    const privacy = Object.fromEntries(PLAYLISTS.map((p) => [p.id, p.privacy]));
    popup.innerHTML = '<tp-yt-iron-dropdown><yt-sheet-view-model>'
      + '<yt-panel-header-view-model><span>Save video to...</span><button aria-label="Close" data-fake="close">✕</button></yt-panel-header-view-model>'
      + '<yt-list-view-model role="list">'
      + items.map((it) => '<toggleable-list-item-view-model><yt-list-item-view-model data-fake="row" data-fake-pl="' + it.playlistId + '" aria-pressed="' + (it.containsSelectedVideos === 'ALL') + '">'
          + '<span class="yt-list-item-view-model__title">' + esc(it.title.simpleText) + '</span><span>' + privacy[it.playlistId] + '</span></yt-list-item-view-model></toggleable-list-item-view-model>').join('')
      + '</yt-list-view-model>'
      + '<yt-panel-footer-view-model><button data-fake="new-playlist">New playlist</button></yt-panel-footer-view-model>'
      + '</yt-sheet-view-model></tp-yt-iron-dropdown>';
  }

  function toggleRow(row) {
    const pl = row.dataset.fakePl;
    const on = row.getAttribute('aria-pressed') !== 'true';
    row.setAttribute('aria-pressed', String(on));
    const s = saved();
    const list = new Set(s[videoId] || []);
    on ? list.add(pl) : list.delete(pl);
    s[videoId] = [...list];
    setSaved(s);
    post('/youtubei/v1/browse/edit_playlist?prettyPrint=false', { playlistId: pl, actions: [on ? { action: 'ACTION_ADD_VIDEO', addedVideoId: videoId } : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId }] });
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-fake]');
    if (!t) return;
    const act = t.dataset.fake;
    if (act === 'menu') { videoId = t.closest('[data-video-id]').dataset.videoId; showMenu(); }
    else if (act === 'save-to-playlist') showSave();
    else if (act === 'pl-menu') showPlaylistMenu();
    else if (act === 'save-button') { videoId = new URLSearchParams(location.search).get('v'); showSave(); }
    else if (act === 'row') toggleRow(t);
    else if (act === 'close' || act === 'noop') close();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
})();`;

function page(body: string, dark: boolean) {
  const script = PAGE_SCRIPT.replace('__PLAYLISTS__', JSON.stringify(PLAYLISTS));
  return `<!doctype html><html lang="en"${dark ? ' dark' : ''}><head><meta charset="utf-8"><title>YouTube</title><style>${CSS}</style></head>
<body><ytd-app><div id="content"><ytd-page-manager id="page-manager">${body}</ytd-page-manager></div></ytd-app>
<ytd-popup-container></ytd-popup-container><script>${script}</script></body></html>`;
}

function thumbnail(id: string) {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const hue = (hash * 137) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">
<rect width="480" height="270" fill="hsl(${hue},45%,55%)"/><text x="240" y="145" font-family="Arial" font-size="28" fill="#fff" text-anchor="middle">${esc(id)}</text></svg>`;
}

interface Reply {
  status: number;
  type: string;
  body: string;
}

/** The fake server: URL in, response out. Exported for unit-level sanity checks. */
export function fakeResponse(rawUrl: string, opts: { dark?: boolean } = {}): Reply {
  const url = new URL(rawUrl);
  const html = (body: string): Reply => ({ status: 200, type: 'text/html; charset=utf-8', body: page(body, opts.dark ?? url.searchParams.get('fake_theme') === 'dark') });
  const json = (v: unknown): Reply => ({ status: 200, type: 'application/json; charset=utf-8', body: JSON.stringify(v) });

  if (url.hostname === 'i.ytimg.com') {
    const id = url.pathname.split('/')[2] ?? 'video';
    return { status: 200, type: 'image/svg+xml', body: thumbnail(id) };
  }
  const p = url.pathname;
  if (p === '/') return html(browsePage('Recommended', VIDEOS.map(videoTile).join('')));
  if (p === '/feed/playlists') return html(browsePage('Playlists', PLAYLISTS.map(playlistTile).join('')));
  if (p === '/watch') {
    const v = VIDEOS.find((x) => x.id === url.searchParams.get('v')) ?? VIDEOS[0]!;
    return html(watchPage(v));
  }
  if (p === '/youtubei/v1/playlist/get_add_to_playlist') {
    const rows = JSON.parse(url.searchParams.get('fake') ?? '[]') as [string, string, boolean][];
    return json({
      contents: [
        {
          addToPlaylistRenderer: {
            playlists: rows.map(([playlistId, title, isSaved]) => ({
              playlistAddToOptionRenderer: { playlistId, title: { simpleText: title }, containsSelectedVideos: isSaved ? 'ALL' : 'NONE' },
            })),
          },
        },
      ],
    });
  }
  if (p === '/youtubei/v1/browse/edit_playlist') return json({ status: 'STATUS_SUCCEEDED' });
  if (p === '/youtubei/v1/playlist/create') return json({ playlistId: `PLe2eNew${Date.now()}` });
  if (p === '/oembed') {
    const target = new URL(url.searchParams.get('url') ?? `${url.origin}/watch`);
    const v = VIDEOS.find((x) => x.id === target.searchParams.get('v'));
    return v ? json({ title: v.title, author_name: v.channel }) : { status: 404, type: 'text/plain', body: 'Not Found' };
  }
  return { status: 404, type: 'text/plain', body: 'Not found (fake YouTube)' };
}

/** Serve the fake site for www.youtube.com and i.ytimg.com in this browser. */
export async function installFakeYouTube(browser: WebdriverIO.Browser) {
  for (const pattern of ['https://www.youtube.com/**', 'https://i.ytimg.com/**']) {
    const mock = await browser.mock(pattern);
    const reply = (req: { request: { url: string } }) => fakeResponse(req.request.url);
    mock.respond((req: any) => reply(req).body, {
      statusCode: (req: any) => reply(req).status,
      headers: (req: any) => ({ 'content-type': reply(req).type, 'cache-control': 'no-store' }),
      fetchResponse: false,
    });
  }
}
