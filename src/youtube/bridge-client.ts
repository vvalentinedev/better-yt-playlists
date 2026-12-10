import { log } from '../lib/log';
import { BRIDGE_EVENT, type BridgeMessage } from './innertube';

type Handler<T extends BridgeMessage['type']> = (msg: Extract<BridgeMessage, { type: T }>) => void;
const handlers = new Map<string, Set<(m: BridgeMessage) => void>>();
let listening = false;

function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener(BRIDGE_EVENT, (e) => {
    const detail = (e as CustomEvent).detail;
    if (typeof detail !== 'string') return;
    let msg: BridgeMessage;
    try {
      msg = JSON.parse(detail);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    log.debug('bridge', msg);
    for (const h of handlers.get(msg.type) ?? []) {
      try {
        h(msg);
      } catch (err) {
        log.error('bridge handler failed', err);
      }
    }
  });
}

/** Subscribe to messages from the MAIN-world bridge. */
export function onBridge<T extends BridgeMessage['type']>(type: T, handler: Handler<T>): () => void {
  listen();
  let set = handlers.get(type);
  if (!set) handlers.set(type, (set = new Set()));
  const h = handler as (m: BridgeMessage) => void;
  set.add(h);
  return () => set!.delete(h);
}
