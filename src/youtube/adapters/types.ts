import type { Route } from '../navigation';

/**
 * A page adapter owns everything we inject into one YouTube view. `update` is called on
 * every route change and must be idempotent; `stop` removes everything it added.
 */
export interface Adapter {
  name: string;
  update(route: Route): void;
  stop(): void;
}

/** Run `fn`, logging instead of throwing: an adapter failure must never break YouTube. */
export function guard<A extends unknown[]>(name: string, fn: (...args: A) => void) {
  return (...args: A) => {
    try {
      fn(...args);
    } catch (e) {
      console.error(`[btyp] ${name} failed`, e);
    }
  };
}
