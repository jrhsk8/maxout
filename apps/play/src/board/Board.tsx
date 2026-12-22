/** Draws a board. The piece you're placing glows when it can lock. */

import type { ReactNode } from 'react';

import { type ColorGrid, COLS, type Grid, type Piece, ROWS } from '@trainer/core';

import { playCopy } from '../copy/play.js';
import { blockBackground, type ColorGroup, LEVEL18_PALETTE, PIECE_GROUP } from './nes.js';

export type Cell = readonly [number, number];

export interface BoardProps {
  grid: Grid;
  colorGrid?: ColorGrid;
  outlineCells?: readonly Cell[];
  /** Color the floating piece as this piece (defaults to the white group). */
  outlinePiece?: Piece;
  outlineResting?: boolean;
  highlightCells?: readonly Cell[];
  /** Color the highlight cells as this piece (defaults to the white group). */
  highlightPiece?: Piece;
  overlay?: ReactNode;
}

const keyOf = (r: number, c: number) => `${r}-${c}`;

const onBoard = (cells: readonly Cell[]): Cell[] =>
  cells.filter(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < COLS);

const WHITE_GROUP: ColorGroup = 1;

function channels(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export type CellState = 'filled' | 'outline' | 'outline-resting' | 'highlight' | 'empty';

export function cellState(
  filled: boolean,
  isOutline: boolean,
  outlineResting: boolean,
  isHighlight: boolean,
): CellState {
  if (filled) return 'filled';
  if (isOutline) return outlineResting ? 'outline-resting' : 'outline';
  if (isHighlight) return 'highlight';
  return 'empty';
}

export interface CellStyleOptions {
  state: CellState;
  filledGroup: ColorGroup;
  outlineGroup: ColorGroup;
  outlineColor: string;
  highlightGroup: ColorGroup;
}

export function cellStyle({
  state,
  filledGroup,
  outlineGroup,
  outlineColor,
  highlightGroup,
}: CellStyleOptions): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (state === 'filled') {
    style.backgroundImage = blockBackground(filledGroup);
  } else if (state === 'outline' || state === 'outline-resting') {
    // The piece you're moving has a thin white edge, and glows when it's ready to lock.
    style.backgroundImage = blockBackground(outlineGroup);
    style.boxShadow =
      state === 'outline-resting'
        ? `inset 0 0 0 1px rgba(255, 255, 255, 0.7), 0 0 14px 1px rgba(${channels(outlineColor)}, 0.7)`
        : 'inset 0 0 0 1px rgba(255, 255, 255, 0.55)';
  } else if (state === 'highlight') {
    style.backgroundImage = blockBackground(highlightGroup);
  }
  return style;
}

/** Renders the playfield grid, the piloted piece's outline, and any highlight cells. */
export function Board({
  grid,
  colorGrid,
  outlineCells = [],
  outlinePiece,
  outlineResting = false,
  highlightCells = [],
  highlightPiece,
  overlay,
}: BoardProps) {
  const outline = new Set(onBoard(outlineCells).map(([r, c]) => keyOf(r, c)));
  const highlight = new Set(onBoard(highlightCells).map(([r, c]) => keyOf(r, c)));

  const outlineGroup = outlinePiece ? PIECE_GROUP[outlinePiece] : WHITE_GROUP;
  const outlineColor = LEVEL18_PALETTE[outlineGroup];
  const highlightGroup = highlightPiece ? PIECE_GROUP[highlightPiece] : WHITE_GROUP;

  return (
    <div className="board-well">
      <div role="grid" aria-label={playCopy.boardLabel} className="board">
        {grid.map((row, r) =>
          row.map((cell, c) => {
            const state = cellState(
              Boolean(cell),
              outline.has(keyOf(r, c)),
              outlineResting,
              highlight.has(keyOf(r, c)),
            );
            const filledGroup = (colorGrid?.[r]?.[c] || WHITE_GROUP) as ColorGroup;
            const style = cellStyle({
              state,
              filledGroup,
              outlineGroup,
              outlineColor,
              highlightGroup,
            });

            return (
              <div
                key={keyOf(r, c)}
                role="gridcell"
                data-testid={`cell-${r}-${c}`}
                data-state={state}
                className={`cell nes-cell cell-${state}${state === 'highlight' ? ' is-highlight' : ''}`}
                style={style}
              />
            );
          }),
        )}
        {overlay}
      </div>
    </div>
  );
}
