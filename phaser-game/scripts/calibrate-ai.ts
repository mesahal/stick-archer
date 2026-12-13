// Prints the simulated win rate of a style bot against the Normal AI for several skills.
// Run: npm run calibrate:ai. With CAL set it tries those CALIBRATION values without editing the file. Adjust CALIBRATION in
// src/game/playStyle.ts until every skill is within ±3 points of its target.
import { winRateVsNormal } from '../src/game/duelSim';
import { CALIBRATION } from '../src/game/playStyle';

// CAL="tolLo tolHi mistimeLo mistimeHi reactLo reactHi [uids matches]" npm run calibrate:ai
const a = (process.env.CAL ?? '').split(/\s+/).filter(Boolean).map(Number);
if (a.length >= 6) {
  CALIBRATION.tolerance = [a[0]!, a[1]!];
  CALIBRATION.mistime = [a[2]!, a[3]!];
  CALIBRATION.reaction = [a[4]!, a[5]!];
}
const nUid = a[6] ?? 40;
const nMatch = a[7] ?? 20;
const uids = Array.from({ length: nUid }, (_, i) => `cal${i}`);
console.log(`tolerance ${CALIBRATION.tolerance}  mistime ${CALIBRATION.mistime}  reaction ${CALIBRATION.reaction}`);
for (const skill of [0.42, 0.52, 0.62]) {
  const rate = winRateVsNormal(skill, uids, nMatch, 5);
  console.log(`  skill ${skill.toFixed(2)} -> wins ${(rate * 100).toFixed(1)}%  (off by ${((rate - skill) * 100).toFixed(1)})`);
}
