import Phaser from 'phaser';
import { assertKnownContents } from '../economy/storeRules';
import { ShopTileSpec, shopTile } from './widgets';

/** A shop tile that must state its contents (shown under the title) and a price. */
export type StoreTileSpec = Omit<ShopTileSpec, 'amount'> & { contents: string };

export function storeTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: StoreTileSpec) {
  const { contents, ...rest } = s;
  return shopTile(scene, x, y, w, h, { ...rest, amount: assertKnownContents(contents) });
}
