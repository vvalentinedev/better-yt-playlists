import { describe, expect, it } from 'vitest';
import { MAX_DEPTH, type FolderTree } from '../../src/core/model';
import * as T from '../../src/core/tree';

const empty = (): FolderTree => ({ folders: {}, rootFolderIds: [] });
const V1 = 'aaaaaaaaaaa';
const V2 = 'bbbbbbbbbbb';

/** Science > Lectures > Year1, plus Music at top level. */
function sample() {
  const t = empty();
  const science = T.createFolder(t, { name: 'Science', id: 'sci' });
  const lectures = T.createFolder(t, { name: 'Lectures', parentId: science.id, id: 'lec' });
  T.createFolder(t, { name: 'Year 1', parentId: lectures.id, id: 'y1' });
  T.createFolder(t, { name: 'Music', id: 'mus' });
  return t;
}

/** Build a chain of `n` nested folders: c1 > c2 > … > cn. */
function chain(t: FolderTree, n: number, prefix = 'c') {
  let parent: string | null = null;
  for (let i = 1; i <= n; i++) parent = T.createFolder(t, { name: `${prefix}${i}`, parentId: parent, id: `${prefix}${i}` }).id;
  return parent!;
}

describe('createFolder', () => {
  it('creates top-level and nested folders in order', () => {
    const t = sample();
    expect(t.rootFolderIds).toEqual(['sci', 'mus']);
    expect(t.folders.sci!.childFolderIds).toEqual(['lec']);
    expect(t.folders.y1!.parentId).toBe('lec');
    expect(T.getPath(t, 'y1').map((f) => f.name)).toEqual(['Science', 'Lectures', 'Year 1']);
  });

  it('inserts at an index', () => {
    const t = sample();
    T.createFolder(t, { name: 'First', id: 'first', index: 0 });
    expect(t.rootFolderIds).toEqual(['first', 'sci', 'mus']);
  });

  it('trims names and rejects empty ones', () => {
    const t = empty();
    expect(T.createFolder(t, { name: '  Hello   world ' }).name).toBe('Hello world');
    expect(() => T.createFolder(t, { name: '   ' })).toThrow(T.TreeError);
  });

  it('rejects unknown parents and bad colors', () => {
    const t = empty();
    expect(() => T.createFolder(t, { name: 'x', parentId: 'nope' })).toThrow(/not found/);
    expect(() => T.createFolder(t, { name: 'x', color: 'red' })).toThrow(/color/);
  });

  it(`allows exactly ${MAX_DEPTH} levels`, () => {
    const t = empty();
    const deepest = chain(t, MAX_DEPTH);
    expect(T.depthOf(t, deepest)).toBe(MAX_DEPTH);
    expect(T.canCreateIn(t, deepest)).toBe(false);
    expect(() => T.createFolder(t, { name: 'too deep', parentId: deepest })).toThrow(/levels/);
  });
});

describe('moveFolder', () => {
  it('moves a folder to another parent', () => {
    const t = sample();
    T.moveFolder(t, 'lec', 'mus');
    expect(t.folders.sci!.childFolderIds).toEqual([]);
    expect(t.folders.mus!.childFolderIds).toEqual(['lec']);
    expect(t.folders.lec!.parentId).toBe('mus');
  });

  it('moves to top level and reorders siblings', () => {
    const t = sample();
    T.moveFolder(t, 'lec', null, 0);
    expect(t.rootFolderIds).toEqual(['lec', 'sci', 'mus']);
    T.moveFolder(t, 'lec', null, 2);
    expect(t.rootFolderIds).toEqual(['sci', 'mus', 'lec']);
  });

  it('refuses cycles', () => {
    const t = sample();
    expect(() => T.moveFolder(t, 'sci', 'y1')).toThrow(/itself/);
    expect(() => T.moveFolder(t, 'sci', 'sci')).toThrow(/itself/);
    expect(t.folders.sci!.parentId).toBeNull();
  });

  it('refuses moves that would exceed max depth, counting the subtree height', () => {
    const t = empty();
    const deep = chain(t, MAX_DEPTH - 1); // depth 7
    const top = T.createFolder(t, { name: 'top', id: 'top' });
    T.createFolder(t, { name: 'child', parentId: top.id }); // subtree height 2
    expect(T.canMoveFolder(t, 'top', deep)).toBe(false);
    expect(() => T.moveFolder(t, 'top', deep)).toThrow(/levels/);
    const leaf = T.createFolder(t, { name: 'leaf' });
    expect(T.canMoveFolder(t, leaf.id, deep)).toBe(true);
  });
});

