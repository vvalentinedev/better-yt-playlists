/**
 * Minimal key/value storage abstraction, so the store can run against
 * `browser.storage.local` in the extension and an in-memory map in tests.
 */
export interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** Called with changed keys and their new values (undefined = removed). Returns an unsubscribe function. */
  onChanged(listener: (changes: Record<string, unknown>) => void): () => void;
}

/** In-memory storage, used in tests. Notifies listeners the way storage.onChanged does. */
export class MemoryStorage implements StorageArea {
  data: Record<string, unknown> = {};
  private listeners = new Set<(c: Record<string, unknown>) => void>();

  constructor(initial: Record<string, unknown> = {}) {
    this.data = structuredClone(initial);
  }
  async get(keys: string[]) {
    const out: Record<string, unknown> = {};
    for (const k of keys) if (k in this.data) out[k] = structuredClone(this.data[k]);
    return out;
  }
  async set(items: Record<string, unknown>) {
    Object.assign(this.data, structuredClone(items));
    this.emit(structuredClone(items));
  }
  async remove(keys: string[]) {
    const changes: Record<string, unknown> = {};
    for (const k of keys) {
      delete this.data[k];
      changes[k] = undefined;
    }
    this.emit(changes);
  }
  onChanged(listener: (c: Record<string, unknown>) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private emit(changes: Record<string, unknown>) {
    for (const l of this.listeners) l(changes);
  }
}
