import type { ActorInfo } from './hub';
import type { NetMsg } from './protocol';

export type { ActorInfo };

export type ConnectionState = 'offline' | 'connecting' | 'online' | 'reconnecting' | 'lost';

export interface NetEvents {
  message: (from: number, msg: NetMsg) => void;
  actorJoined: (actor: ActorInfo) => void;
  /** inactive = dropped but may rejoin within the TTL; false = gone for good. */
  actorLeft: (actorId: number, inactive: boolean) => void;
  actorRejoined: (actorId: number) => void;
  masterChanged: (master: number) => void;
  props: (props: Record<string, unknown>) => void;
  connection: (state: ConnectionState) => void;
  /** We (re)entered a room: fresh actor list and props. */
  joined: (info: { roomId: string; actorId: number; actors: ActorInfo[]; created: boolean; rejoin: boolean }) => void;
  /** After every update(): lets match logic run on the network clock, not the render loop. */
  tick: (dtMs: number) => void;
}

/**
 * What the game needs from a realtime service. Implemented by HubClient (local hub: tests and
 * two-tab dev play) and, with credentials, by PhotonClient. Game code never talks to Photon
 * directly.
 */
export interface NetClient {
  readonly connection: ConnectionState;
  readonly actorId: number;
  readonly roomId: string | null;
  isMaster(): boolean;
  /** Shared clock (ms) — the server's time, estimated locally. */
  serverTime(): number;
  actors(): ActorInfo[];
  roomProps(): Record<string, unknown>;
  /** Round-trip time estimate in ms. */
  rtt(): number;

  connect(userId: string): Promise<void>;
  joinRandomOrCreate(opts: { version: string; ttlMs: number; props: Record<string, unknown> }): Promise<{ created: boolean }>;
  /** Stop new players joining (before a bot match starts — edge case M1/M2). */
  closeRoom(): void;
  send(msg: NetMsg): void;
  setProps(props: Record<string, unknown>): void;
  leave(): void;
  disconnect(): void;

  on<K extends keyof NetEvents>(event: K, fn: NetEvents[K]): () => void;
  /**
   * Drive timers (heartbeat, latency queue, reconnect). Called by a timer independent of the
   * render loop (net/factory.ts), so a backgrounded tab keeps its connection like Photon does.
   */
  update(dtMs: number): void;
}
