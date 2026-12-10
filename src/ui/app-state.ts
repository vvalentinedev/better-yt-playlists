/** The FolderStore for the current context, plus a Preact hook to read it. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { State } from '../core/model';
import type { FolderStore } from '../core/store';

let store: FolderStore | null = null;

export function setStore(s: FolderStore) {
  store = s;
}

export function getStore(): FolderStore {
  if (!store) throw new Error('FolderStore not initialized');
  return store;
}

/** Re-renders when the selected value changes (compared by reference). */
export function useAppState<T>(select: (s: State) => T): T {
  const s = getStore();
  const [value, setValue] = useState(() => select(s.get()));
  const selectRef = useRef(select);
  selectRef.current = select;
  useEffect(() => {
    const update = (state: State) => {
      const next = selectRef.current(state);
      setValue((prev) => (Object.is(prev, next) ? prev : next));
    };
    update(s.get());
    return s.subscribe(update);
  }, [s]);
  return value;
}
