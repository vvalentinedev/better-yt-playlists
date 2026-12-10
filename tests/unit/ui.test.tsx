// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { FolderStore } from '../../src/core/store';
import { MemoryStorage } from '../../src/core/storage';
import { setStore } from '../../src/ui/app-state';
import { FolderShelf } from '../../src/ui/pages/FolderShelf';
import { FolderView } from '../../src/ui/pages/FolderView';

let store: FolderStore;
let root: HTMLElement;

beforeEach(async () => {
  store = await FolderStore.load(new MemoryStorage());
  setStore(store);
  document.body.innerHTML = '<div id="r"></div>';
  root = document.getElementById('r')!;
});

describe('UI smoke tests', () => {
  it('shelf lists top-level folders and updates live', async () => {
    store.createFolder({ name: 'Science' });
    act(() => render(<FolderShelf />, root));
    expect(root.textContent).toContain('Science');
    await act(async () => {
      store.createFolder({ name: 'Music' });
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(root.textContent).toContain('Music');
  });

  it('folder view shows breadcrumbs and all three sections', () => {
    const sci = store.createFolder({ name: 'Science' }).result;
    const lec = store.createFolder({ name: 'Lectures', parentId: sci.id }).result;
    store.createFolder({ name: 'Year 1', parentId: lec.id });
    store.recordPlaylists({ PLbio: { title: 'Biology' } });
    store.assignPlaylist('PLbio', lec.id);
    store.saveVideo(lec.id, 'aaaaaaaaaaa', { title: 'Cells 101', channelName: 'Prof' });
    act(() => render(<FolderView folderId={lec.id} />, root));
    const crumbs = root.querySelector('.crumbs')!.textContent;
    expect(crumbs).toContain('Playlists');
    expect(crumbs).toContain('Science');
    expect(crumbs).toContain('Lectures');
    const titles = [...root.querySelectorAll('.section-title')].map((e) => e.textContent);
    expect(titles).toEqual(['Folders1', 'Playlists1', 'Videos1']);
    expect(root.textContent).toContain('Biology');
    expect(root.textContent).toContain('Cells 101');
    expect(root.textContent).toContain('Year 1');
  });

  it('folder view handles a missing folder', () => {
    act(() => render(<FolderView folderId="nope" />, root));
    expect(root.textContent).toContain('doesn’t exist');
  });
});
