import Phaser from 'phaser';
import { CHARACTERS, CharacterId, Difficulty, GAME_H, GAME_W } from '../config';
import { startMusic, unlockAudio } from '../audio/sfx';
import { commitProfile, hasClaimableChest, onProfileChanged, profile } from '../state/save';
import { openAccount, openDailyRewards, openSettings } from '../ui/modals';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { makeButton, makeIconButton, makeProfileBadge, toast } from '../ui/widgets';
import { Sfx } from '../audio/sfx';

let dailyShownThisSession = false;

export class MenuScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private chipRedraws: (() => void)[] = [];
  private heroName!: Phaser.GameObjects.Text;

  constructor() {
    super('Menu');
  }

  create() {
    this.chipRedraws = [];
    this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg').setDisplaySize(GAME_W, GAME_H);
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0a0e1c, 0.25);
    this.cameras.main.fadeIn(300, 10, 14, 28);

    this.input.once('pointerdown', () => {
      unlockAudio();
      startMusic();
    });

    // Header
    makeIconButton(this, 70, 66, 'gear', 84, () => openSettings(this));
    // Account (guest / Google, cloud save).
    const acct = makeIconButton(this, 170, 66, CHARACTERS[profile.character].avatar, 84, () => openAccount(this));
    (acct.list[2] as Phaser.GameObjects.Image).setDisplaySize(64, 64);
    makeProfileBadge(this, GAME_W - 40, 66);
    const daily = makeButton(this, GAME_W - 200, 156, 300, 72, 'FREE COINS', () => openDailyRewards(this), { skin: 'gold', size: 28, icon: 'chest_hourly' });
    if (hasClaimableChest()) {
      const dot = this.add.circle(daily.x + 136, daily.y - 30, 14, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 500, yoyo: true, repeat: -1 });
    }

    // Title
    const title = this.add.text(GAME_W / 2, 150, 'STICK ARCHER', gameLabel(132, CSS.goldTitle)).setOrigin(0.5);
    this.tweens.add({ targets: title, y: 158, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add.text(GAME_W / 2, 240, 'TIME THE SWAY  ·  HOLD TO DRAW  ·  RELEASE TO FIRE', bodyText(22, CSS.secondary, 800)).setOrigin(0.5);

    // Hero archer on the left
    this.add.ellipse(520, 935, 300, 40, 0x000000, 0.35);
    this.hero = this.add.image(520, 940, `${profile.character}_idle`).setOrigin(0.52, 0.9375).setScale(1.35);
    this.tweens.add({ targets: this.hero, scaleY: 1.37, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.heroName = this.add.text(520, 990, CHARACTERS[profile.character].name, gameLabel(40)).setOrigin(0.5);

    // Right column card
    const cx = 1290;
    const card = this.add.nineslice(cx, 640, 'panel_card', undefined, 760, 640, 64, 64, 64, 64);
    card.setAlpha(0.97);

    this.add.text(cx - 300, 380, 'ARCHER', gameLabel(30, CSS.gold)).setOrigin(0, 0.5);
    this.chipRow<CharacterId>(cx, 440, ['adventurer', 'soldier'], (id) => CHARACTERS[id].name, () => profile.character, (id) => {
      profile.character = id;
      commitProfile();
      this.refreshHero();
    });

    this.add.text(cx - 300, 520, 'DIFFICULTY', gameLabel(30, CSS.gold)).setOrigin(0, 0.5);
    this.chipRow<Difficulty>(cx, 580, ['easy', 'normal', 'hard'], (d) => d.toUpperCase(), () => profile.difficulty, (d) => {
      profile.difficulty = d;
      commitProfile();
    });

    makeButton(this, cx, 712, 600, 132, 'PLAY', () => this.startMatch(), { skin: 'lime', size: 64, icon: 'play' });
    makeButton(this, cx, 856, 600, 96, 'ONLINE DUEL', () => this.go('Matchmaking'), { skin: 'primary', size: 38, icon: 'globe' });

    // Footer
    this.add.text(40, GAME_H - 30, 'v0.1 · Phaser build', bodyText(18, 'rgba(255,255,255,0.45)')).setOrigin(0, 0.5);
    this.add
      .text(GAME_W - 40, GAME_H - 30, `Wins ${profile.wins}  ·  Losses ${profile.losses}`, bodyText(18, 'rgba(255,255,255,0.55)'))
      .setOrigin(1, 0.5);

    this.input.keyboard?.on('keydown-ENTER', () => this.startMatch());

    // Settings can change the character too — keep the hero and chips in sync with the save.
    const off = onProfileChanged(() => {
      this.refreshHero();
      this.chipRedraws.forEach((fn) => fn());
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);

    if (this.registry.get('abandonedLoss')) {
      this.registry.set('abandonedLoss', false);
      this.time.delayedCall(600, () => toast(this, 'Your last online match was left unfinished — counted as a loss'));
    }

    if (!dailyShownThisSession && hasClaimableChest()) {
      dailyShownThisSession = true;
      this.time.delayedCall(450, () => openDailyRewards(this));
    }
  }

  private chipRow<T extends string>(cx: number, y: number, ids: T[], label: (id: T) => string, get: () => T, set: (id: T) => void) {
    const total = 600;
    const gap = 16;
    const w = (total - gap * (ids.length - 1)) / ids.length;
    const parts: { g: Phaser.GameObjects.Graphics; t: Phaser.GameObjects.Text; x: number; id: T }[] = [];
    const draw = () =>
      parts.forEach((p) => {
        const sel = get() === p.id;
        p.g.clear();
        if (sel) {
          p.g.fillStyle(COLORS.goldDark, 1).fillRoundedRect(p.x - w / 2, y - 32 + 5, w, 64, 32);
          p.g.fillStyle(COLORS.gold, 1).fillRoundedRect(p.x - w / 2, y - 32, w, 64, 32);
        } else {
          p.g.fillStyle(COLORS.slate, 1).fillRoundedRect(p.x - w / 2, y - 32, w, 64, 32);
        }
        p.t.setStyle(sel ? gameLabel(28) : plainLabel(28, CSS.secondary));
      });
    ids.forEach((id, i) => {
      const x = cx - total / 2 + w / 2 + i * (w + gap);
      const g = this.add.graphics();
      const t = this.add.text(x, y - 2, label(id), plainLabel(28)).setOrigin(0.5);
      const hit = this.add.rectangle(x, y, w, 64, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        Sfx.click();
        set(id);
        draw();
      });
      parts.push({ g, t, x, id });
    });
    draw();
    this.chipRedraws.push(draw);
  }

  private refreshHero() {
    this.hero.setTexture(`${profile.character}_idle`);
    this.heroName.setText(CHARACTERS[profile.character].name);
  }

  private startMatch() {
    this.go('Game', { mode: 'cpu', difficulty: profile.difficulty, character: profile.character });
  }

  private go(scene: string, data?: object) {
    unlockAudio();
    startMusic();
    this.cameras.main.fadeOut(250, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data));
  }
}
