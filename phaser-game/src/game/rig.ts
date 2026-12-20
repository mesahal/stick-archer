// src/game/rig.ts
import { SWAY } from '../config';
import { clamp, lerp } from '../util/math';

/**
 * The archer's body as a small rig, in sprite canvas px (360x480, y down), facing right. Angles are degrees, clockwise on
 * screen; a positive aimDeg aims up. Pure: Phaser never enters here. Visual only.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface RigDef {
  /** Pivot of the torso lean (hips). */
  waist: Pt;
  /** Pivot of the head turn, rest pose. */
  neck: Pt;
  frontShoulder: Pt;
  backShoulder: Pt;
  /** Where the string wrist rests at full draw, relative to the neck. */
  cheek: Pt;
  /** Direction of the front arm in the rest sprite, degrees above horizontal (the charge art is not exactly level). */
  restArmDeg: number;
  frontUpperLen: number;
  frontForeLen: number;
  backUpperLen: number;
  backForeLen: number;
  /** Wrist to the middle of the fist, along the forearm (the bow is held there; the string hand ends there). */
  frontHandLen: number;
  backHandLen: number;
}
export type RigPoseName = 'idle' | 'charge' | 'fire';
export interface RigInput {
  aimDeg: number;
  pose: RigPoseName;
  /** 0 = string at the bow, 1 = full draw. */
  charge01: number;
}
export interface RigPose {
  torsoDeg: number;
  headDeg: number;
  neck: Pt;
  frontShoulder: Pt;
  frontElbow: Pt;
  /** Front wrist. */
  grip: Pt;
  /** Middle of the front fist: where the bow is held. */
  fist: Pt;
  backShoulder: Pt;
  backElbow: Pt;
  /** Back wrist. */
  draw: Pt;
  /** Middle of the back hand: where the string is pulled. */
  hand: Pt;
  bowTiltDeg: number;
}

export const AIM_MID = (SWAY.minDeg + SWAY.maxDeg) / 2;
/** Degrees the torso leans back per degree of aim above the middle (forward when below). */
export const TORSO_GAIN = 0.12;
export const HEAD_GAIN = 0.2;
/** The painted arm covers less angle than the shot (the sway is wide); 0.6 keeps it believable. */
export const ARM_GAIN = 0.6;
/** Fraction of full arm length the front fist is held at when aiming. */
export const REACH = 0.99;

const rad = (d: number) => (d * Math.PI) / 180;

export const boneDeg = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

export function rotateAbout(p: Pt, c: Pt, deg: number): Pt {
  const r = rad(deg);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(r) - dy * Math.sin(r), y: c.y + dx * Math.sin(r) + dy * Math.cos(r) };
}

/** Two-bone IK: the elbow for a shoulder and a target; the target is pulled in to the arm's reach. `bend` +1 puts the elbow below the line. */
export function twoBone(shoulder: Pt, target: Pt, l1: number, l2: number, bend: 1 | -1): { elbow: Pt; hand: Pt } {
  const dx = target.x - shoulder.x;
  const dy = target.y - shoulder.y;
  const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.001, l1 + l2 - 0.001);
  const base = Math.atan2(dy, dx);
  // Law of cosines: the angle at the shoulder between the upper arm and the shoulder-target line.
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const up = base + bend * a;
  const elbow = { x: shoulder.x + Math.cos(up) * l1, y: shoulder.y + Math.sin(up) * l1 };
  const hand = { x: shoulder.x + Math.cos(base) * d, y: shoulder.y + Math.sin(base) * d };
  return { elbow, hand };
}

export function solveRig(def: RigDef, input: RigInput): RigPose {
  const rel = input.aimDeg - AIM_MID;
  const torsoDeg = -TORSO_GAIN * rel;
  const headDeg = -HEAD_GAIN * rel;
  const rot = (p: Pt) => rotateAbout(p, def.waist, torsoDeg);
  const neck = rot(def.neck);
  const frontShoulder = rot(def.frontShoulder);
  const backShoulder = rot(def.backShoulder);

  // Idle is the ready stance: the drawn pose with the string still at the bow, so the archer sways the same way before and during a draw.
  const armDeg = def.restArmDeg + ARM_GAIN * rel;
  const reach = (def.frontUpperLen + def.frontForeLen) * REACH;
  const dir = { x: Math.cos(rad(armDeg)), y: -Math.sin(rad(armDeg)) };
  const gripTarget = { x: frontShoulder.x + dir.x * reach, y: frontShoulder.y + dir.y * reach };
  const front = twoBone(frontShoulder, gripTarget, def.frontUpperLen, def.frontForeLen, 1);

  const cheek = rotateAbout({ x: neck.x + def.cheek.x, y: neck.y + def.cheek.y }, neck, headDeg);
  const t = input.pose === 'fire' ? 0 : clamp(input.charge01, 0, 1);
  const drawTarget: Pt = { x: lerp(front.hand.x, cheek.x, t), y: lerp(front.hand.y, cheek.y, t) };
  // The back elbow points out behind the archer (to the left when facing right), above the line is wrong for this art.
  const back = twoBone(backShoulder, drawTarget, def.backUpperLen, def.backForeLen, -1);

  // The bow stands perpendicular to the arm's line, so a higher aim tilts it back.
  const bowTiltDeg = -(armDeg - def.restArmDeg);
  const along = (from: Pt, to: Pt, len: number): Pt => {
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: to.x + ((to.x - from.x) / d) * len, y: to.y + ((to.y - from.y) / d) * len };
  };
  return {
    torsoDeg,
    headDeg,
    neck,
    frontShoulder,
    frontElbow: front.elbow,
    grip: front.hand,
    fist: along(front.elbow, front.hand, def.frontHandLen),
    backShoulder,
    backElbow: back.elbow,
    draw: back.hand,
    hand: along(back.elbow, back.hand, def.backHandLen),
    bowTiltDeg,
  };
}
