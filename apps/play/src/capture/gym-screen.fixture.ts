/** Draws a whole made-up Gym screen for the capture tests. */

import type { Piece } from '@trainer/core';

import { GLYPHS, LETTER_GLYPHS } from './digits.js';
import type { FrameLike } from './ocr.js';

// --- ROM screen geometry (NES pixels, 256x224 frame) ---

export const FIELD_BORDER = { x: 95, y: 39, w: 81, h: 162 };
/** Top-left of the 10x20 board tiles (8px each). */
export const BOARD = { x: 96, y: 40 };
/** Top-left of the 32x16 next-piece preview box. */
export const NEXT = { x: 192, y: 112 };
/** Top-left of the 6-cell score strip. */
export const SCORE = { x: 192, y: 56 };
/** Top-left of the 3-cell lines strip. */
export const LINES = { x: 152, y: 16 };
/** Top-left of the 2-cell level strip. */
export const LEVEL = { x: 208, y: 160 };

const HZ_INT = { x: 24, y: 96 };
const HZ_FRAC = { x: 48, y: 96 };
const TAP_CELL = { x: 64, y: 128 };
const DLY_SIGN = { x: 56, y: 144 };
const DLY_CELL = { x: 64, y: 144 };
const BUTTON_SPRITES = {
  left: { x: 19, y: 69 },
  right: { x: 28, y: 69 },
  down: { x: 24, y: 74 },
  b: { x: 59, y: 68 },
  a: { x: 68, y: 68 },
} as const;

export const PREVIEW_BLOCKS: Record<Piece, ReadonlyArray<readonly [number, number]>> = {
  T: [
    [4, 0],
    [12, 0],
    [20, 0],
    [12, 8],
  ],
  J: [
    [4, 0],
    [12, 0],
    [20, 0],
    [20, 8],
  ],
  Z: [
    [4, 0],
    [12, 0],
    [12, 8],
    [20, 8],
  ],
  O: [
    [8, 0],
    [16, 0],
    [8, 8],
    [16, 8],
  ],
  S: [
    [12, 0],
    [20, 0],
    [4, 8],
    [12, 8],
  ],
  L: [
    [4, 0],
    [12, 0],
    [20, 0],
    [4, 8],
  ],
  I: [
    [0, 4],
    [8, 4],
    [16, 4],
    [24, 4],
  ],
};

/** J and S are dark, like on a real NES. */
export const PIECE_BODY: Record<Piece, number> = {
  T: 235,
  O: 235,
  I: 235,
  Z: 150,
  L: 150,
  J: 80,
  S: 80,
};

export interface GymDisplayRender {
  hzInt?: string;
  hzFrac?: string;
  tap?: string;
  dly?: string;
  dlyMinus?: boolean;
  /** Luminance the hz-block glyphs draw at (the recolored-gradient simulation). */
  hzLuma?: number;
  held?: Partial<Record<keyof typeof BUTTON_SPRITES, boolean>>;
}

/** Options for one rendered screen; everything defaults to a plain fresh game. */
export interface Render {
  scale?: { x: number; y: number };
  offset?: { x: number; y: number };
  frame?: { w: number; h: number };
  board?: ArrayLike<number>;
  boardBody?: number;
  next?: Piece | null;
  score?: string | null;
  lines?: string | null;
  level?: string | null;
  blackLevel?: number;
  brightLuma?: number;
  digitShift?: { x: number; y: number };
  /** The Gym hz and input displays; absent renders a vanilla screen. */
  gym?: GymDisplayRender;
  gymShift?: { x: number; y: number };
}

export interface GymScreen {
  frame: FrameLike;
  at(nx: number, ny: number): { x: number; y: number };
}

