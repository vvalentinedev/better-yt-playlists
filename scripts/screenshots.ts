/**
 * Store and README screenshots: `npm run screenshots [-- chrome|firefox]` (default firefox).
 *
 * The real built extension runs on the fake youtube.com of the e2e suite (tests/e2e/support/
 * fake-youtube.ts) with showcase content: made-up playlists and videos, generated thumbnails, a
 * YouTube-like frame without YouTube's logo. So the shots are reproducible, in English, and show
 * no one's account or other creators' thumbnails. The extension's storage is seeded with a
 * folder tree instead of building it through the UI (no toasts in the shots).
 *
 * Writes docs/screenshots/*.png at 1280×800 (the size addons.mozilla.org recommends).
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { META_KEY, SCHEMA_VERSION, STORAGE_KEYS, emptyState, type Folder, type State } from '../src/core/model.ts';
import { installFakeYouTube, type FakeSite } from '../tests/e2e/support/fake-youtube.ts';
import { RESULTS_DIR, ROOT, type BrowserKind } from '../tests/e2e/support/env.ts';
import { startSession, type Session } from '../tests/e2e/support/session.ts';
import { clickEl, clickUi, ui } from '../tests/e2e/support/ui.ts';

const OUT = resolve(ROOT, 'docs/screenshots');
const VIEWPORT = { width: 1280, height: 800 };

// Video IDs are 11 characters, like YouTube's. Each one has generated art.
const art = (emoji: string, from: string, to: string) => ({ emoji, from, to });
const SITE: FakeSite = {
  frame: true,
  videos: [
    { id: 'shwBlackHol', title: 'How black holes bend light', channel: 'Cosmos Explained', duration: '14:32' },
    { id: 'shwPancakes', title: 'Fluffy soufflé pancakes at home', channel: 'Home Kitchen', duration: '9:41' },
    { id: 'shwYogaFlow', title: '20-minute morning yoga flow', channel: 'Stretch Studio', duration: '20:05' },
    { id: 'shwIceland1', title: 'Hidden waterfalls of Iceland', channel: 'Wander North', duration: '11:18' },
    { id: 'shwMatrices', title: 'Matrices, visually', channel: 'Math Sketches', duration: '16:47' },
    { id: 'shwKanaDay1', title: 'Learn hiragana in one week', channel: 'Nihongo Daily', duration: '12:09' },
  ],
  playlists: [
    { id: 'WL', title: 'Watch later', privacy: 'Private', thumb: 'shwWatchLtr', count: 23 },
    { id: 'PLshwGuitar', title: 'Guitar lessons', privacy: 'Public', thumb: 'shwGuitar01', count: 18 },
    { id: 'PLshwGarden', title: 'Balcony garden', privacy: 'Private', thumb: 'shwGarden01', count: 7 },
    { id: 'PLshwRepair', title: 'Fix it yourself', privacy: 'Unlisted', thumb: 'shwRepair01', count: 12 },
    { id: 'PLshwPhysic', title: 'Physics lectures', privacy: 'Public', thumb: 'shwPhysics1', count: 32 },
    { id: 'PLshwLinAlg', title: 'Linear algebra', privacy: 'Public', thumb: 'shwLinAlg01', count: 15 },
    { id: 'PLshwJapan1', title: 'Japanese for beginners', privacy: 'Private', thumb: 'shwJapan001', count: 40 },
    { id: 'PLshwSpanis', title: 'Spanish for travel', privacy: 'Private', thumb: 'shwSpanish1', count: 21 },
    { id: 'PLshwDinner', title: 'Weeknight dinners', privacy: 'Public', thumb: 'shwDinner01', count: 26 },
    { id: 'PLshwBaking', title: 'Baking basics', privacy: 'Private', thumb: 'shwBaking01', count: 14 },
    { id: 'PLshwLofi01', title: 'Lo-fi for focus', privacy: 'Public', thumb: 'shwLofi0001', count: 50 },
    { id: 'PLshwJazz01', title: 'Jazz classics', privacy: 'Public', thumb: 'shwJazz0001', count: 35 },
    { id: 'PLshwYoga01', title: 'Yoga mornings', privacy: 'Private', thumb: 'shwYogaFlow', count: 19 },
    { id: 'PLshwHiit01', title: '20-min workouts', privacy: 'Private', thumb: 'shwHiit0001', count: 22 },
    { id: 'PLshwIcelnd', title: 'Iceland road trip', privacy: 'Private', thumb: 'shwIceland1', count: 11 },
    { id: 'PLshwKyoto1', title: 'Kyoto & Osaka ideas', privacy: 'Private', thumb: 'shwKyoto001', count: 17 },
  ],
  art: {
    shwBlackHol: art('🌌', '#1a237e', '#7e57c2'),
    shwPancakes: art('🥞', '#ffb74d', '#f06292'),
    shwYogaFlow: art('🧘', '#26a69a', '#9ccc65'),
    shwIceland1: art('🏔️', '#0277bd', '#80deea'),
    shwMatrices: art('📐', '#283593', '#26c6da'),
    shwKanaDay1: art('🗾', '#c62828', '#ff8a65'),
    shwPhysics1: art('⚛️', '#4527a0', '#29b6f6'),
    shwLinAlg01: art('🧮', '#00695c', '#4dd0e1'),
    shwJapan001: art('🏯', '#b71c1c', '#f48fb1'),
    shwDinner01: art('🍜', '#e65100', '#ffd54f'),
    shwWatchLtr: art('🕒', '#546e7a', '#90a4ae'),
    shwGuitar01: art('🎸', '#6d4c41', '#ffb300'),
    shwGarden01: art('🌱', '#2e7d32', '#c0ca33'),
    shwRepair01: art('🛠️', '#455a64', '#ff7043'),
    shwSpanish1: art('💃', '#f9a825', '#e53935'),
    shwBaking01: art('🥐', '#a1887f', '#ffcc80'),
    shwLofi0001: art('🎧', '#5e35b1', '#ec407a'),
    shwJazz0001: art('🎷', '#212121', '#ffa000'),
    shwHiit0001: art('🏃', '#00897b', '#43a047'),
    shwKyoto001: art('⛩️', '#ad1457', '#ff8a80'),
  },
  // The watch-page video is already in "Physics lectures", so its folders show it in the dialog.
  saved: { shwBlackHol: ['PLshwPhysic'] },
};

const T0 = Date.UTC(2026, 11, 1);

function seededState(): State {
  const st = emptyState();
  const add = (id: string, name: string, color: string, parentId: string | null, playlistIds: string[], icon?: string, videos: string[] = []) => {
    const f: Folder = {
      id, name, color, icon, parentId, childFolderIds: [], playlistIds,
      videos: videos.map((videoId, i) => ({ videoId, addedAt: T0 + i })),
      createdAt: T0, updatedAt: T0,
    };
    st.tree.folders[id] = f;
    if (parentId) st.tree.folders[parentId]!.childFolderIds.push(id);
    else st.tree.rootFolderIds.push(id);
  };
  add('f_learning', 'Learning', '#3ea6ff', null, [], '📚', ['shwBlackHol', 'shwMatrices', 'shwKanaDay1']);
  add('f_science', 'Science', '#2ba640', 'f_learning', ['PLshwPhysic', 'PLshwLinAlg']);
  add('f_language', 'Languages', '#f9a825', 'f_learning', ['PLshwJapan1', 'PLshwSpanis']);
  add('f_cooking', 'Cooking', '#ff7043', null, ['PLshwDinner', 'PLshwBaking'], '🍳');
  add('f_music', 'Music', '#ab47bc', null, ['PLshwLofi01', 'PLshwJazz01'], '🎧');

  for (const p of SITE.playlists) {
    st.playlists[p.id] = { title: p.title, thumbnailUrl: `https://i.ytimg.com/vi/${p.thumb}/hqdefault.jpg`, videoCount: p.count, lastSeenAt: T0 };
  }
  for (const v of SITE.videos) {
    const [m, sec] = v.duration.split(':').map(Number);
    st.videos[v.id] = { title: v.title, channelName: v.channel, durationSeconds: m! * 60 + sec!, capturedAt: T0 };
  }
  st.ui.collapsed = { f_learning: false, f_science: false };
  return st;
}

function rawState(st: State) {
  const raw: Record<string, unknown> = { [META_KEY]: { schemaVersion: SCHEMA_VERSION } };
  for (const [k, key] of Object.entries(STORAGE_KEYS)) raw[key] = st[k as keyof State];
  return raw;
}

/** Waits for every <img> on the page and in our shadow roots, then for layout to settle. */
async function settle(s: Session) {
  await s.browser.waitUntil(
    () =>
      s.browser.execute(() => {
        const roots: (Document | ShadowRoot)[] = [document, ...[...document.querySelectorAll('btyp-host')].map((h) => h.shadowRoot!).filter(Boolean)];
        return roots.every((r) => [...r.querySelectorAll('img')].every((i) => i.complete));
      }),
    { timeout: 10_000, interval: 100 },
  );
  // Park the pointer in an empty corner so nothing shows a hover state.
  await s.browser.action('pointer').move({ x: 1270, y: 790 }).perform();
  await s.browser.pause(600);
}

