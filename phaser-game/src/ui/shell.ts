import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx, startMusic, unlockAudio } from '../audio/sfx';
import { economy } from '../economy';
import { social } from '../social';
import { profile } from '../state/save';
import { openAccount, openSettings } from './modals';
import { COLORS, CSS, gameLabel, ROYAL } from './theme';
import { BLEED_X, BLEED_Y, coverBackground, screenEdges } from './view';
import { archerAvatar, currencyBar, makeIconButton, showQueuedToast, toast } from './widgets';

export type Tab = 'Menu' | 'Archers' | 'Shop' | 'Goals' | 'Friends';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'Menu', label: 'HOME', icon: 'home' },
  { key: 'Archers', label: 'ARCHERS', icon: 'bow' },
  { key: 'Shop', label: 'SHOP', icon: 'gem' },
  { key: 'Goals', label: 'GOALS', icon: 'trophy' },
  { key: 'Friends', label: 'FRIENDS', icon: 'heart' },
];

export const NAV_H = 118;
export const HEADER_H = 130;

/**
 * Shared frame for the meta screens, Cricket League style: header (settings, account, wallet)
 * and a bottom tab bar with badges for things waiting to be claimed.
 */
export function buildShell(scene: Phaser.Scene, active: Tab) {
  coverBackground(scene, scene.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
  scene.cameras.main.fadeIn(220, 10, 14, 28);
  scene.input.once('pointerdown', () => {
    unlockAudio();
    startMusic();
  });

  // Header — hugs the real screen edges on wide phones (ui/view.ts)
  const edge = screenEdges(scene);
  makeIconButton(scene, edge.left + 70, 66, 'gear', 84, () => openSettings(scene)).setDepth(40);
  const acct = makeIconButton(scene, edge.left + 170, 66, 'avatar_p1', 84, () => openAccount(scene)).setDepth(40);
  const img = acct.list[2] as Phaser.GameObjects.Image;
  img.destroy();
  acct.add(archerAvatar(scene, 0, 0, profile.character, 64));
  // Level star on the avatar, Cricket League style.
  const star = scene.add.image(30, 28, 'star').setDisplaySize(50, 50);
  const lv = scene.add.text(30, 29, String(profile.level), gameLabel(profile.level >= 10 ? 20 : 24)).setOrigin(0.5);
  acct.add([star, lv]);
  currencyBar(scene, edge.right - 40, 66, () => goTo(scene, 'Shop')).setDepth(40);

  // Bottom tabs
  const y = GAME_H - NAV_H / 2;
  // Tabs share the full screen width.
  const navL = edge.fullLeft;
  const w = (edge.fullRight - edge.fullLeft) / TABS.length;
  const bar = scene.add.graphics().setDepth(40);
  // The bar runs past the safe area to the real screen edges (ui/view.ts).
  bar.fillStyle(0x000000, 0.4).fillRect(-BLEED_X, GAME_H - NAV_H - 8, GAME_W + 2 * BLEED_X, 8);
  bar.fillStyle(ROYAL.navBgHex, 1).fillRect(-BLEED_X, GAME_H - NAV_H, GAME_W + 2 * BLEED_X, NAV_H + BLEED_Y);
  bar.fillStyle(0xffffff, 0.08).fillRect(-BLEED_X, GAME_H - NAV_H, GAME_W + 2 * BLEED_X, 3);
  const counts = economy.pendingCounts();
  const badgeFor: Partial<Record<Tab, number>> = { Archers: counts.archers, Goals: counts.goals };
  TABS.forEach((t, i) => {
    const x = navL + w * i + w / 2;
    const on = t.key === active;
    if (on) {
      bar.fillStyle(0x258f44, 1).fillRect(navL + w * i, GAME_H - NAV_H - 10, w, NAV_H + 10 + BLEED_Y);
      bar.fillStyle(COLORS.success, 1).fillRect(navL + w * i + 4, GAME_H - NAV_H - 6, w - 8, NAV_H + 6 + BLEED_Y);
      bar.fillStyle(0x7be39a, 1).fillRect(navL + w * i + 4, GAME_H - NAV_H - 6, w - 8, 6);
    } else if (i > 0) {
      bar.fillStyle(0xffffff, 0.08).fillRect(navL + w * i, GAME_H - NAV_H + 16, 2, NAV_H - 32);
    }
    const icon = scene.add.image(x, y - 16, t.icon).setDisplaySize(58, 58).setDepth(41);
    if (!on) icon.setAlpha(0.75);
    scene.add.text(x, y + 34, t.label, gameLabel(28, on ? CSS.white : CSS.secondary)).setOrigin(0.5).setDepth(41);
    // Badge: things waiting to be claimed. FRIENDS updates live (requests and gifts arrive any time).
    const dot = scene.add.circle(x + 42, y - 40, 18, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
    const num = scene.add.text(x + 42, y - 41, '', gameLabel(20)).setOrigin(0.5).setDepth(43);
    const showBadge = (n: number) => {
      dot.setVisible(n > 0);
      num.setVisible(n > 0).setText(String(n));
    };
    if (t.key === 'Friends') {
      showBadge(social.pendingCount());
      const off = social.onChange(() => dot.active && showBadge(social.pendingCount()));
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    } else showBadge(badgeFor[t.key] ?? 0);
    const hit = scene.add.rectangle(x, y, w, NAV_H, 0xffffff, 0.001).setDepth(44).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (on) return;
      Sfx.click();
      goTo(scene, t.key);
    });
  });
  showQueuedToast(scene);
  // A server refusal of a predicted action (rolled back already) — say why.
  const offNotice = economy.onNotice((msg) => toast(scene, msg, CSS.danger));
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
}

export function goTo(scene: Phaser.Scene, key: string, data?: object) {
  scene.cameras.main.fadeOut(160, 10, 14, 28);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data));
}

/** "5h 12m" until the next 00:00 UTC (daily deals and challenges). */
export function untilUtcMidnight(now = Date.now()) {
  const ms = 86_400_000 - (now % 86_400_000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${m}m`;
}
