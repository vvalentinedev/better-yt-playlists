// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scanTiles } from '../../src/youtube/adapters/playlists-page';

describe('scanTiles', () => {
  it('finds playlist tiles by list= links, one per tile', () => {
    document.body.innerHTML = readFileSync('tests/fixtures/playlists-grid.html', 'utf8');
    const tiles = scanTiles(document.querySelector('ytd-rich-grid-renderer')!);
    expect(tiles.map((t) => [t.playlistId, t.meta.title, t.meta.videoCount])).toEqual([
      ['PLphysics', 'Physics', 12],
      ['WL', 'Watch later', undefined],
    ]);
    expect(tiles[0]!.meta.thumbnailUrl).toContain('i.ytimg.com');
    expect(tiles[0]!.item.tagName).toBe('YTD-RICH-ITEM-RENDERER');
  });
});