async function shot(s: Session, name: string) {
  await settle(s);
  const file = resolve(OUT, `${name}.png`);
  await s.browser.saveScreenshot(file);
  console.log(`  ${file}`);
}

async function main() {
  const kind = (process.argv[2] ?? 'firefox') as BrowserKind;
  mkdirSync(OUT, { recursive: true });
  const s = await startSession(kind);
  try {
    await installFakeYouTube(s.browser, SITE);
    await s.setStorage(rawState(seededState()));
    await s.browser.setViewport(VIEWPORT);
    console.log(`Screenshots (${kind}):`);

    // 1. The playlists page: folders above YouTube's own grid.
    await s.open('/feed/playlists');
    await ui(s, { host: 'playlists-page', sel: 'section[aria-label="Folders"]' });
    await shot(s, '1-playlists-page');

    // 2. Saving a video: the folder tree inside YouTube's Save dialog (dark theme).
    await s.open('/watch?v=shwBlackHol&fake_theme=dark');
    await clickEl(s, await s.browser.$('[data-fake="save-button"]'));
    await ui(s, { host: 'dialog-row', sel: '.section-row' });
    await ui(s, { host: 'dialog-row', sel: '.row', text: 'Science' });
    await shot(s, '2-save-dialog');

    // 3. Inside a folder: subfolders, playlists and saved videos.
    await s.open('/feed/playlists#btyp-folder=f_learning');
    await ui(s, { host: 'playlists-page', sel: '.folder-head h1' });
    await shot(s, '3-folder-view');

    // 4. A playlist's ⋮ menu: "Add to folder…", then the folder picker (dark theme).
    await s.open('/feed/playlists?fake_theme=dark');
    await ui(s, { host: 'playlists-page', sel: 'section[aria-label="Folders"]' });
    const menuBtn = await s.browser.execute(() =>
      [...document.querySelectorAll('ytd-rich-item-renderer')].find((t) => t.textContent?.includes('Guitar lessons'))?.querySelector('[data-fake="pl-menu"]'),
    );
    await clickEl(s, await s.browser.$(menuBtn as unknown as WebdriverIO.Element));
    await ui(s, { host: 'playlist-menu-item', sel: 'button', text: 'Add to folder' });
    await shot(s, '4-playlist-menu');
    await clickUi(s, { host: 'playlist-menu-item', sel: 'button', text: 'Add to folder' });
    await clickUi(s, { host: 'overlay', sel: '.tree-row', text: 'Music' });
    await shot(s, '5-move-picker');
  } catch (e) {
    const file = resolve(RESULTS_DIR, kind, 'screenshots-FAILED.png');
    mkdirSync(dirname(file), { recursive: true });
    await s.browser.saveScreenshot(file).catch(() => {});
    console.error(`Failed; the page at that moment: ${file}`);
    throw e;
  } finally {
    await s.close();
  }
}

await main();
