import { Hub } from './hub';
import { HubClient, HubLink, memoryLink } from './hubClient';
import { PLAYER_TTL_MS } from './protocol';
import type { NetClient } from './types';

/**
 * Picks the realtime backend.
 *
 * - Photon (production): used once VITE_PHOTON_APP_ID is set — adapter still to be added
 *   (docs/ONLINE_AND_ACCOUNTS.md §6); until then this falls through to the local hub.
 * - Local hub in a SharedWorker: every tab on this machine shares one server, so two tabs can
 *   play each other. This is what runs today.
 * - In-page hub: browsers without SharedWorker; nobody else can join, so matchmaking falls back
 *   to the bot.
 */
export function createNetClient(): NetClient {
  const photonAppId = import.meta.env.VITE_PHOTON_APP_ID as string | undefined;
  if (photonAppId) {
    console.warn('[net] VITE_PHOTON_APP_ID is set but the Photon adapter is not built yet — using the local hub.');
  }
  const link = typeof SharedWorker !== 'undefined' ? sharedWorkerLink : memoryLink(inPageHub());
  const client = new HubClient(link, () => Date.now(), PLAYER_TTL_MS);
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
  // Handle for manual testing: __net.conditions.blackout = true simulates a dead connection.
  (window as unknown as { __net: NetClient }).__net = client;
  return client;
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
