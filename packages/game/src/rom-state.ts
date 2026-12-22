/** Everything the console keeps in memory during a game. */

import type { Piece } from '@trainer/core';

/** Why a finished game ended (the snapshot's endReason values). */
export type NesEndReason = 'topout' | 'capped' | 'won' | 'lowstack';

export interface RomState {
  /** The board in memory. 200 cells, 0 empty and 1 to 3 colors. */
  playfield: Uint8Array;
  /** What's on screen. It runs a little behind. */
  vram: Uint8Array;
  /** The active piece's orientation ID, or HIDDEN_ORIENTATION while none shows. */
  currentPiece: number;
  nextPiece: Piece;
  tetriminoX: number;
  tetriminoY: number;
  playState: number;
  fallTimer: number;
  autorepeatX: number;
  autorepeatY: number;
  holdDownPoints: number;
  /** The next row to draw. 0x20 means it's done. */
  vramRow: number;
  lineIndex: number;
  /** The four scanned rows' completed-row numbers (0 = not completed). */
  completedRow: [number, number, number, number];
  completedLines: number;
  /** The dissolve's current center-out step (0-5). */
  rowY: number;
  /** Extra wait after a good T-spin. 0 in every other mode. */
  spawnDelay: number;
  frameCounter: number;
  levelNumber: number;
  /** Line count, split as the ROM keeps it: two packed BCD digits... */
  linesLow: number;
  linesHigh: number;
  binScore: number;
  spawnCount: number;
  gameOver: boolean;
  endReason: NesEndReason | null;
  heldButtons: number;
  newlyPressed: number;
  /** Ours, not the game's. */
  frame: number;
  tetrisFlash: boolean;
}
