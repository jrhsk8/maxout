/** Keeps block images around so they aren't redrawn every frame. */

import { blockDataUri, type ColorGroup, paletteKey } from '../board/index.js';

/** Drawable NES block sprites, cached per (color group, level palette). */
const cache = new Map<string, HTMLImageElement>();

export function tileImage(group: ColorGroup, level: number): HTMLImageElement {
  const key = `${group}:${paletteKey(level)}`;
  let img = cache.get(key);
  if (!img) {
    img = new Image();
    img.src = blockDataUri(group, level);
    cache.set(key, img);
  }
  return img;
}
