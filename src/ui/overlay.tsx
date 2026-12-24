/**
 * One shadow-root host at the end of <body> for modals, menus and toasts, so they sit
 * above YouTube's UI and outside any container we decorate.
 */
import type { ComponentChild } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Undo } from '../core/store';
import { Icon, type IconName } from './icons';
import { createShadowHost, type Mounted } from './mount';

type Layer = { id: number; node: (close: () => void) => ComponentChild };
interface ToastItem {
  id: number;
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
}

let host: Mounted | null = null;
let layers: Layer[] = [];
let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function ensureHost() {
  if (host && host.host.isConnected) return;
  host = createShadowHost('overlay');
  document.body.appendChild(host.host);
  host.render(<OverlayRoot />);
}

function OverlayRoot() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    // Effects run after paint: catch layers/toasts added between the first render and now
    // (ensureHost() renders, then openLayer()/toast() notify before this listener exists).
    l();
    return () => listeners.delete(l);
  }, []);
  return (
    <>
      {layers.map((l) => (
        <div key={l.id}>{l.node(() => closeLayer(l.id))}</div>
      ))}
      <div class="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div class="toast" key={t.id}>
            <span class="toast-msg">{t.message}</span>
            {t.action && (
              <button
                class="btn text small"
                onClick={async () => {
                  dismissToast(t.id);
                  await t.action!.run();
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function closeLayer(id: number) {
  layers = layers.filter((l) => l.id !== id);
  notify();
}

/** Show a layer (modal, menu). Returns a function that closes it. */
export function openLayer(node: (close: () => void) => ComponentChild): () => void {
  ensureHost();
  const id = nextId++;
  layers = [...layers, { id, node }];
  notify();
  return () => closeLayer(id);
}

function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  notify();
}

/** YouTube-style snackbar. Pass `undo` to offer an Undo button. */
export function toast(message: string, opts: { undo?: Undo; action?: ToastItem['action']; ms?: number } = {}) {
  ensureHost();
  const id = nextId++;
  const action = opts.undo ? { label: 'Undo', run: opts.undo } : opts.action;
  toasts = [...toasts.slice(-2), { id, message, ...(action ? { action } : {}) }];
  notify();
  setTimeout(() => dismissToast(id), opts.ms ?? (action ? 6000 : 3500));
}

/** Show an error from a failed action as a toast. */
export function toastError(e: unknown) {
  toast(e instanceof Error ? e.message : String(e));
}

// ───────────────────────────── menu ─────────────────────────────

export interface MenuItem {
  label: string;
  icon?: IconName;
  run: () => void;
  separatorBefore?: boolean;
}

export function openMenu(anchor: Element, items: MenuItem[]) {
  const r = anchor.getBoundingClientRect();
  const width = 240;
  const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
  const estimatedHeight = items.length * 36 + 16;
  const top = r.bottom + estimatedHeight > window.innerHeight - 8 ? Math.max(8, r.top - estimatedHeight) : r.bottom + 4;
  openLayer((close) => <Menu items={items} close={close} style={{ left: `${left}px`, top: `${top}px`, width: `${width}px` }} />);
}

function Menu({ items, close, style }: { items: MenuItem[]; close: () => void; style: Record<string, string> }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: Event) => {
      if (!(e.composedPath() as Element[]).some((el) => el instanceof HTMLElement && el.classList?.contains('menu'))) close();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', close, { passive: true, once: true });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', close);
    };
  }, []);
  return (
    <div class="menu" role="menu" style={style}>
      {items.map((it, i) => (
        <>
          {it.separatorBefore && <div class="menu-sep" />}
          <button
            class="menu-item"
            role="menuitem"
            ref={i === 0 ? (el) => el?.focus() : undefined}
            onClick={() => {
              close();
              it.run();
            }}
          >
            {it.icon && <Icon name={it.icon} />}
            <span>{it.label}</span>
          </button>
        </>
      ))}
    </div>
  );
}
