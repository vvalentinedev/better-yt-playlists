import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from '../icons';

/** YouTube-style dialog with backdrop, Escape to close and a focus trap. */
export function Modal(props: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  wide?: boolean;
  onSubmit?: () => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[autofocus], input, select, button.btn.filled, button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        props.onClose();
      } else if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
          (x) => !(x as HTMLButtonElement).disabled,
        );
        if (!f.length) return;
        const active = (el.getRootNode() as ShadowRoot).activeElement;
        if (e.shiftKey && active === f[0]) {
          e.preventDefault();
          f[f.length - 1]!.focus();
        } else if (!e.shiftKey && active === f[f.length - 1]) {
          e.preventDefault();
          f[0]!.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div class="backdrop" role="dialog" aria-modal="true" aria-label={props.title} onPointerDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <form
        ref={ref}
        class={`modal${props.wide ? ' wide' : ''}`}
        aria-label={props.title}
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit?.();
        }}
      >
        <div class="modal-head">
          <div class="modal-title">{props.title}</div>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div class="modal-body">{props.children}</div>
        {props.footer && <div class="modal-foot">{props.footer}</div>}
      </form>
    </div>
  );
}
