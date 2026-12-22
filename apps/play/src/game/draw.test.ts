/** Checks the tetris flash gate and its toned look at the render layer. */

import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it, vi } from 'vitest';

import type { NesGameSnapshot } from '@trainer/game';

import { drawGame } from './draw.js';

vi.stubGlobal(
  'Image',
  class {
    src = '';
  },
);

/** A recording 2d-context stub: remembers each fillRect's color and each drawImage's tile. */
function fakeCanvas() {
  const fills: string[] = [];
  const images: unknown[] = [];
  const strokes: Array<{ points: Array<[number, number]>; style: string }> = [];
  let pending: Array<[number, number]> = [];
  const ctx = {
    imageSmoothingEnabled: false,
    fillStyle: '#000000' as string,
    strokeStyle: '#000000' as string,
    lineWidth: 1,
    fillRect() {
      fills.push(this.fillStyle);
    },
    drawImage(img: unknown) {
      images.push(img);
    },
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {
      pending = [];
    },
    moveTo(x: number, y: number) {
      pending.push([x, y]);
    },
    lineTo(x: number, y: number) {
      pending.push([x, y]);
    },
    stroke() {
      strokes.push({ points: pending, style: this.strokeStyle });
    },
  };
  const canvas = { width: 220, height: 440, getContext: () => ctx };
  return { canvas: fromPartial<HTMLCanvasElement>(canvas), fills, images, strokes };
}

function flashSnapshot(tetrisFlash: boolean): NesGameSnapshot {
  const board = new Uint8Array(200);
  return {
    board,
    displayBoard: board,
    tetrisFlash,
    piece: null,
    sprite: null,
    nextPiece: 'T',
    score: 0,
    lines: 0,
    level: 18,
    frame: 0,
    spawnCount: 1,
    gameOver: false,
    endReason: null,
    clearing: null,
    tapQtyNextWell: null,
    dasCounter: 0,
    playState: 1,
  };
}

describe('drawGame tetris flash gate and toned flash', () => {
  it('fills a flash frame with the dimmed NES gray by default (flash enabled)', () => {
    const { canvas, fills } = fakeCanvas();
    drawGame(canvas, flashSnapshot(true));
    expect(fills[0]).toBe('#bcbcbc');
  });

  it('backs occupied cells with black on a flash frame so blocks keep contours', () => {
    const { canvas, fills } = fakeCanvas();
    const snapshot = flashSnapshot(true);
    (snapshot.displayBoard as Uint8Array)[195] = 1;
    (snapshot.displayBoard as Uint8Array)[196] = 2;
    drawGame(canvas, snapshot);
    expect(fills).toEqual(['#bcbcbc', '#000000', '#000000']);
  });

  it('does not back cells on a non-flash frame (single background fill only)', () => {
    const { canvas, fills } = fakeCanvas();
    const snapshot = flashSnapshot(false);
    (snapshot.displayBoard as Uint8Array)[195] = 1;
    drawGame(canvas, snapshot);
    expect(fills).toEqual(['#000000']);
  });

  it('draws on black when the flash is disabled, even on a flash frame', () => {
    const { canvas, fills } = fakeCanvas();
    drawGame(canvas, flashSnapshot(true), false);
    expect(fills[0]).toBe('#000000');
  });

  it('draws on black on a non-flash frame regardless of the flag', () => {
    const on = fakeCanvas();
    drawGame(on.canvas, flashSnapshot(false), true);
    expect(on.fills[0]).toBe('#000000');
    const off = fakeCanvas();
    drawGame(off.canvas, flashSnapshot(false), false);
    expect(off.fills[0]).toBe('#000000');
  });
});

describe('drawGame Tap Quantity next-well flag', () => {
  /** Two group-3 band cells on the bottom row, at columns 3 and 7. */
  function bandSnapshot(tapQtyNextWell: number | null): NesGameSnapshot {
    const snapshot = flashSnapshot(false);
    (snapshot.displayBoard as Uint8Array)[193] = 3;
    (snapshot.displayBoard as Uint8Array)[197] = 3;
    return { ...snapshot, tapQtyNextWell };
  }

  it('draws the flagged column with a different tile than an ordinary band cell', () => {
    const { canvas, images } = fakeCanvas();
    drawGame(canvas, bandSnapshot(7));
    expect(images).toHaveLength(2);
    expect(images[1]).not.toBe(images[0]); // col 7 (flagged) differs from col 3 (band)
  });

  it('draws both cells with the same band tile when no next well is flagged', () => {
    const { canvas, images } = fakeCanvas();
    drawGame(canvas, bandSnapshot(null));
    expect(images).toHaveLength(2);
    expect(images[1]).toBe(images[0]);
  });
});

describe('drawGame Low Stack kill-height line', () => {
  it('draws a ghost-white line across the top edge of the highest safe row', () => {
    const { canvas, strokes } = fakeCanvas();
    drawGame(canvas, flashSnapshot(false), true, { lowStackModifier: 9 });
    expect(strokes).toHaveLength(1);
    expect(strokes[0].points).toEqual([
      [0, 242],
      [220, 242],
    ]);
    // Ghost white, not red: translucent so a block color never fights it.
    expect(strokes[0].style).toBe('rgba(252, 252, 252, 0.45)');
  });

  it('drops lower as the limit loosens (a bigger modifier means more safe rows)', () => {
    const tight = fakeCanvas();
    drawGame(tight.canvas, flashSnapshot(false), true, { lowStackModifier: 4 });
    const loose = fakeCanvas();
    drawGame(loose.canvas, flashSnapshot(false), true, { lowStackModifier: 12 });
    expect(tight.strokes[0].points[0][1]).toBe(352);
    expect(loose.strokes[0].points[0][1]).toBe(176);
    expect(loose.strokes[0].points[0][1]).toBeLessThan(tight.strokes[0].points[0][1]);
  });

  it('draws no guide line when no low-stack modifier is passed', () => {
    const { canvas, strokes } = fakeCanvas();
    drawGame(canvas, flashSnapshot(false));
    expect(strokes).toHaveLength(0);
  });
});
