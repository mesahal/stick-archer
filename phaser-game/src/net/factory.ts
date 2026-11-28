import { account } from '../account/account';
import { Hub } from './hub';
import { HubClient, HubLink, memoryLink } from './hubClient';
import { PhotonClient } from './photonClient';
import { createLbc } from './photonSdk';
import { PLAYER_TTL_MS, PROTOCOL_VERSION } from './protocol';
import type { NetClient } from './types';

/** Every player uses this Photon region (Chennai), so a small player base isn't split. */
export const PHOTON_REGION = 'in';

/**
 * Picks the realtime backend.
 *
 * - Photon (production): whenever VITE_PHOTON_APP_ID is set, unless the URL has `?net=local`.
 *   Photon admits only players whose Firebase login photonAuth has checked.
 * - Local hub in a SharedWorker (`?net=local`, or no App ID): every tab on this machine shares
 *   one server, so two tabs can play each other offline.
 * - In-page hub: browsers without SharedWorker; nobody else can join, so matchmaking falls back
 *   to the bot.
 */
export function createNetClient(): NetClient {
  const client: NetClient & { disconnect(): void } = usePhoton()
    ? new PhotonClient(() => createLbc(import.meta.env.VITE_PHOTON_APP_ID as string, PROTOCOL_VERSION), {
        region: PHOTON_REGION,
        getToken: () => account.idToken(),
        rejoinWindowMs: PLAYER_TTL_MS,
      })
    : new HubClient(typeof SharedWorker !== 'undefined' ? sharedWorkerLink : memoryLink(inPageHub()), () => Date.now(), PLAYER_TTL_MS);
  // Network + referee clock, independent of Phaser's render loop (which stops in background tabs).
  let last = performance.now();
  const pump = setInterval(() => {
    const now = performance.now();
    client.update(now - last);
    last = now;
  }, 50);
  const disconnect = client.disconnect.bind(client);
  client.disconnect = () => {
    clearInterval(pump);
    disconnect();
  };
  // Handle for manual testing (hub: __net.conditions.blackout = true simulates a dead connection).
  (window as unknown as { __net: NetClient }).__net = client;
  return client;
}

/** Photon when the App ID is set, unless `?net=local` asks for the local hub. */
export function usePhoton() {
  if (!import.meta.env.VITE_PHOTON_APP_ID) return false;
  return new URLSearchParams(globalThis.location?.search ?? '').get('net') !== 'local';
}

function sharedWorkerLink(): HubLink {
  const worker = new SharedWorker(new URL('./hubWorker.ts', import.meta.url), { type: 'module', name: 'stickarcher-hub' });
  const port = worker.port;
  port.start();
  return {
    send: (m) => port.postMessage(m),
    onMessage: (fn) => {
      port.onmessage = (e) => fn(e.data);
    },
    close: () => {
      port.postMessage({ op: '__close' });
      port.close();
    },
  };
}

let pageHub: Hub | null = null;
function inPageHub() {
  if (!pageHub) {
    pageHub = new Hub();
    const h = pageHub;
    setInterval(() => h.tick(), 250);
  }
  return pageHub;
}
