/** Writes the old console game format, so tests can check it still opens. */

import type { ExtractedPlacement } from '../analysis/index.js';
import { packBoard } from './board-codec.js';

/** One diagnostic event in the old extractor's forensic trail. */
export interface CaptureDiagnostic {
  read: number;
  kind: string;
  detail?: string;
}

export function encodeCapturePlacements(
  placements: readonly ExtractedPlacement[],
  diagnostics: readonly CaptureDiagnostic[] = [],
): string {
  const tuples = placements.map((p) => [
    packBoard(Uint8Array.from(p.boardBefore)),
    p.piece,
    p.nextPiece ?? '',
    p.level,
    p.lines,
    p.score,
    packBoard(Uint8Array.from(p.boardAfter)),
    p.scoreAfter,
    p.gapBefore ?? '',
  ]);
  const diag = diagnostics.map((d) => [d.read, d.kind, d.detail ?? '']);
  return JSON.stringify({ v: 2, kind: 'capture-analysis', placements: tuples, diag });
}
