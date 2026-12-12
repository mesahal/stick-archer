import { Hub } from './hub';
import { HubClient, memoryLink } from './hubClient';
import { PLAYER_TTL_MS } from './protocol';

/** Fake clock + a stepper that advances hub and clients together. */
export function makeNet() {
  let t = 1_000_000;
  const now = () => t;
  const hub = new Hub(now);
  const clients: HubClient[] = [];
  const client = () => {
    const c = new HubClient(memoryLink(hub), now, PLAYER_TTL_MS);
    clients.push(c);
    return c;
  };
  // A frozen client is a backgrounded app: its timers don't run while the hub's clock does.
  const frozen = new Map<HubClient, number>();
  const step = async (ms: number, frame = 50) => {
    for (let e = 0; e < ms; e += frame) {
      t += frame;
      hub.tick();
      clients.forEach((c) => !frozen.has(c) && c.update(frame));
      await Promise.resolve();
    }
  };
  const freeze = (c: HubClient) => void frozen.set(c, t);
  /** Resume like net/factory.ts's pump: one update carrying the whole time spent frozen. */
  const thaw = (c: HubClient) => {
    const since = frozen.get(c);
    frozen.delete(c);
    if (since !== undefined) c.update(t - since);
  };
  return { hub, client, step, now, freeze, thaw };
}

