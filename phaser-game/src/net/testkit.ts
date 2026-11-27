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
  const step = async (ms: number, frame = 50) => {
    for (let e = 0; e < ms; e += frame) {
      t += frame;
      hub.tick();
      clients.forEach((c) => c.update(frame));
      await Promise.resolve();
    }
  };
  return { hub, client, step, now };
}

