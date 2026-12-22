import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, tapIcon, tapNamed, waitForScene } from './helpers';
import { bootSeeded, countText, expectProfile, finishMatch, hasText, buttonState, startBotMatch, startPractice, tapExact, tapTab } from './support';

// QA_TEST_PLAN §12: challenges (G-1..G-3e) and achievements/leaderboard (G-0). Seeded, local only.

const CHALLENGES = [
  { id: 'win2', progress: 2, claimed: false }, // done, claimable
  { id: 'play5', progress: 1, claimed: false },
  { id: 'bird', progress: 0, claimed: false },
];

async function openChallenges(page: import('@playwright/test').Page) {
  await tap(page, 'challenges');
  await waitForScene(page, 'Challenges');
}

test('Challenges opens from HOME with three daily cards, the weekly one and the pack bar', async ({ page }) => {
  await bootSeeded(page, 'e2e-g1', { eco: { daily: { challenges: CHALLENGES } } });
  await openChallenges(page);
  await expectText(page, 'win 2 duels');
  await expectText(page, 'play 5 duels');
  await expectText(page, 'hit a bird');
  await expectText(page, 'weekly');
  await expectText(page, 'challenge pack');
  await expectText(page, '0/500');
  await expectText(page, 'reward');
});

test('G-3d claiming a finished challenge pays once, adds 15 points and shows DONE', async ({ page }) => {
  await bootSeeded(page, 'e2e-g2', { coins: 100, eco: { daily: { challenges: CHALLENGES } } });
  await openChallenges(page);
  expect(await countText(page, /^claim$/)).toBe(1);
  await tapExact(page, 'claim');
  await expectProfile(page, 'e2e-g2', (p) => p.eco.daily.challenges[0].claimed === true, 'not claimed');
  const p = await savedProfile(page, 'e2e-g2');
  expect(p.coins).toBe(600); // win2 pays 500
  expect(p.eco.points).toBe(15);
  await waitForScene(page, 'Challenges');
  await expectText(page, 'reward claimed! +15 points');
  await expectText(page, '15/500');
  await expectText(page, 'done');
  expect(await buttonState(page, 'claim')).toBe('none');
});

test('G-3c only unfinished daily challenges can be swapped (no swap on finished, claimed or the weekly)', async ({ page }) => {
  await bootSeeded(page, 'e2e-g3', { eco: { daily: { challenges: [CHALLENGES[0], { id: 'play5', progress: 1, claimed: false }, { id: 'bird', progress: 1, claimed: true }] } } });
  await openChallenges(page);
  const n = await page.evaluate(() => {
    let k = 0;
    const walk = (o: any) => {
      if (o.type === 'Image' && o.texture?.key === 'retry' && o.visible !== false) k++;
      (o.list ?? []).forEach(walk);
    };
    (window as any).__game.scene.getScene('Challenges').children.list.forEach(walk);
    return k;
  });
  expect(n).toBe(1); // only "Play 5 duels"
});

test('G-3 / G-3a the free swap asks first; Yes swaps and resets progress; the next swap needs an ad', async ({ page }) => {
  await bootSeeded(page, 'e2e-g4', { eco: { daily: { challenges: CHALLENGES } } });
  await openChallenges(page);
  await tapIcon(page, 'retry');
  await expectText(page, 'replace this challenge');
  await expectText(page, '1 challenge per day for free');
  // Maybe Later: nothing changes.
  await tap(page, 'maybe later');
  await expect.poll(() => hasText(page, 'replace this challenge')).toBe(false);
  expect((await savedProfile(page, 'e2e-g4')).eco.daily.swaps).toBe(0);
  // Yes: the first unfinished card (Play 5 duels, progress 1) is replaced.
  await tapIcon(page, 'retry');
  await tap(page, 'yes');
  await expectProfile(page, 'e2e-g4', (p) => p.eco.daily.swaps === 1, 'swap not counted');
  const p = await savedProfile(page, 'e2e-g4');
  const ids = p.eco.daily.challenges.map((c: any) => c.id);
  expect(ids).not.toContain('play5');
  expect(p.eco.daily.challenges.every((c: any) => c.id !== 'play5')).toBe(true);
  await waitForScene(page, 'Challenges');
  // The second swap is paid by watching an ad, never by gems.
  await tapIcon(page, 'retry');
  await expectText(page, 'watch an ad to replace this challenge');
  await expectText(page, '2 swaps left today');
  expect(p.gems).toBe((await savedProfile(page, 'e2e-g4')).gems);
});

