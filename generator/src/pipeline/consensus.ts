/** Drops puzzles BetaTetris doesn't agree with. */

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  applyPlacement,
  applyRestingPlacement,
  boardKey,
  cellCount,
  type ComboTable,
  decodeBoard,
  type Grid,
  isPiece,
  type Line,
  maneuver,
  type Piece,
  pieceCells,
  restingCells,
  restingLineForEntry,
} from '@trainer/core';

import { type AnswerSeat, type BankKey, boardHamming, sameAnswerNeighbourhood } from './dedup.js';

/** The minimum a puzzle must expose to be consensus-checked. */
export interface ConsensusPuzzle {
  id?: string;
  number?: number | null;
  /** 200-char encoded start board (`encodeBoard`). */
  board: string;
  piece1: string;
  piece2: string;
  /** The stored optimal two-placement line (rank-1 combo). */
  optimalLine: Line;
  combos?: ComboTable | null;
}

function asPiece(value: string, field: 'piece1' | 'piece2', p: ConsensusPuzzle): Piece {
  if (!isPiece(value)) {
    const label = p.id ?? (p.number != null ? `#${p.number}` : '(no id)');
    throw new Error(`invalid ${field} "${value}" on puzzle ${label}`);
  }
  return value;
}

/** Outcome keys after the stored optimal's piece-1 (and both) placements. */
export function consensusKeys(p: ConsensusPuzzle): { p1Key: string; fullKey: string } {
  const board0 = decodeBoard(p.board);
  const piece1 = asPiece(p.piece1, 'piece1', p);
  const piece2 = asPiece(p.piece2, 'piece2', p);
  const entry = p.combos?.entries?.[0];
  if (entry?.boardKey) {
    const line = restingLineForEntry(board0, piece1, piece2, entry);
    if (line) {
      const afterP1 = applyRestingPlacement(board0, piece1, line.p1);
      return { p1Key: boardKey(afterP1), fullKey: entry.boardKey };
    }
  }
  const afterP1 = applyPlacement(board0, piece1, p.optimalLine[0]);
  const afterP2 = applyPlacement(afterP1, piece2, p.optimalLine[1]);
  return { p1Key: boardKey(afterP1), fullKey: boardKey(afterP2) };
}

/** Where the piece that matters goes. Usually the first one, or the second when that's the spin. */
export interface AnswerSeatInfo {
  piece: Piece;
  cells: AnswerSeat;
}

/** The cells the ENGINE's answer rests in, for the answer-window dedup rule. */
export function answerSeat(p: ConsensusPuzzle): AnswerSeatInfo | null {
  const board0 = decodeBoard(p.board);
  const piece1 = asPiece(p.piece1, 'piece1', p);
  const piece2 = asPiece(p.piece2, 'piece2', p);
  const entry = p.combos?.entries?.[0];
  if (entry?.boardKey) {
    const line = restingLineForEntry(board0, piece1, piece2, entry);
    if (line) {
      if (maneuver(board0, piece1, line.p1) === 'hard-drop') {
        const board1 = applyRestingPlacement(board0, piece1, line.p1);
        if (cellCount(board1) === cellCount(board0) + 4) {
          const kind2 = maneuver(board1, piece2, line.p2);
          if (kind2 === 'tuck' || kind2 === 'spin')
            return {
              piece: piece2,
              cells: pieceCells(piece2, line.p2.rotation, line.p2.row, line.p2.col),
            };
        }
      }
      return {
        piece: piece1,
        cells: pieceCells(piece1, line.p1.rotation, line.p1.row, line.p1.col),
      };
    }
  }
  const cells = restingCells(board0, piece1, p.optimalLine[0]);
  return cells ? { piece: piece1, cells } : null;
}

export interface ConsensusKeyRow {
  id: string;
  number: number | null;
  board: string;
  piece1: string;
  piece2: string;
  /** BetaTetris has to like this one. */
  p1_key: string;
  full_key: string;
}

/** Why a puzzle was dropped (or `null` when kept). */
export type ConsensusReason =
  | 'disagree'
  | 'disagree-p2'
  | 'unreachable'
  | 'odd-parity'
  | 'inject-mismatch'
  | 'bt-error'
  | 'duplicate';

export interface ConsensusDedup {
  existing: readonly BankKey[];
  /** Same-piece-pair near-duplicate distance (production default 4). */
  maxHamming: number;
}

export type ConsensusPolicy = { kind: 'strict' } | { kind: 'relaxed-rank'; maxRank: number };

interface SeenPuzzle {
  grid: Grid;
  piece1: string;
  piece2: string;
  seat?: AnswerSeat;
  seatPiece?: string;
}

function isConsensusDuplicate(
  grid: Grid,
  p1: string,
  p2: string,
  seat: AnswerSeatInfo | null,
  seen: ReadonlyArray<SeenPuzzle>,
  maxHamming: number,
): boolean {
  for (const s of seen) {
    const d = boardHamming(s.grid, grid);
    if (d === 0) return true;
    if (s.piece1 === p1 && s.piece2 === p2 && d <= maxHamming) return true;
    // Go by the spin, whichever piece it is.
    if (
      seat &&
      (s.seatPiece ?? s.piece1) === seat.piece &&
      sameAnswerNeighbourhood(
        { board: s.grid, seat: s.seat },
        { board: grid, seat: seat.cells },
        maxHamming,
      )
    )
      return true;
  }
  return false;
}

