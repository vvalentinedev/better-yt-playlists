import { describe, expect, it } from 'vitest';
import { MAX_DEPTH } from '../../src/core/model';
import { repairSettings, repairTree, repairVideos } from '../../src/core/repair';

const folder = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  color: '#3ea6ff',
  parentId: null,
  childFolderIds: [],
  playlistIds: [],
  videos: [],
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

describe('repairTree', () => {
  it('returns an empty tree for garbage', () => {
    for (const bad of [undefined, null, 42, 'x', [], { folders: 'nope' }]) {
      expect(repairTree(bad)).toEqual({ folders: {}, rootFolderIds: [] });
    }
  });

  it('keeps a healthy tree as-is', () => {
    const input = {
      folders: {
        a: folder('a', { childFolderIds: ['b'] }),
        b: folder('b', { parentId: 'a' }),
      },
      rootFolderIds: ['a'],
    };
    const problems: string[] = [];
    expect(repairTree(input, problems)).toEqual(input);
    expect(problems).toEqual([]);
  });

  it('breaks cycles and attaches orphans to the top level', () => {
    const problems: string[] = [];
    const t = repairTree(
      {
        folders: {
          a: folder('a', { parentId: 'b', childFolderIds: ['b'] }),
          b: folder('b', { parentId: 'a', childFolderIds: ['a'] }),
          c: folder('c', { parentId: 'gone' }),
        },
        rootFolderIds: [],
      },
      problems,
    );
    expect(t.rootFolderIds.sort()).toEqual(['a', 'c']);
    expect(t.folders.b!.parentId).toBe('a');
    expect(t.folders.a!.childFolderIds).toEqual(['b']);
    expect(t.folders.b!.childFolderIds).toEqual([]);
    expect(problems.length).toBeGreaterThan(0);
  });

  it('fixes parent pointers that disagree with child lists', () => {
    const t = repairTree({
      folders: { a: folder('a', { childFolderIds: ['b'] }), b: folder('b', { parentId: null }) },
      rootFolderIds: ['a', 'b'],
    });
    expect(t.rootFolderIds).toEqual(['a']);
    expect(t.folders.b!.parentId).toBe('a');
  });

  it('enforces max depth', () => {
    const folders: Record<string, unknown> = {};
    const n = MAX_DEPTH + 2;
    for (let i = 1; i <= n; i++) {
      folders[`f${i}`] = folder(`f${i}`, {
        parentId: i > 1 ? `f${i - 1}` : null,
        childFolderIds: i < n ? [`f${i + 1}`] : [],
      });
    }
    const t = repairTree({ folders, rootFolderIds: ['f1'] });
    expect(Object.keys(t.folders)).toHaveLength(n);
    expect(t.folders[`f${MAX_DEPTH + 1}`]!.parentId).toBeNull();
    expect(t.rootFolderIds).toContain(`f${MAX_DEPTH + 1}`);
  });

  it('keeps a playlist only in its first folder, dedupes videos, sanitizes fields', () => {
    const t = repairTree({
      folders: {
        a: folder('a', { playlistIds: ['PL1', 'PL1', 42], videos: [{ videoId: 'aaaaaaaaaaa', addedAt: 1 }, { videoId: 'aaaaaaaaaaa' }, { videoId: 'bad' }] }),
        b: folder('b', { playlistIds: ['PL1', 'PL2'], color: 'not-a-color', name: '' }),
      },
      rootFolderIds: ['a', 'b'],
    });
    expect(t.folders.a!.playlistIds).toEqual(['PL1']);
    expect(t.folders.b!.playlistIds).toEqual(['PL2']);
    expect(t.folders.a!.videos).toHaveLength(1);
    expect(t.folders.b!.color).toMatch(/^#/);
    expect(t.folders.b!.name).toBe('Untitled folder');
  });
});

describe('repairVideos', () => {
  it('drops unreferenced metadata and adds placeholders for missing', () => {
    const tree = repairTree({
      folders: { a: folder('a', { videos: [{ videoId: 'aaaaaaaaaaa', addedAt: 1 }] }) },
      rootFolderIds: ['a'],
    });
    const v = repairVideos({ bbbbbbbbbbb: { title: 'orphan', channelName: 'x', capturedAt: 1 } }, tree);
    expect(Object.keys(v)).toEqual(['aaaaaaaaaaa']);
  });
});

describe('repairSettings', () => {
  it('fills defaults', () => {
    expect(repairSettings(undefined)).toEqual({ hideFolderedPlaylistsInGrid: true, unsortedPosition: 'bottom', debug: false });
  });
});
