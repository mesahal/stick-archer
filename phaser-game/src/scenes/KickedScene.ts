import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { economy } from '../economy';
import { OFFLINE } from '../economy/remote';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { coverBackground } from '../ui/view';
import { makeButton, toast } from '../ui/widgets';

/**
 * One device per account, newest wins (DECISIONS): shown when another device takes this account
 * over. Nothing else can be done here; PLAY HERE takes the account back. Android back minimizes.
 */
export class KickedScene extends Phaser.Scene {
  constructor() {
    super('Kicked');
  }

  create() {
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'bg_defeat'));
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 2, GAME_H * 2, 0x0a1430, 0.55);
    this.cameras.main.fadeIn(250, 10, 14, 28);
    this.add.text(GAME_W / 2, 330, 'PLAYING ON ANOTHER DEVICE', gameLabel(72, CSS.goldTitle)).setOrigin(0.5);
    this.add
      .text(GAME_W / 2, 470, 'Your account was opened on another device.\nIt can only play on one device at a time.', bodyText(34, CSS.white, 800))
      .setOrigin(0.5)
      .setAlign('center');
    let busy = false;
    makeButton(this, GAME_W / 2, 680, 460, 120, 'PLAY HERE', async () => {
      if (busy) return;
      busy = true;
      const ok = await economy.claimDevice();
      busy = false;
      if (!this.scene.isActive()) return;
      if (ok) this.scene.start('Menu');
      else toast(this, OFFLINE, CSS.danger);
    }, { skin: 'lime', size: 48, icon: 'play' });
    this.add
      .text(GAME_W / 2, 790, 'The other device will stop playing.', bodyText(26, CSS.secondary, 800))
      .setOrigin(0.5);
  }
}

/**
 * Sends every running screen to the Kicked screen. Each screen first ends what it was doing
 * (`onKicked`: a running match counts as left — a loss with no rewards; online rooms are left).
 */
export function showKicked(game: Phaser.Game) {
  const active = game.scene.getScenes(true);
  if (active.some((s) => s.scene.key === 'Boot')) {
    setTimeout(() => showKicked(game), 500); // assets still loading: switch once they're in
    return;
  }
  if (active.some((s) => s.scene.key === 'Kicked')) return;
  for (const s of active) (s as Phaser.Scene & { onKicked?: () => void }).onKicked?.();
  for (const s of active) game.scene.stop(s.scene.key);
  game.scene.start('Kicked');
}
