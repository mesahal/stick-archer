import type { ArcherId } from '../economy/data';
import type { EcoTransport } from '../economy/remote';
import type { Leaderboard } from '../economy/league';
import type { Invite, SocialDoc } from '../economy/social';
import type { CloudProfile } from './merge';

export interface AccountUser {
  uid: string;
  isAnonymous: boolean;
  email: string | null;
  /** Profile photo from the linked Google account (null for guests or when Google has none). */
  photoURL?: string | null;
}

/** presence/{uid}: name/state/at from the player, level/archer/power from the server. */
export interface Presence {
  name: string;
  state: 'online' | 'match';
  /** Epoch ms of the last heartbeat. */
  at: number;
  level?: number;
  archer?: ArcherId;
  power?: number;
}

export type LinkResult =
  | { kind: 'linked' }
  | { kind: 'cancelled' }
  /** This Google account already belongs to another player id (A1). `pending` resolves it. */
  | { kind: 'conflict'; pending: unknown }
  | { kind: 'error'; message: string };

/**
 * What account.ts needs from an identity + storage provider. firebaseBackend.ts implements it;
 * a fake can implement it for tests.
 */
export interface AccountBackend {
  /** Called with the signed-in user whenever it changes (null while signed out). */
  onUser(fn: (u: AccountUser | null) => void): void;
  /** Signs in as a guest if nobody is signed in. */
  ensureSignedIn(): Promise<void>;
  linkGoogle(): Promise<LinkResult>;
  /** Sign in to the Google account from a conflict (abandons the current guest id). */
  signInPending(pending: unknown): Promise<void>;
  signOut(): Promise<void>;
  /** Deletes the cloud save, the server economy and the login (re-authenticates if the provider requires it). */
  deleteAccount(uid: string): Promise<void>;
  /**
   * Atomically read-modify-write `profiles/{uid}`. Returns what was written and the server's
   * clock at that moment.
   */
  transact(uid: string, fn: (cloud: CloudProfile | null) => CloudProfile): Promise<{ data: CloudProfile; serverTime: number }>;
  /** The signed-in user's Firebase ID token (Photon verifies it through photonAuth); null if signed out. */
  idToken(): Promise<string | null>;
  /** Calls the `eco` Cloud Function as the signed-in user. */
  ecoTransport(): EcoTransport;
  /** Heartbeat: my name and state, stamped with the server's time. */
  setPresence(uid: string, p: { name: string; state: 'online' | 'match' }): Promise<void>;
  readPresence(uids: string[]): Promise<Record<string, Presence>>;
  /** This week's top rows plus my own row and rank (economy/league.ts); `week` (a `w####` key) reads a closed week instead. */
  readLeaderboard(uid: string | null, week?: string): Promise<Leaderboard>;
  /** Open challenges sent to me, live. Returns an unsubscribe function. */
  watchInvites(uid: string, fn: (invites: (Invite & { id: string })[]) => void): () => void;
  /** My social doc, live. */
  watchSocial(uid: string, fn: (d: SocialDoc | null) => void): () => void;
  /** One invite, live (the challenger waits on it). */
  watchInvite(id: string, fn: (inv: Invite | null) => void): () => void;
  /** `devices/{uid}`, live: the device that holds the account (one device per account). */
  watchDevice?(uid: string, fn: (device: string | null) => void): () => void;
  /** `config/features`, live: the owner's game-wide switches (state/features.ts); null when the doc is missing. */
  watchFeatures?(fn: (raw: unknown) => void): () => void;
}
