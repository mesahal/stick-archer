/// <reference lib="webworker" />
/**
 * SharedWorker hosting the local Hub, so every tab of the game on this machine shares one
 * "server" — two tabs can play an online duel without Photon (development and testing).
 */
import { Hub, ToHub } from './hub';

const hub = new Hub();
setInterval(() => hub.tick(), 250);

const scope = self as unknown as { onconnect: (e: MessageEvent) => void };
scope.onconnect = (e: MessageEvent) => {
  const port = e.ports[0];
  const session = hub.connect((m) => port.postMessage(m));
  port.onmessage = (ev: MessageEvent<ToHub | { op: '__close' }>) => {
    if (ev.data.op === '__close') session.close();
    else session.receive(ev.data as ToHub);
  };
  port.start();
};
