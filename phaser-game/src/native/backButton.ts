import Phaser from 'phaser';
import { App } from '@capacitor/app';
import { closeTopModal, hasOpenModal } from '../ui/widgets';
import { goTo } from '../ui/shell';
import { backAction } from './back';
import { isNative } from './platform';

type WithBack = Phaser.Scene & { openPause?: () => void; cancel?: () => void; toMenu?: () => void };

export function installBackButton(game: Phaser.Game) {
  if (!isNative()) return;
  void App.addListener('backButton', () => {
    const scene = game.scene.getScenes(true)[0] as WithBack | undefined;
    switch (backAction(scene?.sys.settings.key ?? null, hasOpenModal())) {
      case 'close':
        closeTopModal();
        break;
      case 'pause':
        scene?.openPause?.();
        break;
      case 'cancel':
        scene?.cancel?.();
        break;
      case 'home':
        if (scene?.toMenu) scene.toMenu();
        else if (scene) goTo(scene, 'Menu');
        break;
      case 'minimize':
        void App.minimizeApp();
        break;
    }
  });
}
