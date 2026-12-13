import Phaser from 'phaser';
import { GAME_H, GAME_W } from './config';
import { ArchersScene } from './scenes/ArchersScene';
import { BootScene } from './scenes/BootScene';
import { ChallengesScene } from './scenes/ChallengesScene';
import { FriendsScene } from './scenes/FriendsScene';
import { GoalsScene } from './scenes/GoalsScene';
import { ShopScene } from './scenes/ShopScene';
import { ToursScene } from './scenes/ToursScene';
import { GameScene } from './scenes/GameScene';
import { MatchmakingScene } from './scenes/MatchmakingScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import { KickedScene, showKicked } from './scenes/KickedScene';
import { ProfileScene } from './scenes/ProfileScene';
import { SpinScene } from './scenes/SpinScene';
import { SmashScene } from './scenes/SmashScene';
import { economy } from './economy';
import { installInvitePopup } from './ui/invite';
import './ui/fit';
import { installViewFit } from './ui/view';
import { installBackButton } from './native/backButton';
import { installTelemetry } from './native/telemetry';

const game = new Phaser.Game({
  // WebGL when available; `?canvas` forces the Canvas renderer (testing the fallback some phones get).
  type: new URLSearchParams(location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#0a0e1c',
  // EXPAND fills any screen shape; the 1920×1080 layout stays centred (src/ui/view.ts).
  scale: { mode: Phaser.Scale.EXPAND, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, MenuScene, ArchersScene, ShopScene, GoalsScene, ChallengesScene, SpinScene, SmashScene, FriendsScene, ToursScene, MatchmakingScene, GameScene, ResultScene, KickedScene, ProfileScene],
});

// Phones wider than 16:9: centre the layout and let backgrounds fill the sides (ui/view.ts).
installViewFit(game);
// Friendly-duel challenges pop up on any menu screen (ui/invite.ts).
installInvitePopup(game);
// Android back button: close popup / pause / home / leave (src/native/back.ts).
installBackButton(game);
// Android app: Crashlytics + Analytics (src/native/telemetry.ts); nothing on the web.
installTelemetry();

// One device per account, newest wins: another device took this account over (KickedScene).
economy.onKicked(() => showKicked(game));

// Exposed for debugging and automated checks (e.g. reading scene state from the console).
(window as unknown as { __game: Phaser.Game }).__game = game;
