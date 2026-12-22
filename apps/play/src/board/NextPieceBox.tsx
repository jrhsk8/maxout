/** The next box in puzzles. */

import { ORIENTATIONS, type Piece } from '@trainer/core';
import { SPAWN_ROTATION } from '@trainer/game';

import { playCopy } from '../copy/play.js';
import { blockBackground, PIECE_GROUP } from './nes.js';

export interface NextPieceBoxProps {
  /** The next piece, or null when there is no lookahead (placement 2). */
  piece: Piece | null;
  /** Level whose palette colors the piece (defaults to 18, the puzzle rail's). */
  level?: number;
}

// Every piece fits in 4 by 2, so the box never changes size.
const FOOT_COLS = 4;
const FOOT_ROWS = 2;

function spawnShape(piece: Piece): { rows: number; cols: number; filled: Set<string> } {
  const cells = ORIENTATIONS[piece][SPAWN_ROTATION[piece]];
  let rows = 0;
  let cols = 0;
  const filled = new Set<string>();
  for (const [r, c] of cells) {
    filled.add(`${r}-${c}`);
    rows = Math.max(rows, r + 1);
    cols = Math.max(cols, c + 1);
  }
  return { rows, cols, filled };
}

export function NextPieceBox({ piece, level = 18 }: NextPieceBoxProps) {
  const shape = piece ? spawnShape(piece) : null;
  // Center the piece's bounding box within the fixed footprint.
  const rowOffset = shape ? Math.floor((FOOT_ROWS - shape.rows) / 2) : 0;
  const colOffset = shape ? Math.floor((FOOT_COLS - shape.cols) / 2) : 0;
  // The real next box changes color with the level too.
  const background = piece ? blockBackground(PIECE_GROUP[piece], level) : '';

  return (
    <div className="next-box" aria-label={playCopy.nextPieceBoxLabel}>
      <p className="next-box-label">{playCopy.next}</p>
      <div
        className="next-well"
        data-testid={piece ? 'next-piece' : undefined}
        role={piece ? 'img' : undefined}
        aria-label={piece ? playCopy.nextPieceCell(piece) : undefined}
        aria-hidden={piece ? undefined : true}
      >
        {piece ? <span className="sr-only">{piece}</span> : null}
        <div className="next-piece-grid" aria-hidden="true">
          {Array.from({ length: FOOT_ROWS * FOOT_COLS }, (_, i) => {
            const r = Math.floor(i / FOOT_COLS);
            const c = i % FOOT_COLS;
            const isFilled = shape?.filled.has(`${r - rowOffset}-${c - colOffset}`) ?? false;
            return (
              <div
                key={`${r}-${c}`}
                data-cell={`${r}-${c}`}
                data-testid={isFilled ? 'next-filled' : 'next-empty'}
                className={`next-cell nes-cell ${isFilled ? 'next-cell-filled' : 'next-cell-empty'}`}
                style={isFilled ? { backgroundImage: background } : undefined}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
