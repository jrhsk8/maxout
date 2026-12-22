/** Checks that the pieces worked out from a console game add up. It never changes them. */

import { sameOccupancy } from '@trainer/core';

import type { ExtractedPlacement } from '../analysis/index.js';
import { countFilledCells } from './board-codec.js';

export type ReconstructionIssueKind =
  /** This piece's start board is not the previous piece's end board. */
  'chain-break' | 'illegal-step' | 'lines-regression' | 'score-regression' | 'clear-mismatch';

export interface ReconstructionIssue {
  /** 1-based index of the placement the issue attaches to. */
  index: number;
  kind: ReconstructionIssueKind;
  detail: string;
  /** Placements the reconstruction likely dropped here (chain breaks only). */
  lostEstimate: number;
}

export interface ReconstructionReport {
  issues: ReconstructionIssue[];
  /** 1 means every piece checks out. */
  consistency: number;
  estimatedLost: number;
}

export function checkReconstruction(
  placements: readonly ExtractedPlacement[],
): ReconstructionReport {
  const issues: ReconstructionIssue[] = [];
  const flagged = new Set<number>();
  let estimatedLost = 0;

  const flag = (
    index: number,
    kind: ReconstructionIssueKind,
    detail: string,
    lostEstimate = 0,
  ): void => {
    issues.push({ index, kind, detail, lostEstimate });
    flagged.add(index);
  };

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const prev = i > 0 ? placements[i - 1] : null;
    const next = i + 1 < placements.length ? placements[i + 1] : null;

    if (prev && !sameOccupancy(p.boardBefore, prev.boardAfter)) {
      const jump = Math.abs(countFilledCells(p.boardBefore) - countFilledCells(prev.boardAfter));
      const lost = Math.max(1, Math.round(jump / 4));
      estimatedLost += lost;
      flag(
        p.index,
        'chain-break',
        `start board differs from the previous end board by ${jump} cells`,
        lost,
      );
    }
    if (prev && p.lines < prev.lines) {
      flag(p.index, 'lines-regression', `lines ${prev.lines} -> ${p.lines}`);
    }
    if (prev && p.score < prev.score) {
      flag(p.index, 'score-regression', `score ${prev.score} -> ${p.score}`);
    }

    // A piece adds 4 cells and a line removes 10.
    const delta = countFilledCells(p.boardBefore) + 4 - countFilledCells(p.boardAfter);
    if (delta < 0 || delta > 40 || delta % 10 !== 0) {
      flag(p.index, 'illegal-step', `board delta ${delta} is not one piece minus whole rows`);
      continue;
    }
    // The board and the line counter have to agree.
    if (next) {
      const boardCleared = delta / 10;
      const counterCleared = next.lines - p.lines;
      if (counterCleared >= 0 && counterCleared <= 4 && counterCleared !== boardCleared) {
        flag(
          p.index,
          'clear-mismatch',
          `board cleared ${boardCleared} line(s), counter shows ${counterCleared}`,
        );
      }
    }
  }

  const clean = placements.length - flagged.size;
  return {
    issues,
    consistency: placements.length ? clean / placements.length : 1,
    estimatedLost,
  };
}