describe('deleteFolder', () => {
  it('moveContentsUp puts children, playlists and videos into the parent, in place', () => {
    const t = sample();
    T.createFolder(t, { name: 'Other', parentId: 'sci', id: 'oth' });
    T.assignPlaylist(t, 'PL1', 'lec');
    T.addVideo(t, 'lec', V1);
    const r = T.deleteFolder(t, 'lec', 'moveContentsUp');
    expect(t.folders.lec).toBeUndefined();
    expect(t.folders.sci!.childFolderIds).toEqual(['y1', 'oth']);
    expect(t.folders.y1!.parentId).toBe('sci');
    expect(t.folders.sci!.playlistIds).toEqual(['PL1']);
    expect(t.folders.sci!.videos.map((v) => v.videoId)).toEqual([V1]);
    expect(r.unsortedPlaylistIds).toEqual([]);
  });

  it('moveContentsUp on a top-level folder: children to top level, playlists unsorted, videos removed', () => {
    const t = sample();
    T.assignPlaylist(t, 'PL1', 'sci');
    T.addVideo(t, 'sci', V1);
    const r = T.deleteFolder(t, 'sci', 'moveContentsUp');
    expect(t.rootFolderIds).toEqual(['lec', 'mus']);
    expect(t.folders.lec!.parentId).toBeNull();
    expect(r.unsortedPlaylistIds).toEqual(['PL1']);
    expect(r.touchedVideoIds).toEqual([V1]);
  });

  it('recursive removes the whole subtree', () => {
    const t = sample();
    T.assignPlaylist(t, 'PL1', 'y1');
    T.addVideo(t, 'lec', V1);
    const r = T.deleteFolder(t, 'sci', 'recursive');
    expect(Object.keys(t.folders)).toEqual(['mus']);
    expect(t.rootFolderIds).toEqual(['mus']);
    expect(r.removedFolderIds.sort()).toEqual(['lec', 'sci', 'y1']);
    expect(r.unsortedPlaylistIds).toEqual(['PL1']);
    expect(r.touchedVideoIds).toEqual([V1]);
  });
});

describe('playlists', () => {
  it('a playlist lives in at most one folder', () => {
    const t = sample();
    T.assignPlaylist(t, 'PL1', 'sci');
    T.assignPlaylist(t, 'PL1', 'mus');
    expect(t.folders.sci!.playlistIds).toEqual([]);
    expect(t.folders.mus!.playlistIds).toEqual(['PL1']);
    expect(T.folderOfPlaylist(t, 'PL1')).toBe('mus');
    T.assignPlaylist(t, 'PL1', null);
    expect(T.folderOfPlaylist(t, 'PL1')).toBeNull();
  });

  it('reassigning within the same folder reorders', () => {
    const t = sample();
    for (const p of ['PL1', 'PL2', 'PL3']) T.assignPlaylist(t, p, 'sci');
    T.assignPlaylist(t, 'PL3', 'sci', 0);
    expect(t.folders.sci!.playlistIds).toEqual(['PL3', 'PL1', 'PL2']);
  });
});

describe('videos', () => {
  it('a video can be in many folders but once per folder', () => {
    const t = sample();
    expect(T.addVideo(t, 'sci', V1)).toBe(true);
    expect(T.addVideo(t, 'sci', V1)).toBe(false);
    expect(T.addVideo(t, 'mus', V1)).toBe(true);
    expect(T.foldersContainingVideo(t, V1).sort()).toEqual(['mus', 'sci']);
  });

  it('moves and reorders videos', () => {
    const t = sample();
    T.addVideo(t, 'sci', V1);
    T.addVideo(t, 'sci', V2);
    T.reorderInFolder(t, 'sci', 'videos', 1, 0);
    expect(t.folders.sci!.videos.map((v) => v.videoId)).toEqual([V2, V1]);
    T.moveVideo(t, 'sci', 'mus', V1);
    expect(t.folders.sci!.videos.map((v) => v.videoId)).toEqual([V2]);
    expect(t.folders.mus!.videos.map((v) => v.videoId)).toEqual([V1]);
    expect(T.removeVideo(t, 'mus', V1)).toBe(true);
    expect(T.removeVideo(t, 'mus', V1)).toBe(false);
  });
});

describe('queries', () => {
  it('flatten lists folders depth-first with depth', () => {
    const t = sample();
    expect(T.flatten(t).map(({ folder, depth }) => `${folder.id}:${depth}`)).toEqual(['sci:1', 'lec:2', 'y1:3', 'mus:1']);
  });

  it('counts direct and deep contents', () => {
    const t = sample();
    T.assignPlaylist(t, 'PL1', 'y1');
    T.addVideo(t, 'sci', V1);
    expect(T.countsFor(t, 'sci')).toEqual({ folders: 1, playlists: 0, videos: 1 });
    expect(T.deepCountsFor(t, 'sci')).toEqual({ folders: 2, playlists: 1, videos: 1 });
  });
});
