/** Loads every puzzle's board and pieces, to check new ones aren't copies. */

import { decodeBoard } from '@trainer/core';
import type { DataAccess } from '@trainer/data';

import { asPiece } from '../gen-harness.js';
import { answerSeat } from '../pipeline/consensus.js';
import type { BankKey } from '../pipeline/dedup.js';

export async function loadActiveBankKeys(db: DataAccess): Promise<BankKey[]> {
  const rows = await db.scanPuzzles(['board', 'piece1', 'piece2', 'optimal_line', 'combos'], {
    active: true,
  });
  return rows.map((r) => {
    const piece1 = asPiece(r.piece1, `on puzzle with board ${r.board}`);
    const piece2 = asPiece(r.piece2, `on puzzle with board ${r.board}`);
    const seat = answerSeat({
      board: r.board,
      piece1,
      piece2,
      optimalLine: r.optimal_line,
      combos: r.combos,
    });
    return {
      board: decodeBoard(r.board),
      piece1,
      piece2,
      seat: seat?.cells,
      seatPiece: seat?.piece,
    };
  });
}
