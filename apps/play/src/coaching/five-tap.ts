/** Finds the five taps in a game and how they went. */

import { type GradedPlacement, I_VERTICAL_ROTATION, type PieceExecution } from './model.js';
import { type Segment, type SegmentedStat, segmentOf } from './stats.js';

/** This many taps left means they were really trying. */
const ATTEMPT_BURST_TAPS = 3;

/** This far left counts too. A flat longbar starts on column 3. */
const DRIVEN_LEFT_MAX_COL = 2;

/** One placement's five-tap read: `'landed'`, `'locked-short'`, `'bailed'`, or `'declined'`. */
export type FiveTapRead = 'landed' | 'locked-short' | 'bailed' | 'declined';

export function fiveTapRead(
  g: GradedPlacement,
  exec: PieceExecution | undefined,
): FiveTapRead | null {
  if (g.placement.piece !== 'I') return null;
  const best = g.bestLanding;
  if (!best || best.rotation !== I_VERTICAL_ROTATION || best.col !== 0) return null;
  const p = g.playerLanding;
  if (!p) return null;
  if (p.rotation === I_VERTICAL_ROTATION && p.col === 0) return 'landed';
  if (p.rotation === I_VERTICAL_ROTATION && p.col <= DRIVEN_LEFT_MAX_COL) return 'locked-short';
  const leftBurst =
    exec?.bursts.some((b) => b.direction === 'left' && b.taps >= ATTEMPT_BURST_TAPS) ?? false;
  if (leftBurst && p.col <= DRIVEN_LEFT_MAX_COL) return 'bailed';
  return 'declined';
}

export interface FiveTapStats {
  cameUp: SegmentedStat;
  attempted: SegmentedStat;
  landed: SegmentedStat;
}

export function fiveTapStats(graded: GradedPlacement[], execs: PieceExecution[]): FiveTapStats {
  const reads = graded.map((g, i) => ({
    level: g.placement.level,
    read: fiveTapRead(g, execs[i]),
  }));
  const count = (pool: typeof reads, keep: (r: FiveTapRead) => boolean) =>
    pool.filter((r) => r.read !== null && keep(r.read)).length;
  const segs: Segment[] = ['pre-transition', '19-28', '29+'];
  const stat = (keep: (r: FiveTapRead) => boolean): SegmentedStat => ({
    whole: count(reads, keep),
    bySegment: Object.fromEntries(
      segs.map((s) => {
        const pool = reads.filter((r) => segmentOf(r.level) === s);
        return [s, pool.length ? count(pool, keep) : null];
      }),
    ) as Record<Segment, number | null>,
  });
  return {
    cameUp: stat(() => true),
    attempted: stat((r) => r !== 'declined'),
    landed: stat((r) => r === 'landed'),
  };
}