export interface ConsensusVerdict {
  number: number | null;
  id: string | null;
  keep: boolean;
  reason: ConsensusReason | null;
  /** Where our first move ranks in BetaTetris's list. Null if it can't get there. */
  rank: number | null;
  /** Out of the 7 pieces that could come after, how many agree on our second move. */
  p2_agree: number | null;
  /** Total p3 values checked (always 7 when piece-2 was evaluated). */
  p2_of: number | null;
}

/** Has to answer in the same order. */
export type ConsensusJudge = (
  rows: ConsensusKeyRow[],
) => Promise<Array<ConsensusVerdict | undefined>>;

export interface ConsensusResult<T extends ConsensusPuzzle> {
  kept: T[];
  dropped: Array<{ puzzle: T; reason: ConsensusReason }>;
  keepRate: number;
  btErrors: number;
  /** The raw per-puzzle verdicts, in input order. */
  verdicts: ConsensusVerdict[];
}

export async function filterByConsensus<T extends ConsensusPuzzle>(
  puzzles: T[],
  judge: ConsensusJudge,
  dedup?: ConsensusDedup,
  policy: ConsensusPolicy = { kind: 'strict' },
): Promise<ConsensusResult<T>> {
  if (puzzles.length === 0) {
    return { kept: [], dropped: [], keepRate: 1, btErrors: 0, verdicts: [] };
  }

  // Check for copies first, so none can get past this.
  const dupDrops = new Set<number>();
  if (dedup) {
    const seen: SeenPuzzle[] = dedup.existing.map((k) => ({
      grid: k.board,
      piece1: k.piece1,
      piece2: k.piece2,
      seat: k.seat,
      seatPiece: k.seatPiece,
    }));
    puzzles.forEach((p, i) => {
      const grid = decodeBoard(p.board);
      const seat = answerSeat(p);
      if (isConsensusDuplicate(grid, p.piece1, p.piece2, seat, seen, dedup.maxHamming))
        dupDrops.add(i);
      else
        seen.push({
          grid,
          piece1: p.piece1,
          piece2: p.piece2,
          seat: seat?.cells,
          seatPiece: seat?.piece,
        });
    });
  }

  const rows: ConsensusKeyRow[] = puzzles.map((p, i) => {
    const { p1Key, fullKey } = consensusKeys(p);
    return {
      id: p.id ?? String(i),
      number: p.number ?? null,
      board: p.board,
      piece1: p.piece1,
      piece2: p.piece2,
      p1_key: p1Key,
      full_key: fullKey,
    };
  });

  // Don't waste time on copies.
  const judgeRows = rows.filter((_, i) => !dupDrops.has(i));
  const judgeVerdicts = await judge(judgeRows);
  const verdictById = new Map(judgeRows.map((r, j) => [r.id, judgeVerdicts[j]] as const));

  const kept: T[] = [];
  const dropped: Array<{ puzzle: T; reason: ConsensusReason }> = [];
  let btErrors = 0;
  const out: ConsensusVerdict[] = [];
  for (let i = 0; i < puzzles.length; i++) {
    if (dupDrops.has(i)) {
      dropped.push({ puzzle: puzzles[i], reason: 'duplicate' });
      out.push({
        number: rows[i].number,
        id: rows[i].id,
        keep: false,
        reason: 'duplicate',
        rank: null,
        p2_agree: null,
        p2_of: null,
      });
      continue;
    }
    const v = verdictById.get(rows[i].id);
    // No answer means no.
    if (!v) {
      dropped.push({ puzzle: puzzles[i], reason: 'bt-error' });
      btErrors++;
      out.push({
        number: rows[i].number,
        id: rows[i].id,
        keep: false,
        reason: 'bt-error',
        rank: null,
        p2_agree: null,
        p2_of: null,
      });
      continue;
    }
    out.push(v);
    const policyKeeps =
      v.keep || (policy.kind === 'relaxed-rank' && v.rank !== null && v.rank <= policy.maxRank);
    if (policyKeeps) {
      kept.push(puzzles[i]);
    } else {
      const reason = v.reason ?? 'bt-error';
      if (reason === 'bt-error') btErrors++;
      dropped.push({ puzzle: puzzles[i], reason });
    }
  }

  return {
    kept,
    dropped,
    keepRate: kept.length / puzzles.length,
    btErrors,
    verdicts: out,
  };
}

const CONSENSUS_PY = 'engines/betatetris/consensus.py';

export function runConsensusJudge(
  spawnJudge: (inPath: string, outPath: string) => Promise<void>,
  tmpLabel = 'bt-consensus',
): ConsensusJudge {
  return async (rows: ConsensusKeyRow[]): Promise<Array<ConsensusVerdict | undefined>> => {
    const dir = mkdtempSync(join(tmpdir(), `${tmpLabel}-`));
    try {
      const inPath = join(dir, 'keys.json');
      const outPath = join(dir, 'verdict.json');
      writeFileSync(inPath, JSON.stringify(rows));

      await spawnJudge(inPath, outPath);

      const raw = JSON.parse(readFileSync(outPath, 'utf8')) as ConsensusVerdict[];
      // Match them up by id, so a missing one counts as a no.
      const byId = new Map(raw.map((v) => [v.id, v]));
      return rows.map((r) => byId.get(r.id));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

export function betaTetrisJudge(opts: { cwd?: string; runner?: string } = {}): ConsensusJudge {
  const cwd = opts.cwd ?? process.cwd();
  const runner = opts.runner ?? 'bt-run';
  return runConsensusJudge((inPath, outPath) => {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(runner, ['python', CONSENSUS_PY, inPath, outPath], {
        cwd,
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(`consensus.py exited ${code}`)),
      );
    });
  }, 'bt-consensus');
}
