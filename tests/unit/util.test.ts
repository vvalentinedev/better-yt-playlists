import { describe, expect, it } from 'vitest';
import { formatDuration, parseDuration, playlistIdFromUrl, videoIdFromUrl } from '../../src/lib/util';
import { currentRoute } from '../../src/youtube/navigation';

describe('util', () => {
  it('parses and formats durations', () => {
    expect(parseDuration(' 4:05 ')).toBe(245);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('LIVE')).toBeUndefined();
    expect(formatDuration(245)).toBe('4:05');
    expect(formatDuration(3723)).toBe('1:02:03');
  });

  it('extracts IDs from URLs', () => {
    expect(videoIdFromUrl('/watch?v=dQw4w9WgXcQ&list=PL1')).toBe('dQw4w9WgXcQ');
    expect(videoIdFromUrl('/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(videoIdFromUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(videoIdFromUrl('/@channel')).toBeUndefined();
    expect(playlistIdFromUrl('/playlist?list=PLabc_123')).toBe('PLabc_123');
  });

  it('routes', () => {
    expect(currentRoute({ pathname: '/feed/playlists', hash: '#btyp-folder=f_1', search: '' })).toEqual({ kind: 'playlists', folderId: 'f_1' });
    expect(currentRoute({ pathname: '/feed/playlists', hash: '', search: '' })).toEqual({ kind: 'playlists', folderId: null });
    expect(currentRoute({ pathname: '/watch', hash: '', search: '?v=dQw4w9WgXcQ' })).toEqual({ kind: 'watch', videoId: 'dQw4w9WgXcQ' });
    expect(currentRoute({ pathname: '/', hash: '', search: '' })).toEqual({ kind: 'other' });
  });
});
