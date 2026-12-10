/** Boot helper for extension pages (popup, options): load the store, render in a shadow root. */
import type { ComponentChild } from 'preact';
import { browserStorage } from '../core/browser-storage';
import { FolderStore } from '../core/store';
import { setStore } from './app-state';
import { createShadowHost } from './mount';
import { watchTheme } from './theme';
import extPagesCss from './styles/ext-pages.css?inline';
import extCss from './styles/ext.css?inline';

export async function bootExtPage(app: () => ComponentChild) {
  const style = document.createElement('style');
  style.textContent = extCss;
  document.head.appendChild(style);
  const store = await FolderStore.load(browserStorage);
  setStore(store);
  const m = createShadowHost('ext-page', extPagesCss);
  document.body.appendChild(m.host);
  watchTheme(); // follows the OS preference here (ext.css)
  m.render(app());
}
