/** The numbers behind the trends report. */

import { median } from './execution.js';
import { fiveTapRead } from './five-tap.js';
import {
  type Category,
  type EscapeIncident,
  type GradedPlacement,
  type PieceExecution,
  TREND_GAMES_SHARE,
  TREND_MARGIN,
  TREND_MIN_BODY,
  TREND_MIN_INSTANCES,
} from './model.js';
import { tierWeight } from './stats.js';

/** One graded game's evidence, the unit `sessionTrends` pools over. */
export interface SessionGame {
  number: number;
  graded: GradedPlacement[];
  execs: PieceExecution[];
  escapes: EscapeIncident[];
}

/** Small changes are "steady". */
export function trendWord(earlier: number, later: number, downIsGood: boolean): string {
  const base = Math.max(Math.abs(earlier), 1e-6);
  const change = (later - earlier) / base;
  if (Math.abs(change) < TREND_MARGIN) return 'steady';
  const improved = downIsGood ? change < 0 : change > 0;
  return improved ? 'improving' : 'worse';
}

export interface CategoryStat {
  category: Category;
  instances: number;
  gamesWith: number;
  weightSum: number;
}

export interface ClaimedCategory extends CategoryStat {
  trend: { earlierRate: number; laterRate: number } | null;
}

/** One game's row in the session table. */
export interface PerGameRow {
  number: number;
  score: number;
  lines: number;
  tetrisRatePct: number;
  judgedCount: number;
  topHabit: Category | null;
}

export interface HalvesRow {
  tetrisRatePct: number;
  burnedPer10: number;
  meanLoss: number;
  recovery: number | null;
  burstMedian: number | null;
  /** Null when they never tried one. */
  fiveTapRatePct: number | null;
}

export type ImprovingMetric = 'tetris-rate' | 'placement-quality' | 'recovery-speed';

export interface SessionTrends {
  n: number;
  claimed: ClaimedCategory[];
  /** Categories seen but not yet claimed. */
  belowBar: CategoryStat[];
  /** Needs enough games to compare earlier with later. */
  timeViewOn: boolean;
  halfSize: number;
  bestScore: number;
  whole: HalvesRow;
  earlier: HalvesRow;
  later: HalvesRow;
  improving: ImprovingMetric[];
  perGame: PerGameRow[];
}

function judgedOf(b: SessionGame): GradedPlacement[] {
  return b.graded.filter((g) => g.tier !== null && !g.scrambled);
}

function habitRate(
  games: SessionGame[],
  cat: Category,
  judgedByGame: Map<SessionGame, GradedPlacement[]>,
): number {
  return (
    games.reduce(
      (sum, b) =>
        sum +
        judgedByGame
          .get(b)!
          .filter((m) => m.categories.includes(cat))
          .reduce((s, m) => s + tierWeight(m.tier!), 0),
      0,
    ) / games.length
  );
}

function clearsOf(b: SessionGame): number[] {
  return b.graded.map((g) => g.playerCleared);
}

function tetrisRatePctOf(games: SessionGame[]): number {
  const lines = games.flatMap(clearsOf).reduce((a, c) => a + c, 0);
  const tetris = games
    .flatMap(clearsOf)
    .filter((c) => c === 4)
    .reduce((a, c) => a + c, 0);
  return lines ? (tetris / lines) * 100 : 0;
}

// Per 10 lines, or short games would look like they burn less.
function burnedPer10Of(games: SessionGame[]): number {
  const lines = games.flatMap(clearsOf).reduce((a, c) => a + c, 0);
  const burned = games
    .flatMap(clearsOf)
    .filter((c) => c >= 1 && c <= 3)
    .reduce((a, c) => a + c, 0);
  return lines ? (burned / lines) * 10 : 0;
}

function meanLossOf(games: SessionGame[]): number {
  const losses = games.flatMap((b) =>
    b.graded.filter((g) => !g.scrambled && !g.lossCapped && g.loss !== null).map((g) => g.loss!),
  );
  return losses.length ? losses.reduce((a, l) => a + l, 0) / losses.length : 0;
}

function recoveryOf(games: SessionGame[]): number | null {
  const r = games.flatMap((b) =>
    b.escapes.map((e) => e.playerPieces).filter((p): p is number => p !== null),
  );
  return r.length ? r.reduce((a, p) => a + p, 0) / r.length : null;
}

function burstMedianOf(games: SessionGame[]): number | null {
  return median(
    games.flatMap((b) => b.execs.filter((e) => e.displayHz !== null).map((e) => e.displayHz!)),
  );
}

