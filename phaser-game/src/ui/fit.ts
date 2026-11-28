import Phaser from 'phaser';

/**
 * `image.fitSize(n)`: scale an icon so its longer side is `n`, keeping its shape.
 *
 * Use this instead of `setDisplaySize(n, n)` for icons. Most icon PNGs are not square
 * (gem 110×128, back 70×128, heart 82×69 …), and forcing them into a square squashes them.
 * Imported once from main.ts so every Image has it.
 */
declare global {
  namespace Phaser.GameObjects {
    interface Image {
      fitSize(size: number): this;
    }
  }
}

Phaser.GameObjects.Image.prototype.fitSize = function fitSize(this: Phaser.GameObjects.Image, size: number) {
  return this.setScale(size / Math.max(this.frame.realWidth, this.frame.realHeight));
};

export {};
