import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { account } from '../account/account';
import { social } from '../social';
import { economy } from '../economy';
import { ensureIdentity, settleAbandonedMatch } from '../state/save';
import { COLORS } from '../ui/theme';
import { PORTRAIT_IDS } from '../ui/portraits';
import { ARCHERS, ARCHER_IDS, ARROW_IDS, BOW_IDS, TOURS } from '../economy/data';
import { AIM_ART } from '../game/geometry';

const ICONS = [
  'avatar_p1', 'avatar_p2', 'back', 'bow', 'check', 'chest_hourly', 'chest_hourly_open', 'chest_mega', 'chest_mega_open', 'chest_silver', 'chest_silver_open', 'close', 'coin', 'exit', 'gear',
  'gem', 'globe', 'heart', 'home', 'lock', 'pause', 'play', 'retry', 'robot', 'sound', 'sparkle', 'star', 'target',
  'trophy', 'warning', 'xp',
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
    for (const ch of ARCHER_IDS.map((id) => ARCHERS[id].art))
      for (const pose of ['idle', 'charge', 'fire', 'ragdoll', 'duck']) this.load.image(`${ch}_${pose}`, `chars/${ch}_${pose}.png`);
    for (const ch of AIM_ART)
      for (const pose of ['idle', 'charge'])
        for (const band of ['up', 'down']) this.load.image(`${ch}_${pose}_${band}`, `chars/${ch}_${pose}_${band}.png`);
    for (const id of BOW_IDS) this.load.image(`bowart_${id}`, `gear/bow_${id}.png`);
    for (const id of ARROW_IDS) this.load.image(`arrowart_${id}`, `gear/arrow_${id}.png`);
    for (const k of ['arrow', 'bird', 'crate', 'platform_top', 'platform_pillar']) this.load.image(k, `arena/${k}.png`);
    for (const k of ['menu_bg', 'bg_victory', 'bg_defeat', ...TOURS.map((t) => t.bg)]) this.load.image(k, `bg/${k}.jpg`);
    for (const k of ['hit_burst', 'impact_ring', 'spark', 'dust', 'smoke', 'glow']) this.load.image(k, `fx/${k}.png`);
    this.load.image('panel_modal', 'ui/panel_modal.png');
    this.load.image('panel_card', 'ui/panel_card.png');
    for (const k of ICONS) this.load.image(k, `icons/${k}.png`);
    for (const id of PORTRAIT_IDS) this.load.image(`portrait_${id}`, `portraits/${id}.jpg`);
  }

  async create() {
    try {
      await Promise.all([
        document.fonts.load('700 64px Fredoka'),
        document.fonts.load('600 32px Fredoka'),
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
    const abandoned = settleAbandonedMatch();
    if (abandoned) {
      this.registry.set('abandonedLoss', true);
      // Sent once signed in, so the loss survives the server sync and concedes the opponent's win.
      economy.queueAbandon({ mode: 'online', won: false, abandon: true, matchId: abandoned, scores: [0, 0], headshots: 0, birds: 0 });
    }
    this.scene.start('Menu');
  }
}
