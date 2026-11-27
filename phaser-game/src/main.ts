import Phaser from 'phaser';
import { GAME_H, GAME_W } from './config';
import { ArchersScene } from './scenes/ArchersScene';
import { BootScene } from './scenes/BootScene';
import { FriendsScene } from './scenes/FriendsScene';
import { GoalsScene } from './scenes/GoalsScene';
import { ShopScene } from './scenes/ShopScene';
import { GameScene } from './scenes/GameScene';
import { MatchmakingScene } from './scenes/MatchmakingScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import { installInvitePopup } from './ui/invite';
import { installBackButton } from './native/backButton';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#0a0e1c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, MenuScene, ArchersScene, ShopScene, GoalsScene, FriendsScene, MatchmakingScene, GameScene, ResultScene],
});

// Friendly-duel challenges pop up on any menu screen (ui/invite.ts).
installInvitePopup(game);
// Android back button: close popup / pause / home / leave (src/native/back.ts).
installBackButton(game);

// Exposed for debugging and automated checks (e.g. reading scene state from the console).
(window as unknown as { __game: Phaser.Game }).__game = game;
