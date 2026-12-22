import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx, unlockAudio } from '../audio/sfx';
import { economy } from '../economy';
import { social } from '../social';
import { profile } from '../state/save';
import { openProfile, openSettings } from './modals';
import { COLORS, CSS, gameLabel, ROYAL } from './theme';
import { BLEED_X, BLEED_Y, coverBackground, onEdgesChange, pinToEdge, screenEdges } from './view';
import { bowArrowTexture } from './paint';
import { currencyBar, makeIconButton, profileTile, showQueuedToast, toast } from './widgets';

export type Tab = 'Menu' | 'Archers' | 'Shop' | 'Goals' | 'Friends';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'Menu', label: 'HOME', icon: 'home' },
  { key: 'Archers', label: 'ARCHERS', icon: 'bow' },
  { key: 'Shop', label: 'SHOP', icon: 'gem' },
  { key: 'Goals', label: 'RANK', icon: 'trophy' },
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
  scene.input.once('pointerdown', () => unlockAudio());

  // Header — hugs the real screen edges on wide phones, and follows them on resize (ui/view.ts)
  const edge = screenEdges(scene);
  // Profile tile first (Google photo or archer portrait), then settings — Cricket League order.
  const acct = profileTile(scene, edge.left + 62, 66, 96, () => openProfile(scene)).setDepth(40);
  const gear = makeIconButton(scene, edge.left + 172, 66, 'gear', 84, () => openSettings(scene)).setDepth(40);
  const wallet = currencyBar(scene, edge.right - 40, 66, () => goTo(scene, 'Shop')).setDepth(40);
  pinToEdge(scene, 'left', gear, acct);
  pinToEdge(scene, 'right', wallet);
  pinToEdge(scene, 'top', gear, acct, wallet);

  // Bottom tabs share the screen width and sit on the real bottom edge, so a resize rebuilds them.
  let nav = buildNav(scene, active);
  onEdgesChange(scene, () => {
    nav.destroy();
    nav = buildNav(scene, active);
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => nav.off());

  showQueuedToast(scene);
  // A server refusal of a predicted action (rolled back already) — say why.
  const offNotice = economy.onNotice((msg) => toast(scene, msg, CSS.danger));
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
  offlineBanner(scene);
  // A purchase Google refunded was taken back (server clawback): say so once.
  const refunded = profile.eco.refunds.gems;
  if (refunded > 0) {
    toast(scene, `A purchase was refunded; ${refunded} gems were removed`, CSS.danger);
    economy.ackRefund();
  }
}

/**
 * A thin red strip along the top edge while the device is offline or the server is unreachable, so
 * a button that can't work (switching archer, claiming, upgrading) isn't a silent no-op.
 */
function offlineBanner(scene: Phaser.Scene) {
  if (!economy.serverMode) return;
  const bar = scene.add.rectangle(GAME_W / 2, 15, GAME_W + 2 * BLEED_X, 30, 0xc62828, 0.95).setDepth(60);
  const label = scene.add.text(GAME_W / 2, 15, 'No connection — changes need internet', gameLabel(20)).setOrigin(0.5).setDepth(61);
  pinToEdge(scene, 'top', bar, label);
  const sync = () => {
    const off = economy.isDown || navigator.onLine === false;
    bar.setVisible(off);
    label.setVisible(off);
  };
  sync();
  const offConn = economy.onConnection(sync);
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    offConn();
    window.removeEventListener('online', sync);
    window.removeEventListener('offline', sync);
  });
}