// Out of the ones they tried. Not trying one is a choice, and that's counted somewhere else.
function fiveTapRatePctOf(games: SessionGame[]): number | null {
  let attempted = 0;
  let landed = 0;
  for (const b of games) {
    b.graded.forEach((g, i) => {
      const read = fiveTapRead(g, b.execs[i]);
      if (read === null || read === 'declined') return;
      attempted++;
      if (read === 'landed') landed++;
    });
  }
  return attempted ? (landed / attempted) * 100 : null;
}

function halvesRow(games: SessionGame[]): HalvesRow {
  return {
    tetrisRatePct: tetrisRatePctOf(games),
    burnedPer10: burnedPer10Of(games),
    meanLoss: meanLossOf(games),
    recovery: recoveryOf(games),
    burstMedian: burstMedianOf(games),
    fiveTapRatePct: fiveTapRatePctOf(games),
  };
}

function scoreOf(b: SessionGame): number {
  const last = b.graded[b.graded.length - 1]?.placement;
  return last?.scoreAfter ?? last?.score ?? 0;
}

export function sessionTrends(games: SessionGame[]): SessionTrends {
  const n = games.length;
  const judgedByGame = new Map<SessionGame, GradedPlacement[]>(games.map((b) => [b, judgedOf(b)]));

  const cats = new Map<Category, { instances: number; gamesWith: number; weightSum: number }>();
  for (const b of games) {
    const seen = new Set<Category>();
    for (const m of judgedByGame.get(b)!) {
      for (const c of m.categories) {
        const s = cats.get(c) ?? { instances: 0, gamesWith: 0, weightSum: 0 };
        s.instances++;
        s.weightSum += tierWeight(m.tier!);
        if (!seen.has(c)) {
          s.gamesWith++;
          seen.add(c);
        }
        cats.set(c, s);
      }
    }
  }
  const claimedBase = [...cats.entries()]
    .filter(
      ([, s]) =>
        s.gamesWith >= Math.ceil(n * TREND_GAMES_SHARE) && s.instances >= TREND_MIN_INSTANCES,
    )
    .sort((a, b) => b[1].weightSum / n - a[1].weightSum / n);
  const headlineIdx = claimedBase.findIndex(([c]) => c !== 'better shape');
  if (headlineIdx > 0) claimedBase.unshift(...claimedBase.splice(headlineIdx, 1));
  const belowBarBase = [...cats.entries()].filter(([c]) => !claimedBase.some(([cc]) => cc === c));

  const half = Math.floor(n / 2);
  const earlierGames = games.slice(0, half);
  const laterGames = games.slice(n - half);
  const timeViewOn = n >= TREND_MIN_BODY;

  const claimed: ClaimedCategory[] = claimedBase.map(([category, s]) => ({
    category,
    instances: s.instances,
    gamesWith: s.gamesWith,
    weightSum: s.weightSum,
    trend: timeViewOn
      ? {
          earlierRate: habitRate(earlierGames, category, judgedByGame),
          laterRate: habitRate(laterGames, category, judgedByGame),
        }
      : null,
  }));
  const belowBar: CategoryStat[] = belowBarBase.map(([category, s]) => ({
    category,
    instances: s.instances,
    gamesWith: s.gamesWith,
    weightSum: s.weightSum,
  }));

  const whole = halvesRow(games);
  const earlier = halvesRow(earlierGames);
  const later = halvesRow(laterGames);

  const improving: ImprovingMetric[] = [];
  if (timeViewOn) {
    if (trendWord(earlier.tetrisRatePct, later.tetrisRatePct, false) === 'improving')
      improving.push('tetris-rate');
    if (trendWord(earlier.meanLoss, later.meanLoss, true) === 'improving')
      improving.push('placement-quality');
    if (
      earlier.recovery !== null &&
      later.recovery !== null &&
      trendWord(earlier.recovery, later.recovery, true) === 'improving'
    ) {
      improving.push('recovery-speed');
    }
  }

  const perGame: PerGameRow[] = games.map((b) => {
    const last = b.graded[b.graded.length - 1]?.placement;
    const judged = judgedByGame.get(b)!;
    const topHabit =
      [...new Set(judged.flatMap((m) => m.categories))]
        .filter((c) => c !== 'better shape')
        .sort((a, c) => habitRate([b], c, judgedByGame) - habitRate([b], a, judgedByGame))[0] ??
      null;
    return {
      number: b.number,
      score: scoreOf(b),
      lines: last?.lines ?? 0,
      tetrisRatePct: tetrisRatePctOf([b]),
      judgedCount: judged.length,
      topHabit,
    };
  });

  return {
    n,
    claimed,
    belowBar,
    timeViewOn,
    halfSize: half,
    bestScore: Math.max(...games.map(scoreOf)),
    whole,
    earlier,
    later,
    improving,
    perGame,
  };
}
