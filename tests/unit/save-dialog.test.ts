// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FolderTree } from '../../src/core/model';
import * as T from '../../src/core/tree';
import { computeLayout, locateDialog, stillSaveList, type DialogRow } from '../../src/youtube/save-dialog-dom';

const visible = () => true;
const known = [
  { playlistId: 'WL', title: 'Watch later', saved: false },
  { playlistId: 'PLphys', title: 'Physics', saved: true },
  { playlistId: 'PLbio', title: 'Biology', saved: false },
  { playlistId: 'PLcook', title: 'Cooking', saved: false },
];

function load(name: string) {
  document.body.innerHTML = readFileSync(`tests/fixtures/${name}`, 'utf8');
}

describe('locateDialog', () => {
  it('finds view-model rows and maps them to playlist IDs', () => {
    load('save-dialog-viewmodel.html');
    const d = locateDialog(document, known, visible)!;
    expect(d.container.tagName).toBe('YT-LIST-VIEW-MODEL');
    expect(d.rows.map((r) => [r.el.tagName, r.title, r.playlistId, r.saved])).toEqual([
      ['TOGGLEABLE-LIST-ITEM-VIEW-MODEL', 'Watch later', 'WL', false],
      ['TOGGLEABLE-LIST-ITEM-VIEW-MODEL', 'Physics', 'PLphys', true],
      ['TOGGLEABLE-LIST-ITEM-VIEW-MODEL', 'Biology', 'PLbio', false],
      ['TOGGLEABLE-LIST-ITEM-VIEW-MODEL', 'Cooking', 'PLcook', false],
    ]);
  });

  it('works without the bridge (titles only, IDs filled later)', () => {
    load('save-dialog-viewmodel.html');
    const d = locateDialog(document, null, visible)!;
    expect(d.rows.map((r) => r.playlistId)).toEqual([undefined, undefined, undefined, undefined]);
    expect(d.rows[1]!.saved).toBe(true);
  });

  it('falls back to title matching for unknown markup', () => {
    load('save-dialog-unknown.html');
    const d = locateDialog(document, known.slice(0, 3), visible)!;
    expect(d.container.className).toBe('list');
    expect(d.rows.map((r) => [r.playlistId, r.saved])).toEqual([
      ['WL', false],
      ['PLphys', true],
      ['PLbio', false],
    ]);
  });

  it('ignores the three-dot video menu (same list components, no toggles)', () => {
    load('video-menu-viewmodel.html');
    expect(locateDialog(document, null, visible)).toBeNull();
    expect(locateDialog(document, known, visible)).toBeNull();
  });

  it('notices when a laid-out list is reused for the three-dot menu', () => {
    load('save-dialog-viewmodel.html');
    const d = locateDialog(document, known, visible)!;
    expect(stillSaveList(d.container, visible)).toBe(true);
    d.container.innerHTML = readFileSync('tests/fixtures/video-menu-viewmodel.html', 'utf8').match(/<yt-list-view-model[^>]*>([\s\S]*)<\/yt-list-view-model>/)![1]!;
    expect(stillSaveList(d.container, visible)).toBe(false);
  });

  it('returns null when there is no dialog', () => {
    document.body.innerHTML = '<div>nothing</div>';
    expect(locateDialog(document, known, visible)).toBeNull();
  });
});

describe('computeLayout', () => {
  const rows = (): DialogRow[] =>
    known.map((p) => ({ el: document.createElement('div'), title: p.title, playlistId: p.playlistId, saved: p.saved }));

  function tree(): FolderTree {
    const t: FolderTree = { folders: {}, rootFolderIds: [] };
    T.createFolder(t, { name: 'Science', id: 'sci' });
    T.createFolder(t, { name: 'Lectures', id: 'lec', parentId: 'sci' });
    T.createFolder(t, { name: 'Food', id: 'food' });
    T.assignPlaylist(t, 'PLphys', 'sci');
    T.assignPlaylist(t, 'PLbio', 'lec');
    return t;
  }

  const describeLayout = (l: ReturnType<typeof computeLayout>) =>
    l.entries.map((e) =>
      e.kind === 'header'
        ? `H:${e.folderId}:${e.depth}:${e.expanded ? 'open' : 'closed'}`
        : e.kind === 'section'
          ? `F:${e.expanded ? 'open' : 'closed'}`
          : e.kind === 'label'
            ? 'L'
            : `R:${e.row.playlistId}:${e.depth}`,
    );

  it('groups rows under folders; folders with saved items open by default', () => {
    const l = computeLayout({ rows: rows(), tree: tree(), collapsed: {}, unsortedPosition: 'bottom', videoId: undefined });
    expect(describeLayout(l)).toEqual(['R:WL:0', 'F:open', 'H:sci:0:open', 'R:PLphys:1', 'H:lec:1:closed', 'H:food:0:closed', 'L', 'R:PLcook:0']);
    expect(l.hidden.map((r) => r.playlistId)).toEqual(['PLbio']);
  });

  it('respects explicit collapse state and unsorted on top', () => {
    const l = computeLayout({ rows: rows(), tree: tree(), collapsed: { sci: true }, unsortedPosition: 'top', videoId: undefined });
    expect(describeLayout(l)).toEqual(['R:WL:0', 'L', 'R:PLcook:0', 'F:open', 'H:sci:0:closed', 'H:food:0:closed']);
    expect(l.hidden.map((r) => r.playlistId).sort()).toEqual(['PLbio', 'PLphys']);
  });

  it('folds every folder into the single "Folders" row', () => {
    const l = computeLayout({ rows: rows(), tree: tree(), collapsed: { sci: false }, unsortedPosition: 'bottom', videoId: undefined, sectionCollapsed: true });
    expect(describeLayout(l)).toEqual(['R:WL:0', 'F:closed', 'L', 'R:PLcook:0']);
    expect(l.hidden.map((r) => r.playlistId).sort()).toEqual(['PLbio', 'PLphys']);
  });

  it('opens folders containing the video itself', () => {
    const t = tree();
    T.addVideo(t, 'food', 'aaaaaaaaaaa');
    const l = computeLayout({ rows: rows(), tree: t, collapsed: {}, unsortedPosition: 'bottom', videoId: 'aaaaaaaaaaa' });
    expect(describeLayout(l)).toContain('H:food:0:open');
  });

  it('with no folders: the "Folders" row (with "New folder") on top, the list otherwise untouched', () => {
    const l = computeLayout({ rows: rows(), tree: { folders: {}, rootFolderIds: [] }, collapsed: {}, unsortedPosition: 'bottom', videoId: undefined, sectionCollapsed: true });
    expect(describeLayout(l)).toEqual(['F:open', 'R:WL:0', 'R:PLphys:0', 'R:PLbio:0', 'R:PLcook:0']);
  });
});