export function renderGymScreen(opts: Render = {}): GymScreen {
  const scale = opts.scale ?? { x: 3, y: 3 };
  const offset = opts.offset ?? { x: 37, y: 22 };
  const size = opts.frame ?? { w: 900, h: 760 };
  const dark = opts.blackLevel ?? 12;
  const bright = opts.brightLuma ?? 180;

  const data = new Uint8ClampedArray(size.w * size.h * 4);
  const frame: FrameLike = { width: size.w, height: size.h, data };
  const fillPx = (x0: number, y0: number, x1: number, y1: number, luma: number) => {
    for (let y = Math.max(0, y0); y < Math.min(size.h, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(size.w, x1); x++) {
        const i = (y * size.w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = luma;
      }
    }
  };
  const fillNes = (
    nx: number,
    ny: number,
    nw: number,
    nh: number,
    luma: number,
    shift = { x: 0, y: 0 },
  ) =>
    fillPx(
      Math.round(offset.x + nx * scale.x) + shift.x,
      Math.round(offset.y + ny * scale.y) + shift.y,
      Math.round(offset.x + (nx + nw) * scale.x) + shift.x,
      Math.round(offset.y + (ny + nh) * scale.y) + shift.y,
      luma,
    );

  fillPx(0, 0, size.w, size.h, dark);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;

  fillNes(FIELD_BORDER.x - 3, FIELD_BORDER.y - 3, FIELD_BORDER.w + 6, FIELD_BORDER.h + 6, bright);
  fillNes(FIELD_BORDER.x, FIELD_BORDER.y, FIELD_BORDER.w, FIELD_BORDER.h, dark);

  // Like a real block: a white dot in the corner, a darker edge, and the color inside.
  const drawBlock = (nx: number, ny: number, body: number) => {
    const borderLuma = Math.round((dark + bright) / 2);
    fillNes(nx, ny, 7, 7, borderLuma);
    fillNes(nx + 1, ny + 1, 5, 5, body);
    fillNes(nx, ny, 1, 1, 250);
  };

  const board = opts.board ?? new Uint8Array(200);
  for (let i = 0; i < 200; i++) {
    if (board[i]) {
      drawBlock(BOARD.x + (i % 10) * 8, BOARD.y + Math.floor(i / 10) * 8, opts.boardBody ?? 180);
    }
  }

  if (opts.next) {
    for (const [bx, by] of PREVIEW_BLOCKS[opts.next]) {
      drawBlock(NEXT.x + bx, NEXT.y + by, PIECE_BODY[opts.next]);
    }
  }

  const shift = opts.digitShift ?? { x: 0, y: 0 };
  const drawGlyphs = (
    text: string,
    sx: number,
    sy: number,
    luma: number,
    glyphShift: { x: number; y: number },
  ) => {
    text.split('').forEach((ch, index) => {
      const rows = GLYPHS[ch] ?? LETTER_GLYPHS[ch];
      for (let gy = 0; gy < 8; gy++) {
        for (let gx = 0; gx < 8; gx++) {
          if (((rows[gy] >> (7 - gx)) & 1) === 1) {
            fillNes(sx + index * 8 + gx, sy + gy, 1, 1, luma, glyphShift);
          }
        }
      }
    });
  };
  const drawDigits = (text: string, sx: number, sy: number) =>
    drawGlyphs(text, sx, sy, bright, shift);
  if (opts.score != null) drawDigits(opts.score, SCORE.x, SCORE.y);
  if (opts.lines != null) drawDigits(opts.lines, LINES.x, LINES.y);
  if (opts.level != null) drawDigits(opts.level, LEVEL.x, LEVEL.y);

  if (opts.gym) {
    const g = opts.gym;
    const gymShift = opts.gymShift ?? { x: 0, y: 0 };
    const hzLuma = g.hzLuma ?? bright;
    if (g.hzInt != null) drawGlyphs(g.hzInt, HZ_INT.x, HZ_INT.y, hzLuma, gymShift);
    if (g.hzFrac != null) drawGlyphs(g.hzFrac, HZ_FRAC.x, HZ_FRAC.y, hzLuma, gymShift);
    if (g.tap != null) drawGlyphs(g.tap, TAP_CELL.x, TAP_CELL.y, hzLuma, gymShift);
    if (g.dly != null) drawGlyphs(g.dly, DLY_CELL.x, DLY_CELL.y, hzLuma, gymShift);
    if (g.dlyMinus) fillNes(DLY_SIGN.x + 1, DLY_SIGN.y + 3, 6, 2, hzLuma, gymShift);
    for (const [key, pos] of Object.entries(BUTTON_SPRITES)) {
      if (g.held?.[key as keyof typeof BUTTON_SPRITES]) {
        // A lit sprite: a centered 4x4 blob.
        fillNes(pos.x + 2, pos.y + 2, 4, 4, bright);
      }
    }
  }

  return {
    frame,
    at: (nx, ny) => ({ x: offset.x + nx * scale.x, y: offset.y + ny * scale.y }),
  };
}

export function freshGame(over: Render = {}): GymScreen {
  const board = new Uint8Array(200);
  board[4] = board[5] = board[6] = board[15] = 1;
  return renderGymScreen({ board, next: 'T', score: '000000', lines: '000', level: '18', ...over });
}

export function clickField(screen: GymScreen): { x: number; y: number } {
  return screen.at(BOARD.x + 40, BOARD.y + 120);
}
