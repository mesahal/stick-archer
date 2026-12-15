// src/game/ghostTrail.ts
import type { Seat } from '../net/protocol';
import type { Vec } from '../util/math';

/** The faint path of each side's last arrow, so a player can see how the wind bent it. */
export const GHOST = { every: 3, maxPoints: 160 } as const;

interface Live {
  seat: Seat;
  pts: Vec[];
  n: number;
}

export class GhostTrails {
  private live = new Map<string, Live>();
  private done: [Vec[], Vec[]] = [[], []];

  begin(shotId: string, seat: Seat, at: Vec) {
    this.live.set(shotId, { seat, pts: [{ ...at }], n: 0 });
  }

  add(shotId: string, at: Vec) {
    const l = this.live.get(shotId);
    if (!l) return;
    if (++l.n % GHOST.every !== 0) return;
    if (l.pts.length >= GHOST.maxPoints - 1) return; // keep room for the end point
    l.pts.push({ ...at });
  }

  end(shotId: string, at?: Vec) {
    const l = this.live.get(shotId);
    if (!l) return;
    this.live.delete(shotId);
    if (at) l.pts.push({ ...at });
    this.done[l.seat] = l.pts;
  }

  last(seat: Seat): readonly Vec[] {
    return this.done[seat];
  }

  clear() {
    this.live.clear();
    this.done = [[], []];
  }
}