test('G-2 a practice match never advances a challenge or the win record', async ({ page }) => {
  await bootSeeded(page, 'e2e-g5', { eco: { daily: { challenges: CHALLENGES } } });
  await startPractice(page);
  await finishMatch(page, true);
  await expectText(page, 'continue');
  const p = await savedProfile(page, 'e2e-g5');
  expect(p.eco.daily.challenges.map((c: any) => c.progress)).toEqual([2, 1, 0]);
  expect(p.wins).toBe(0);
  expect(p.eco.totals.wins).toBe(0);
});

test('G-1 a counted (bot) match advances play/win challenges and the win record', async ({ page }) => {
  await bootSeeded(page, 'e2e-g6', { eco: { daily: { challenges: [{ id: 'win2', progress: 0, claimed: false }, { id: 'play5', progress: 0, claimed: false }, { id: 'bird', progress: 0, claimed: false }] } } });
  await startBotMatch(page);
  await finishMatch(page, true);
  await expectProfile(page, 'e2e-g6', (p) => p.wins === 1, 'win not recorded');
  const p = await savedProfile(page, 'e2e-g6');
  expect(p.eco.daily.challenges[0].progress).toBe(1);
  expect(p.eco.daily.challenges[1].progress).toBe(1);
  expect(p.eco.totals.wins).toBe(1);
});

test('G-3e a full challenge bar shows OPEN and opening it pays one pack, once', async ({ page }) => {
  await bootSeeded(page, 'e2e-g7', { eco: { points: 40, packsReady: 1, daily: { challenges: CHALLENGES } } });
  await openChallenges(page);
  await expectText(page, /^open$/);
  await tapExact(page, 'open');
  await expectProfile(page, 'e2e-g7', (p) => p.eco.packsReady === 0, 'pack never opened');
  const p = await savedProfile(page, 'e2e-g7');
  expect(p.eco.points).toBe(40); // the overflow is kept
});

test('G-0 Achievements: every achievement is listed; a reached one is claimed for gems once', async ({ page }) => {
  await bootSeeded(page, 'e2e-g8', { gems: 0, eco: { totals: { wins: 1 } } });
  await tapNamed(page, 'tab:Goals');
  await waitForScene(page, 'Goals');
  await tapTab(page, 'achievements');
  await expectText(page, 'first win');
  for (const t of ['first headshot', 'win 10 duels', 'unlock a new archer', 'reach level 10', 'link a google account', 'win 10 friendly duels']) await expectText(page, t);
  expect(await countText(page, /^claim$/)).toBe(1);
  await tapExact(page, 'claim');
  await expectProfile(page, 'e2e-g8', (p) => p.eco.claimedAchievements.includes('win1'), 'not claimed');
  expect((await savedProfile(page, 'e2e-g8')).gems).toBe(5);
  await waitForScene(page, 'Goals');
  await expectText(page, 'claimed');
  expect(await buttonState(page, 'claim')).toBe('none');
});

test('Achievements show progress toward unreached goals', async ({ page }) => {
  await bootSeeded(page, 'e2e-g9', { level: 3, eco: { totals: { wins: 4, headshots: 1 } } });
  await tapNamed(page, 'tab:Goals');
  await waitForScene(page, 'Goals');
  await tapTab(page, 'achievements');
  await expectText(page, '4 / 10');
  await expectText(page, /3 \/ 10\s+·\s+10 gems/); // level 3 of 10
});

test('Leaderboard on a build with no account says so instead of crashing', async ({ page }) => {
  const errors = await bootSeeded(page, 'e2e-g10');
  await tapNamed(page, 'tab:Goals');
  await waitForScene(page, 'Goals');
  await expectText(page, 'coins won online this week');
  await expectText(page, /needs an account|couldn.t load|loading/);
  expect(errors.filter((e) => /pageerror/.test(e))).toEqual([]);
});
