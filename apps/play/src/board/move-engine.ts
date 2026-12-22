/** How a puzzle piece moves when you press a button. */

import {
  buildReachableSet,
  COLS,
  type Grid,
  isResting,
  lateralMove,
  moveToColumn,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  reachableStates,
  spawnColumn,
  spin as coreSpin,
} from '@trainer/core';
import { SPAWN_ROTATION } from '@trainer/game';

/** The piece's current rotation, position, resting flag, and rendered cells. */
export interface MoveState {
  rotation: number;
  row: number;
  col: number;
  resting: boolean;
  outlineCells: readonly [number, number][];
}

export interface MoveEngine {
  /** The piece's current rotation, position, and rendered cells. */
  state(): MoveState;
  moveLeft(): void;
  moveRight(): void;
  /** Drop exactly one row, if a row below is reachable. */
  softDrop(): void;
  snapDown(): void;
  raise(): void;
  rotateCw(): void;
  rotateCcw(): void;
  dragToCol(targetCol: number): void;
  /** 0 is the left edge of the board and 1 is the right. */
  dragToClientFraction(fraction: number): void;
  /** The resting placement if the piece currently rests, otherwise null. */
  confirm(): { rotation: number; col: number; row: number } | null;
  reset(): void;
}

export function createMoveEngine(board: Grid, piece: Piece, onChange: () => void): MoveEngine {
  const rotationCount = ORIENTATIONS[piece].length;
  const reachableList = reachableStates(board, piece);
  const reachable = buildReachableSet(reachableList);

  // Our first rotation isn't the one the NES starts with.
  function spawnPose(): { rotation: number; col: number } {
    const spawnRot = SPAWN_ROTATION[piece];
    const c = spawnColumn(board, piece, spawnRot);
    return reachable.has(spawnRot, 0, c) ? { rotation: spawnRot, col: c } : { rotation: 0, col: c };
  }

  let { rotation, col } = spawnPose();
  let row = 0;

  function canReach(rot: number, r: number, c: number): boolean {
    return reachable.has(rot, r, c);
  }

  function computeResting(): boolean {
    return isResting(board, piece, rotation, row, col);
  }

  function computeOutline(): readonly [number, number][] {
    return pieceCells(piece, rotation, row, col);
  }

  function lateral(dir: -1 | 1): void {
    const next = lateralMove(board, piece, rotation, row, col, dir, reachableList);
    if (!next) return;
    col = next.col;
    row = next.row;
    onChange();
  }

  // Goes one row at a time, so it stops on top of an overhang.
  function snapDown(): void {
    let moved = false;
    while (canReach(rotation, row + 1, col)) {
      row++;
      moved = true;
    }
    if (moved) onChange();
  }

  function dragToCol(targetCol: number): void {
    const direct = moveToColumn(board, piece, rotation, row, targetCol, reachableList);
    if (direct) {
      if (direct.col === col && direct.row === row) return;
      col = direct.col;
      row = direct.row;
      onChange();
      return;
    }
    const step = targetCol > col ? 1 : -1;
    let c = col;
    let r = row;
    while (c !== targetCol) {
      const next = lateralMove(board, piece, rotation, r, c, step as -1 | 1, reachableList);
      if (!next) break;
      c = next.col;
      r = next.row;
    }
    if (c !== col || r !== row) {
      col = c;
      row = r;
      onChange();
    }
  }

  return {
    state() {
      return {
        rotation,
        row,
        col,
        resting: computeResting(),
        outlineCells: computeOutline(),
      };
    },

    moveLeft() {
      lateral(-1);
    },
    moveRight() {
      lateral(1);
    },

    softDrop() {
      if (canReach(rotation, row + 1, col)) {
        row++;
        onChange();
      }
    },

    snapDown,

    raise() {
      if (canReach(rotation, row - 1, col)) {
        row--;
        onChange();
      }
    },

    rotateCw() {
      // An O can't rotate, so rotating drops it.
      if (rotationCount < 2) {
        snapDown();
        return;
      }
      const next = coreSpin(board, piece, rotation, row, col, 'cw', reachableList);
      if (next) {
        rotation = next.rotation;
        row = next.row;
        col = next.col;
        onChange();
      }
    },

    rotateCcw() {
      if (rotationCount < 2) {
        snapDown();
        return;
      }
      const next = coreSpin(board, piece, rotation, row, col, 'ccw', reachableList);
      if (next) {
        rotation = next.rotation;
        row = next.row;
        col = next.col;
        onChange();
      }
    },

    dragToCol,

    dragToClientFraction(fraction: number) {
      const fingerCol = Math.floor(fraction * COLS);
      const cols = ORIENTATIONS[piece][rotation].map(([, c]) => c);
      const minC = Math.min(...cols);
      const maxC = Math.max(...cols);
      const lo = -minC;
      const hi = COLS - 1 - maxC;
      // Center the piece's bounding box under the finger before clamping.
      const center = Math.round((minC + maxC) / 2);
      const targetCol = Math.min(hi, Math.max(lo, fingerCol - center));
      dragToCol(targetCol);
    },

    confirm() {
      if (!computeResting()) return null;
      return { rotation, col, row };
    },

    reset() {
      ({ rotation, col } = spawnPose());
      row = 0;
      onChange();
    },
  };
}
