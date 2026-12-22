/** Draws the NES blocks, pixel for pixel, in every level's colors. */

import { type ColorGroup, PIECE_GROUP } from '@trainer/core';

export { PIECE_GROUP };
export type { ColorGroup };

/** Background, white, and the level's two colors. From the disassembly. */
export const LEVEL_PALETTES: ReadonlyArray<readonly [string, string, string, string]> = [
  ['#000000', '#fcfcfc', '#3cbcfc', '#0058f8'], // 0: light blue / blue
  ['#000000', '#fcfcfc', '#b8f818', '#00a800'], // 1: lime / green
  ['#000000', '#fcfcfc', '#f878f8', '#d800cc'], // 2: pink / magenta
  ['#000000', '#fcfcfc', '#58d854', '#0058f8'], // 3: green / blue
  ['#000000', '#fcfcfc', '#58f898', '#e40058'], // 4: mint / raspberry
  ['#000000', '#fcfcfc', '#6888fc', '#58f898'], // 5: periwinkle / mint
  ['#000000', '#fcfcfc', '#7c7c7c', '#d82800'], // 6: grey / red
  ['#000000', '#fcfcfc', '#a80020', '#6844fc'], // 7: maroon / purple
  ['#000000', '#fcfcfc', '#d82800', '#0058f8'], // 8: red / blue (18!)
  ['#000000', '#fcfcfc', '#fca044', '#d82800'], // 9: orange / red
];

// Past level 138 the game reads its colors from the wrong place. The loop that finds the last digit
// of the level stops early, so this copies what it lands on.
const GLITCH_ROM_WINDOW =
  '0f302112 0f30291a 0f302414 0f302a12 0f302b15 0f30222b 0f300016 0f300513' +
  '0f301612 0f302716 60e669a5 69c91430 04a92085 69e689a5 89c91430 04a92085' +
  '8960a549 c9203056 a5bec901 f020a5a4 c900d00e e6a4a5b7 85a520eb 9885a64c' +
  'ea98a5a5 c5b7d036 a5a4c91c d030a900 85a48545 8541a901 8548a905 8540a6bf' +
  'bd569985 42206999 a5bec901 f007a5a6 85bf4ce6 9820eb98 85bfa900 854e60a5' +
  'c0c905d0 12a6d3e6 d3bd00df 4a4a4a4a 2907aabd 4e996020 079960e6 1aa51718' +
  '651a2907 c907f008 aabd4e99 c519d01c a217a002 2047aba5 17290718 6519c907' +
  '900638e9 074c2a99 aabd4e99 85196000 00000001 01010102 02030404 05050505' +
  '06060207';

/** The parsed `GLITCH_ROM_WINDOW`: byte i = colorTable + i. */
const GLITCH_BYTES: number[] = (GLITCH_ROM_WINDOW.replace(/\s/g, '').match(/../g) ?? []).map((h) =>
  parseInt(h, 16),
);

export const GLITCH_LEVEL_START = 138;

/** The NES's 64 colors. */
const MASTER_PALETTE: readonly string[] = [
  '#7c7c7c',
  '#0000fc',
  '#0000bc',
  '#4428bc',
  '#940084',
  '#a80020',
  '#a81000',
  '#881400',
  '#503000',
  '#007800',
  '#006800',
  '#005800',
  '#004058',
  '#000000',
  '#000000',
  '#000000',
  '#bcbcbc',
  '#0078f8',
  '#0058f8',
  '#6844fc',
  '#d800cc',
  '#e40058',
  '#d82800',
  '#e45c10',
  '#ac7c00',
  '#00b800',
  '#00a800',
  '#00a844',
  '#008888',
  '#000000',
  '#000000',
  '#000000',
  '#f8f8f8',
  '#3cbcfc',
  '#6888fc',
  '#9878f8',
  '#f878f8',
  '#f85898',
  '#f87858',
  '#fca044',
  '#f8b800',
  '#b8f818',
  '#58d854',
  '#58f898',
  '#00e8d8',
  '#787878',
  '#000000',
  '#000000',
  '#fcfcfc',
  '#a4e4fc',
  '#b8b8f8',
  '#d8b8f8',
  '#f8b8f8',
  '#f8a4c0',
  '#f0d0b0',
  '#fce0a8',
  '#f8d878',
  '#d8f878',
  '#b8f8b8',
  '#b8f8d8',
  '#00fcfc',
  '#f8d8f8',
  '#000000',
  '#000000',
];

export function paletteForLevel(level: number): readonly [string, string, string, string] {
  const l = ((Math.trunc(level) % 256) + 256) % 256;
  if (l < GLITCH_LEVEL_START) return LEVEL_PALETTES[l % 10];
  const x = (l * 4) & 0xff;
  return [
    '#000000', // the background shows here instead
    MASTER_PALETTE[GLITCH_BYTES[x + 1] & 0x3f],
    MASTER_PALETTE[GLITCH_BYTES[x + 2] & 0x3f],
    MASTER_PALETTE[GLITCH_BYTES[x + 3] & 0x3f],
  ];
}

/** Levels that share colors share a key. */
export function paletteKey(level: number): number {
  const l = ((Math.trunc(level) % 256) + 256) % 256;
  return l < GLITCH_LEVEL_START ? l % 10 : l;
}

export const LEVEL18_PALETTE = LEVEL_PALETTES[8];

/** 8 by 8. 0 is the background, 1 is white, and 2 and 3 are the level's colors. */
const TILE_MAPS: Record<ColorGroup, readonly string[]> = {
  // $7B: white group (T, O, I). White fill, color-3 frame.
  1: [
    '13333330',
    '31111130',
    '31111130',
    '31111130',
    '31111130',
    '31111130',
    '33333330',
    '00000000',
  ],
  2: [
    '12222220',
    '21122220',
    '21222220',
    '22222220',
    '22222220',
    '22222220',
    '22222220',
    '00000000',
  ],
  3: [
    '13333330',
    '31133330',
    '31333330',
    '33333330',
    '33333330',
    '33333330',
    '33333330',
    '00000000',
  ],
};

/** Build the inner `<rect>`s for one tile, run-length encoded per row. */
function tileRects(group: ColorGroup, palette: readonly string[]): string {
  const map = TILE_MAPS[group];
  let rects = '';
  for (let y = 0; y < 8; y++) {
    const row = map[y];
    let x = 0;
    while (x < 8) {
      const idx = Number(row[x]);
      if (idx === 0) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < 8 && Number(row[x + run]) === idx) run++;
      rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${palette[idx]}"/>`;
      x += run;
    }
  }
  return rects;
}

const DATA_URI_CACHE = new Map<string, string>();

export function blockDataUri(group: ColorGroup, level = 18): string {
  const key = `${group}:${paletteKey(level)}`;
  const cached = DATA_URI_CACHE.get(key);
  if (cached) return cached;
  const palette = paletteForLevel(level);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8" ` +
    `shape-rendering="crispEdges">${tileRects(group, palette)}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  DATA_URI_CACHE.set(key, uri);
  return uri;
}

export function blockBackground(group: ColorGroup, level = 18): string {
  return `url("${blockDataUri(group, level)}")`;
}