/** The bottom tab bar, laid out across the current screen width. */
function buildNav(scene: Phaser.Scene, active: Tab) {
  const edge = screenEdges(scene);
  const objs: Phaser.GameObjects.GameObject[] = [];
  let off = () => {};
  // The bar sits on the real bottom edge (lower than 1080 on screens narrower than 16:9).
  const bottom = edge.bottom;
  const y = bottom - NAV_H / 2;
  // Tabs share the full screen width.
  const navL = edge.fullLeft;
  const w = (edge.fullRight - edge.fullLeft) / TABS.length;
  const bar = scene.add.graphics().setDepth(40);
  objs.push(bar);
  // The bar runs past the safe area to the real screen edges (ui/view.ts).
  bar.fillStyle(0x000000, 0.4).fillRect(-BLEED_X, bottom - NAV_H - 8, GAME_W + 2 * BLEED_X, 8);
  bar.fillStyle(ROYAL.navBgHex, 1).fillRect(-BLEED_X, bottom - NAV_H, GAME_W + 2 * BLEED_X, NAV_H + BLEED_Y);
  bar.fillStyle(0xffffff, 0.08).fillRect(-BLEED_X, bottom - NAV_H, GAME_W + 2 * BLEED_X, 3);
  const counts = economy.pendingCounts();
  const badgeFor: Partial<Record<Tab, number>> = { Archers: counts.archers, Goals: counts.goals };
  TABS.forEach((t, i) => {
    const x = navL + w * i + w / 2;
    const on = t.key === active;
    if (on) {
      bar.fillStyle(0x258f44, 1).fillRect(navL + w * i, bottom - NAV_H - 10, w, NAV_H + 10 + BLEED_Y);
      bar.fillStyle(COLORS.success, 1).fillRect(navL + w * i + 4, bottom - NAV_H - 6, w - 8, NAV_H + 6 + BLEED_Y);
      bar.fillStyle(0x7be39a, 1).fillRect(navL + w * i + 4, bottom - NAV_H - 6, w - 8, 6);
    } else if (i > 0) {
      bar.fillStyle(0xffffff, 0.08).fillRect(navL + w * i, bottom - NAV_H + 16, 2, NAV_H - 32);
    }
    // ARCHERS uses the painted bow-and-arrow art (same as the in-match FIRE button).
    const icon = scene.add.image(x, y - 16, t.key === 'Archers' ? bowArrowTexture(scene) : t.icon).fitSize(t.key === 'Archers' ? 74 : 58).setDepth(41);
    if (!on) icon.setAlpha(0.75);
    const label = scene.add.text(x, y + 34, t.label, gameLabel(28, on ? CSS.white : CSS.secondary)).setOrigin(0.5).setDepth(41);
    // Badge: things waiting to be claimed. FRIENDS updates live (requests and gifts arrive any time).
    const dot = scene.add.circle(x + 42, y - 40, 18, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
    const num = scene.add.text(x + 42, y - 41, '', gameLabel(20)).setOrigin(0.5).setDepth(43);
    const showBadge = (n: number) => {
      dot.setVisible(n > 0);
      num.setVisible(n > 0).setText(String(n));
    };
    if (t.key === 'Friends') {
      showBadge(social.pendingCount());
      off = social.onChange(() => dot.active && showBadge(social.pendingCount()));
    } else showBadge(badgeFor[t.key] ?? 0);
    const hit = scene.add.rectangle(x, y, w, NAV_H, 0xffffff, 0.001).setDepth(44).setName(`tab:${t.key}`).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (on) return;
      Sfx.click();
      goTo(scene, t.key);
    });
    objs.push(icon, label, dot, num, hit);
  });
  return {
    off: () => off(),
    destroy() {
      off();
      objs.forEach((o) => o.destroy());
    },
  };
}

/**
 * Navigate to another screen. Always starts it fresh: Phaser keeps a scene's previous start data
 * when none is passed, so PLAY after a friend duel reopened the friend's private room.
 */
export function goTo(scene: Phaser.Scene, key: string, data?: object) {
  scene.cameras.main.fadeOut(160, 10, 14, 28);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data ?? {}));
}

/** "5h 12m" until the next 00:00 UTC (daily deals and challenges). */
export function untilUtcMidnight(now = Date.now()) {
  const ms = 86_400_000 - (now % 86_400_000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${m}m`;
}
