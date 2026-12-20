// src/game/rigData.ts
import type { Pt, RigDef } from './rig';

export type PartName = 'legs' | 'torso' | 'head' | 'backUpper' | 'backFore' | 'frontUpper' | 'frontFore';
export interface PartDef {
  name: PartName;
  /** Pivot in canvas px: the joint this part turns about (rest pose). */
  joint: Pt;
  /** Draw order, low first. */
  z: number;
}
export interface RigData {
  def: RigDef;
  joints: { frontElbow: Pt; frontWrist: Pt; backElbow: Pt; backWrist: Pt; hip: Pt };
  parts: PartDef[];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function build(j: { waist: Pt; neck: Pt; frontShoulder: Pt; frontElbow: Pt; frontWrist: Pt; frontFist: Pt; backShoulder: Pt; backElbow: Pt; backWrist: Pt; backHand: Pt; hip: Pt }): RigData {
  return {
    def: {
      waist: j.waist,
      neck: j.neck,
      frontShoulder: j.frontShoulder,
      backShoulder: j.backShoulder,
      cheek: { x: j.backWrist.x - j.neck.x, y: j.backWrist.y - j.neck.y },
      restArmDeg: (Math.atan2(-(j.frontWrist.y - j.frontShoulder.y), j.frontWrist.x - j.frontShoulder.x) * 180) / Math.PI,
      frontUpperLen: dist(j.frontShoulder, j.frontElbow),
      frontForeLen: dist(j.frontElbow, j.frontWrist),
      backUpperLen: dist(j.backShoulder, j.backElbow),
      backForeLen: dist(j.backElbow, j.backWrist),
      frontHandLen: dist(j.frontWrist, j.frontFist),
      backHandLen: dist(j.backWrist, j.backHand),
    },
    joints: { frontElbow: j.frontElbow, frontWrist: j.frontWrist, backElbow: j.backElbow, backWrist: j.backWrist, hip: j.hip },
    parts: [
      { name: 'legs', joint: j.hip, z: 0 },
      { name: 'torso', joint: j.waist, z: 1 },
      { name: 'head', joint: j.neck, z: 2 },
      { name: 'backUpper', joint: j.backShoulder, z: 3 },
      { name: 'frontUpper', joint: j.frontShoulder, z: 4 },
      { name: 'frontFore', joint: j.frontElbow, z: 5 },
      { name: 'backFore', joint: j.backElbow, z: 6 },
    ],
  };
}

/** Archers that have body parts (public/assets/rig/<art>/<part>.png); others keep the single sprite. */
export const RIGS: Record<string, RigData> = {
  adventurer: build({
    waist: { x: 200, y: 236 },
    neck: { x: 192, y: 138 },
    frontShoulder: { x: 207, y: 152 },
    frontElbow: { x: 251, y: 151 },
    frontWrist: { x: 297, y: 150 },
    frontFist: { x: 314, y: 151 },
    backShoulder: { x: 182, y: 162 },
    backElbow: { x: 92, y: 152 },
    backWrist: { x: 148, y: 136 },
    backHand: { x: 165, y: 132 },
    hip: { x: 200, y: 318 },
  }),
};

export const rigFor = (art: string): RigData | undefined => RIGS[art];
