import type { Pt, RigDef } from './rig';

/**
 * Per-archer rig data. The parts are cropped pieces of a Flow "puppet parts sheet" (public/assets/rig/<art>/<part>.png, made by
 * scripts/extract-parts.py). Coordinates below are written in SHEET px (the 896x1200 sheet, public/assets/rig_src/<art>/parts_sheet.png)
 * so they can be read straight off the sheet; `build` turns them into crop px for the images and into sprite-canvas px
 * (360x480, feet at x=187, y=450) for the rig. "front" is the bow arm, "back" the string arm.
 */
export type PartName = 'legs' | 'torso' | 'head' | 'backUpper' | 'backFore' | 'frontUpper' | 'frontFore';
export interface PartDef {
  name: PartName;
  /** Pivot inside the cropped image, px. */
  pivot: Pt;
  /** Canvas px per image px. */
  scale: number;
  /** Draw order, low first. */
  z: number;
  /** Fixed canvas position of the pivot (legs, torso); arms and head are placed by the rig. */
  joint?: Pt;
}
export interface RigData {
  def: RigDef;
  parts: PartDef[];
}

interface SheetPart {
  crop: Pt;
  pivot: Pt;
  scale: number;
  z: number;
  joint?: Pt;
}

interface SheetRig {
  parts: Record<PartName, SheetPart>;
  /** Bone lengths on the sheet, px: shoulder to elbow, elbow to the middle of the fist. */
  arms: { front: { upper: number; fore: number }; back: { upper: number; fore: number } };
  /** Points on the torso piece, in sheet px (the shoulder sockets where the arms hang from). */
  torso: { frontShoulder: Pt; backShoulder: Pt };
  /** Head pivot (neck) in the canvas, and the string hand's rest relative to it. */
  neck: Pt;
  cheek: Pt;
}

function build(s: SheetRig): RigData {
  const T = s.parts.torso;
  const waistC = T.joint!;
  const parts = (Object.keys(s.parts) as PartName[]).map((name) => {
    const p = s.parts[name];
    return { name, pivot: { x: p.pivot.x - p.crop.x, y: p.pivot.y - p.crop.y }, scale: p.scale, z: p.z, joint: p.joint };
  });
  // Torso points in sheet px -> canvas px around the waist pivot.
  const tc = (p: Pt): Pt => ({ x: waistC.x + (p.x - T.pivot.x) * T.scale, y: waistC.y + (p.y - T.pivot.y) * T.scale });
  const fa = s.arms.front;
  const ba = s.arms.back;
  return {
    def: {
      waist: waistC,
      neck: s.neck,
      frontShoulder: tc(s.torso.frontShoulder),
      backShoulder: tc(s.torso.backShoulder),
      cheek: s.cheek,
      restArmDeg: 0,
      frontUpperLen: fa.upper * s.parts.frontUpper.scale,
      frontForeLen: fa.fore * s.parts.frontFore.scale,
      backUpperLen: ba.upper * s.parts.backUpper.scale,
      backForeLen: ba.fore * s.parts.backFore.scale,
      frontHandLen: 0,
      backHandLen: 0,
    },
    parts,
  };
}

/** Archers that have body parts; others keep the single sprite. */
export const RIGS: Record<string, RigData> = {
  adventurer: build({
    parts: {
      head: { crop: { x: 82, y: 47 }, pivot: { x: 178, y: 300 }, scale: 0.37, z: 3 },
      torso: { crop: { x: 16, y: 320 }, pivot: { x: 215, y: 680 }, scale: 0.36, z: 4, joint: { x: 196, y: 236 } },
      legs: { crop: { x: 344, y: 628 }, pivot: { x: 457, y: 640 }, scale: 0.29, z: 0, joint: { x: 190, y: 305 } },
      backUpper: { crop: { x: 456, y: 87 }, pivot: { x: 510, y: 142 }, scale: 0.2, z: 5 },
      backFore: { crop: { x: 603, y: 248 }, pivot: { x: 654, y: 299 }, scale: 0.28, z: 6 },
      frontUpper: { crop: { x: 458, y: 411 }, pivot: { x: 513, y: 468 }, scale: 0.3, z: 1 },
      frontFore: { crop: { x: 612, y: 575 }, pivot: { x: 665, y: 631 }, scale: 0.31, z: 2 },
    },
    arms: {
      front: { upper: 262, fore: 150 },
      back: { upper: 265, fore: 136 },
    },
    torso: { frontShoulder: { x: 230, y: 500 }, backShoulder: { x: 170, y: 515 } },
    neck: { x: 198, y: 134 },
    cheek: { x: 10, y: -10 },
  }),
};

export const rigFor = (art: string): RigData | undefined => RIGS[art];

/** The parts rig is off unless the page is opened with `?rig=1` (the lean-with-platform look is the default; see DECISIONS). */
export const rigOn = () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('rig') === '1';
