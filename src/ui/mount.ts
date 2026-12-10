/** Render Preact UI into shadow roots on YouTube pages (PLAN.md §2, "UI rendering"). */
import { render, type ComponentChild } from 'preact';
import globalCss from './styles/global.css?inline';
import uiCss from './styles/ui.css?inline';
import { themeHost, untrackHost } from './theme';

let globalInjected = false;
export function injectGlobalStyles(doc: Document = document) {
  if (globalInjected && doc.getElementById('btyp-global')) return;
  const style = doc.createElement('style');
  style.id = 'btyp-global';
  style.textContent = globalCss;
  (doc.head ?? doc.documentElement).appendChild(style);
  globalInjected = true;
}

const mounted = new Map<HTMLElement, Mounted>();

export interface Mounted {
  host: HTMLElement;
  root: ShadowRoot;
  render(vnode: ComponentChild): void;
  destroy(): void;
}

/**
 * Create a host element with an open shadow root holding our styles. The host carries
 * `data-btyp` so adapters can find and remove their own nodes (idempotent mounting).
 */
export function createShadowHost(kind: string, extraCss = ''): Mounted {
  injectGlobalStyles();
  const host = document.createElement('btyp-host');
  host.setAttribute('data-btyp', kind);
  themeHost(host);
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = uiCss + extraCss;
  root.appendChild(style);
  const container = document.createElement('div');
  container.className = 'root';
  root.appendChild(container);
  // Keep YouTube's global keyboard shortcuts (k, j, l, f, /…) away from our inputs.
  for (const type of ['keydown', 'keypress', 'keyup']) {
    host.addEventListener(type, (e) => {
      const t = e.composedPath()[0] as HTMLElement | undefined;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) e.stopPropagation();
    });
  }
  const m: Mounted = {
    host,
    root,
    render: (vnode) => render(vnode, container),
    destroy: () => {
      render(null, container);
      host.remove();
      mounted.delete(host);
      untrackHost(host);
    },
  };
  mounted.set(host, m);
  return m;
}

/** Remove every node of `kind` we injected under `root`. */
export function removeHosts(kind: string, root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>(`btyp-host[data-btyp="${kind}"]`).forEach((el) => {
    const m = mounted.get(el);
    if (m) m.destroy();
    else el.remove();
  });
}
