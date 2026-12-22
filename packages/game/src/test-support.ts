/** Shared pieces for the game tests. */

import { COLS, ROWS } from '@trainer/core';

import type { NesGame } from './frame-engine.js';
import { BUTTON } from './nes-tables.js';

export function run(game: NesGame, frames: number, buttons = 0): void {
  for (let i = 0; i < frames; i++) game.advanceFrame(buttons);
}

export function boardRows(rows: number[], cols: number[]): Uint8Array {
  const board = new Uint8Array(ROWS * COLS);
  for (const row of rows) for (const col of cols) board[row * COLS + col] = 1;
  return board;
}

/** Every column except the well at column 0. */
export const ALL_BUT_COL0 = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function dasLeftAndDrop(game: NesGame, rotate = false): void {
  game.advanceFrame(BUTTON.LEFT | (rotate ? BUTTON.A : 0));
  run(game, 45, BUTTON.LEFT); // 5 -> 0 takes 35 held frames; margin is harmless
  while (game.state().piece !== null) game.advanceFrame(BUTTON.DOWN);
}
