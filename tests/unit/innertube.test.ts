import { describe, expect, it } from 'vitest';
import {
  parseAddToPlaylistResponse,
  parseCreatePlaylist,
  parseEditPlaylist,
  textOf,
  videoIdsFromRequest,
} from '../../src/youtube/innertube';

describe('textOf', () => {
  it('reads all InnerTube text shapes', () => {
    expect(textOf('a')).toBe('a');
    expect(textOf({ simpleText: 'b' })).toBe('b');
    expect(textOf({ runs: [{ text: 'c' }, { text: 'd' }] })).toBe('cd');
    expect(textOf({ content: 'e' })).toBe('e');
    expect(textOf(42)).toBeUndefined();
  });
});

describe('parseAddToPlaylistResponse', () => {
  it('parses the legacy renderer format', () => {
    const res = {
      contents: [
        {
          addToPlaylistRenderer: {
            playlists: [
              { playlistAddToOptionRenderer: { playlistId: 'WL', title: { simpleText: 'Watch later' }, containsSelectedVideos: 'NONE' } },
              { playlistAddToOptionRenderer: { playlistId: 'PLphys', title: { runs: [{ text: 'Physics' }] }, containsSelectedVideos: 'ALL' } },
            ],
          },
        },
      ],
    };
    expect(parseAddToPlaylistResponse(res)).toEqual([
      { playlistId: 'WL', title: 'Watch later', saved: false },
      { playlistId: 'PLphys', title: 'Physics', saved: true },
    ]);
  });

  it('parses a view-model format without being fooled by the header', () => {
    const item = (id: string, title: string, toggled: boolean) => ({
      listItemViewModel: {
        title: { content: title },
        subtitle: { content: 'Private' },
        isToggled: toggled,
        rendererContext: {
          commandContext: {
            onTap: { innertubeCommand: { playlistEditEndpoint: { playlistId: id, actions: [{ addedVideoId: 'aaaaaaaaaaa', action: 'ACTION_ADD_VIDEO' }] } } },
          },
        },
      },
    });
    const res = {
      contents: [
        {
          sheetViewModel: {
            header: { panelHeaderViewModel: { title: { content: 'Save video to...' } } },
            content: {
              listViewModel: { title: { content: 'Save video to...' }, listItems: [item('WL', 'Watch later', false), item('PLbio', 'Biology', true)] },
            },
          },
        },
      ],
    };
    expect(parseAddToPlaylistResponse(res)).toEqual([
      { playlistId: 'WL', title: 'Watch later', saved: false },
      { playlistId: 'PLbio', title: 'Biology', saved: true },
    ]);
  });

  it('returns [] for unrelated JSON', () => {
    expect(parseAddToPlaylistResponse({ responseContext: {} })).toEqual([]);
    expect(parseAddToPlaylistResponse(null)).toEqual([]);
  });
});

describe('requests', () => {
  it('extracts video IDs', () => {
    expect(videoIdsFromRequest({ videoIds: ['aaaaaaaaaaa', 'bad'] })).toEqual(['aaaaaaaaaaa']);
    expect(videoIdsFromRequest({ videoId: 'bbbbbbbbbbb' })).toEqual(['bbbbbbbbbbb']);
    expect(videoIdsFromRequest('x')).toEqual([]);
  });

  it('parses playlist creation', () => {
    expect(parseCreatePlaylist({ title: 'Chem', videoIds: ['aaaaaaaaaaa'] }, { playlistId: 'PLchem' })).toEqual({
      playlistId: 'PLchem',
      title: 'Chem',
      videoIds: ['aaaaaaaaaaa'],
    });
    expect(parseCreatePlaylist({}, {})).toBeUndefined();
  });

  it('parses playlist edits', () => {
    expect(
      parseEditPlaylist({
        playlistId: 'PL1',
        actions: [{ action: 'ACTION_ADD_VIDEO', addedVideoId: 'aaaaaaaaaaa' }, { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: 'bbbbbbbbbbb' }],
      }),
    ).toEqual({ playlistId: 'PL1', added: ['aaaaaaaaaaa'], removed: ['bbbbbbbbbbb'] });
  });
});
