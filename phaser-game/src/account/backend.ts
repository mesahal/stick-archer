import type { EcoTransport } from '../economy/remote';
import type { CloudProfile } from './merge';

export interface AccountUser {
  uid: string;
  isAnonymous: boolean;
  email: string | null;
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
  /** Calls the `eco` Cloud Function as the signed-in user. */
  ecoTransport(): EcoTransport;
}
