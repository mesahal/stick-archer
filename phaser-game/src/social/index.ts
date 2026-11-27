import { account } from '../account/account';
import { economy } from '../economy';
import type { EcoRequest } from '../economy/protocol';
import { nowMs, profile } from '../state/save';
import { SocialClient } from './client';

/** The game's friends client (BootScene starts it). */
export const social = new SocialClient({
  call: (action, args) => economy.call(action as EcoRequest['action'], args),
  serverMode: () => economy.serverMode,
  name: () => profile.displayName,
  now: nowMs,
  account,
});
export type { LiveInvite, PresenceState } from './client';
