import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { account } from '../account/account';
import { social } from '../social';
import { ensureIdentity, settleAbandonedMatch } from '../state/save';
import { COLORS } from '../ui/theme';
import { PORTRAIT_IDS } from '../ui/portraits';

const ICONS = [
  'avatar_p1', 'avatar_p2', 'back', 'bow', 'check', 'chest_hourly', 'chest_mega', 'close', 'coin', 'exit', 'gear',
  'gem', 'globe', 'heart', 'home', 'lock', 'pause', 'play', 'retry', 'robot', 'sound', 'sparkle', 'star', 'target',
  'trophy', 'warning', 'wind_arrow', 'xp',
];

/** Loads every asset, waits for the web fonts (text drawn before they load bakes in a fallback). */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    const barW = 640;
    const g = this.add.graphics();
    this.add.text(GAME_W / 2, GAME_H / 2 - 70, 'STICK ARCHER', { fontFamily: 'Arial Black, sans-serif', fontSize: '64px', color: '#ffd933' }).setOrigin(0.5);
    this.load.on('progress', (p: number) => {
      g.clear();
      g.fillStyle(COLORS.track, 1).fillRoundedRect(GAME_W / 2 - barW / 2, GAME_H / 2, barW, 24, 12);
      g.fillStyle(COLORS.gold, 1).fillRoundedRect(GAME_W / 2 - barW / 2, GAME_H / 2, Math.max(24, barW * p), 24, 12);
    });

    this.load.setPath('assets/');
    for (const ch of ['adventurer', 'soldier'])
      for (const pose of ['idle', 'charge', 'fire', 'ragdoll']) this.load.image(`${ch}_${pose}`, `chars/${ch}_${pose}.png`);
    for (const k of ['arrow', 'bird', 'crate', 'platform_top', 'platform_pillar']) this.load.image(k, `arena/${k}.png`);
    for (const k of ['menu_bg', 'bg_victory', 'bg_defeat', 'arena_canyon', 'arena_duel', 'arena_forest', 'arena_fortress'])
      this.load.image(k, `bg/${k}.jpg`);
    for (const k of ['hit_burst', 'impact_ring', 'spark', 'dust', 'smoke', 'glow']) this.load.image(k, `fx/${k}.png`);
    for (const k of ['lime', 'gold', 'primary', 'success', 'danger']) this.load.image(`btn_${k}`, `ui/btn_${k}.png`);
    this.load.image('panel_modal', 'ui/panel_modal.png');
    this.load.image('panel_card', 'ui/panel_card.png');
    for (const k of ICONS) this.load.image(k, `icons/${k}.png`);
    for (const id of PORTRAIT_IDS) this.load.image(`portrait_${id}`, `portraits/${id}.jpg`);
  }

  async create() {
    try {
      await Promise.all([
        document.fonts.load('64px "Lilita One"'),
        document.fonts.load('700 24px Inter'),
        document.fonts.load('800 24px Inter'),
        document.fonts.load('900 24px Inter'),
      ]);
    } catch {
      /* fall back to system fonts */
    }
    ensureIdentity();
    void account.init(); // guest sign-in + cloud sync when Firebase is configured; never blocks
    social.start(); // friends: follows sign-in (presence heartbeat, invite watch)
    // An online match still marked active = the app was closed mid-match: it's a loss (C6).
    if (settleAbandonedMatch()) this.registry.set('abandonedLoss', true);
    this.scene.start('Menu');
  }
}
