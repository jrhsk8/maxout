/** Text for the coaching report and trends. */

import type { PuzzleTag } from '@trainer/core';

import type { Category, ImprovingMetric, Lens, Recommendation, Tier } from '../coaching/index.js';
import { cap, LOADING_ENGINE_LABEL, plural } from './shared.js';

export const TIER_COPY: Record<Tier, string> = {
  slight: 'a small miss',
  notable: 'a clear miss',
  way: 'a big miss',
};

/** Goes in the middle of a sentence. */
export function habitClaim(category: Category, count: number): string {
  switch (category) {
    case 'covered the well':
      return count === 1 ? 'covered the well once' : `covered the well ${count} times`;
    case 'missed tetris':
      return `missed ${plural(count, 'tetris', 'tetrises')}`;
    case 'unnecessary burn':
      return `took ${plural(count, 'unnecessary burn')}`;
    case 'avoidable hole':
      return `created ${plural(count, 'avoidable hole')}`;
    case 'built a dependency':
      return `built ${plural(count, 'dependency', 'dependencies')}`;
    case 'missed tuck or spin':
      return count === 1 ? 'missed 1 tuck or spin' : `missed ${count} tucks or spins`;
    case 'better shape':
      return count === 1
        ? 'passed up a better shape once'
        : `passed up a better shape ${count} times`;
  }
}

/** `habitClaim` as its own sentence: "Created 16 avoidable holes." */
export function habitClaimLine(category: Category, count: number): string {
  return `${cap(habitClaim(category, count))}.`;
}

export const CATEGORY_PHRASE: Record<Category, string> = {
  'covered the well': 'covered the well',
  'missed tetris': 'a missed tetris',
  'unnecessary burn': 'an unnecessary burn',
  'avoidable hole': 'an avoidable hole',
  'built a dependency': 'built a dependency',
  'missed tuck or spin': 'a missed tuck or spin',
  'better shape': 'there was a better shape',
};

/** Which puzzles "Train this" opens. */
export const DRILL_ROUTE: Record<Category, PuzzleTag[]> = {
  'covered the well': ['well-maintenance'],
  'missed tetris': ['tetris', 'tetris-ready'],
  'unnecessary burn': ['burn'],
  'avoidable hole': ['clean-stacking'],
  'built a dependency': [
    'avoid-i-dependency',
    'avoid-s-dependency',
    'avoid-z-dependency',
    'avoid-j-dependency',
    'avoid-l-dependency',
  ],
  'missed tuck or spin': [
    'tuck',
    'spin',
    'spintuck',
    't-spin',
    's-spin',
    'z-spin',
    'l-spin',
    'j-spin',
  ],
  'better shape': ['clean-stacking'],
};

/** Player-visible name for one coaching lens (model.ts's `Lens.name`). */
export const LENS_LABELS: Record<Lens['name'], string> = {
  'das 10hz': 'DAS, 10Hz',
  'tap 10hz': 'Tap, 10Hz',
  'tap 12hz': 'Tap, 12Hz',
  'tap 15hz': 'Tap, 15Hz',
  'roll 15hz': 'Roll, 15Hz',
  'roll 20hz': 'Roll, 20Hz',
  'roll 24hz': 'Roll, 24Hz',
  'roll 30hz': 'Roll, 30Hz',
};

/** Null when the games were graded at different speeds. */
export function lensSpeedWord(lensName: Lens['name'] | null): string {
  if (lensName === null) return 'speed';
  if (lensName.startsWith('roll')) return 'rolling speed';
  if (lensName.startsWith('tap')) return 'tapping speed';
  return 'DAS speed';
}

export const coachingCopy = {
  backButton: '← Back',

  panelTitle: 'Coaching',
  expandReportButton: 'See the full report',
  collapseReportButton: 'Hide the full report',

  topRecEyebrow: 'The one thing to fix',
  topRecBuilding: 'Looking at your game…',

  lensPickerAriaLabel: 'grading speed',
  startButton: 'Start grading',

  // --- Progress ---
  gradingProgress: (done: number, total: number) => `Grading piece ${done} of ${total}…`,
  buildErrorPrefix: "Couldn't build the report: ",

  lensLine: (label: string) => `Graded for: ${label}`,
  evidenceDisplayLabel: (readRatePct: number) =>
    `read from Gym's input and hz displays on ${readRatePct}% of frames`,
  evidenceNativeLabel: 'recorded exactly',
  evidenceNoneLabel: 'not in this recording',
  evidencePrefix: 'Button presses: ',
  timestampPrefix: 'In the recording: ',

  // --- Work on this ---
  workOnThisTitle: 'Work on this',
  cleanGameMessage: 'Clean game. Nothing worth fixing.',
  allScrambleMessage:
    'By the time you made these mistakes, the board was already lost. The engine tops out from there too with the same pieces, so none of it counts against you.',
  shapeOnlyLine: (count: number) =>
    `Plus ${plural(count, 'placement')} where another spot would have left a better stack.`,
  biggestMissLine: (pieceIndex: number, phrase: string) =>
    `Your biggest mistake was piece ${pieceIndex}: ${phrase}.`,
  decidedAtLine: (pieceIndex: number, kind: string) =>
    `The game was already lost around piece ${pieceIndex} (${kind}). The engine tops out from that board too with your pieces, so nothing after it counts against you. Look at the moves that got you there.`,
  trainThisButton: 'Train this',
  showExampleButton: 'Show an example',
  showMissButton: 'Show me',

  // --- Scoreboard ---
  scoreboardTitle: 'Scoreboard',
  finalScoreLabel: 'Final score',
  linesLabel: 'Lines',
  levelReachedLabel: 'Level reached',
  scoreAtTransitionLabel: 'Score at the 19 transition',
  scoreAfterTransitionLabel: 'Points scored after it',

  // --- Stats ---
  statsTitle: 'Stats',
  statColumnStat: 'Stat',
  statColumnWhole: 'Whole game',
  statColumnPre: 'Pre-transition',
  statColumn1928: '19-28',
  statColumn29: '29+',
  tetrisRateRow: 'Tetris rate (TRT)',
  burnedLinesRow: 'Burned lines',
  meanLossRow: 'Average points lost per piece',
  mistakesRow: 'Mistakes',
  burnHeightRow: 'Stack height at burn (median, range)',
  burnSizesRow: 'Burn sizes (singles/doubles/triples)',
  qualitySplitStackRow: 'Points lost per piece, low vs high stack',
  qualitySplitTroubleRow: 'Points lost per piece, clean vs in trouble',
  /** Two loss figures set against each other, e.g. "4.5 vs 105.2". */
  splitVsLine: (a: string, b: string) => `${a} vs ${b}`,
  fiveTapsCameUpRow: 'Five-tap chances',
  fiveTapsLandedRow: 'Five-tap success',
  fiveTapCell: (landed: number | null, tried: number | null) =>
    landed === null || tried === null ? '-' : `${landed} of ${tried}`,
  droughtsRow: 'Droughts (13+ without a longbar)',
  closeCallsRow: (topRows: number) => `Close calls (stack into the top ${topRows} rows)`,
  timeHighRow: 'Time spent high',
  droughtsValue: (count: number, longest: number) => `${count}, longest ${longest}`,
  timeHighValue: (pct: number) => `${pct.toFixed(0)}% of placements`,

  // --- Tap speed and habits ---
  tapSpeedTitle: 'Tap speed and habits',
  medianBurstLine: (hz: string, count: number) =>
    count === 0
      ? "We couldn't read your tap speed in this game."
      : `You usually tap at about ${hz}hz, going by ${plural(count, 'piece')} read off Gym's hz display.`,
  bestHeldLine: (hz: string, count: number) =>
    count === 0
      ? 'You never tapped 5 or more times in a row.'
      : `Your fastest run of 5 or more taps was ${hz}hz. You had ${plural(count, 'piece')} with that many taps.`,
  meetingShareLine: (declaredHz: number, pct: string) =>
    `You hit the ${declaredHz}hz you picked on ${pct}% of your bursts.`,
  firstInputDelayLine: (medianFrames: string, latePct: string) =>
    `Your first press usually comes ${medianFrames} frames after the piece spawns. On ${latePct}% of pieces it was late, 6 frames or more.`,
  noExecEvidenceMessage:
    "There are no button presses in this recording, so we can't say anything about your tapping.",

  // --- Speed readiness ---
  speedReadinessTitle: 'Are you fast enough',
  readiness19Intro: (multiGame: boolean) =>
    multiGame ? 'At 19 speed, going by these games:' : 'At 19 speed, going by this game:',
  readiness19NoTaps:
    "No taps at 19 yet. Slower levels don't tell us much, since you have more time.",
  readiness19Taps: (medianHz: string, count: number, sharePct: number) => {
    const share = sharePct >= 100 ? 'All' : `${sharePct}%`;
    return `At 19 you tap at about ${medianHz}hz. ${share} of your ${plural(count, 'burst')} ${count === 1 ? 'was' : 'were'} fast enough for a five tap.`;
  },
  readinessNoLateStretch: (yardstickLines: number) =>
    `You didn't play past ${yardstickLines} lines, so there's no late game to look at yet.`,
  readinessQuality: (lateMean: string, earlyMean: string, held: boolean) =>
    `Late in the game you lost ${lateMean} points a piece, compared to ${earlyMean} early on. ${held ? "That's holding up well." : "That's a big drop."}`,
  readinessTimeAt19: (count: number, enough: boolean) =>
    enough
      ? `You placed ${plural(count, 'piece')} at 19 or higher, which is plenty to go on.`
      : count === 0
        ? "You haven't placed a piece at 19 yet."
        : `Only ${plural(count, 'piece')} at 19 so far, so this could change.`,
  readiness29Intro: 'At 29 speed:',
  readiness29Held: (hz: string, overBar: boolean, barHz: number) =>
    `Your fastest run of 5 or more taps was ${hz}hz. You need about ${barHz}hz to play 29, so ${overBar ? 'your hands are fast enough' : "you're not there yet"}.`,
  readiness29NoHeld:
    "You didn't tap 5 or more times in a row, so we can't tell if you're fast enough for 29.",
  readinessTimeAt29: (count: number, multiGame: boolean) =>
    count === 0
      ? multiGame
        ? "You didn't reach 29 in these games."
        : "You didn't reach 29 this game."
      : `You placed ${plural(count, 'piece')} at 29.`,
  readinessGapNo19Play:
    "You haven't gotten to 19 here, so there's nothing to say about your 19 play yet.",
  readinessGapWeakTaps: (barHz: number) =>
    `Your taps at 19 need work. Too few of them reach the ${barHz}hz you need for a five tap.`,
  readinessGapQualityDrift: (speedWord: string) =>
    `Your ${speedWord} is fast enough for this level. What's costing you is your stacking late in the game.`,
  readinessNoEvidence:
    "There are no button presses in this recording, so we can't check your taps. The points lost above are still right.",

  // --- Judgment or fingers ---
  judgmentTitle: 'Decisions or misdrops',
  judgmentLine: (
    total: number,
    choice: number,
    fingers: number,
    unattributed: number,
    missNoun: string,
  ) => {
    const bad = `${choice} ${choice === 1 ? 'was a bad decision' : 'were bad decisions'}`;
    const missed = `${fingers} ${fingers === 1 ? 'was a missed' : 'were missed'} ${missNoun}`;
    const mistakes = plural(total, 'mistake');
    const s = fingers === 1 ? '' : 's';
    return `Of your ${mistakes}, ${bad} and ${missed}${s}. We couldn't tell on ${unattributed}.`;
  },
  judgmentNoEvidence:
    "There are no button presses in this recording, so we can't tell a bad decision from a missed tap. Turn on Gym's displays when you record, or play here.",

  // --- Move list ---
  moveListTitle: 'Your mistakes',
  moveHeading: (pieceIndex: number, piece: string, level: number, tier: string) =>
    `Piece ${pieceIndex}: ${piece} at level ${level}, ${tier}`,
  moveHeadlineLine: (
    headline: string,
    others: string[],
    lossText: string,
    wellNote: string | null,
    gradeNote: string | null,
  ) => {
    const head = cap(headline);
    const othersText = others.length ? ` (also: ${others.join(', ')})` : '';
    const wellText = wellNote ? ` ${wellNote}` : '';
    const gradeText = gradeNote ? ` Note: ${gradeNote}.` : '';
    return `${head}${othersText}. ${lossText}${wellText}${gradeText}`;
  },
  lossPositionText: 'The game is lost after this move.',
  lossPointsText: (loss: number) => `${loss.toFixed(1)} points lost.`,
  wellRoofedNote: 'You put a roof over the well.',
  wellFilledNote: 'You filled in the well.',
  attributionLine: (attribution: 'fingers' | 'choice' | 'unattributed', why: string) => {
    const lead =
      attribution === 'choice' ? 'Bad decision' : attribution === 'fingers' ? 'Misdrop' : 'Unclear';
    return `${lead}: ${why}.`;
  },
  attributionShort: {
    choice: 'Decision',
    fingers: 'Misdrop',
    unattributed: 'Unclear',
  } as Record<'fingers' | 'choice' | 'unattributed', string>,
  youBoardLabel: 'You',
  engineBestBoardLabel: 'Engine best',
  bumpinessHolesLine: (yourBump: number, bestBump: number, yourHoles: number, bestHoles: number) =>
    `Bumpiness ${yourBump} vs ${bestBump}, holes ${yourHoles} vs ${bestHoles}.`,

  // --- Slight misses / scramble tables ---
  slightMissesTitle: (count: number) => `Small misses (${count})`,
  slightMissesIntro: "They count toward your trends, but don't worry about them one by one.",
  scrambleTitle: (count: number) => `After the game was already lost (${count})`,
  scrambleIntro:
    "The engine tops out from here too with your pieces, so these don't count against you.",
  columnPiece: 'Piece',
  columnLevel: 'Level',
  columnHeadline: 'Mistake',
  columnLoss: 'Points lost',
  columnAttribution: 'Why',
  lossPositionShort: 'Game lost',

  // --- Digging back out ---
  diggingOutTitle: 'Digging back out',
  diggingOutIntro:
    'How many pieces it took you to get tetris ready again after a burn or a hole, next to how many the engine needed with the same pieces.',
  columnFromPiece: 'From piece',
  columnWhatHappened: 'What happened',
  columnYouTook: 'You took',
  columnEngineNeeded: 'Engine needed',
  neverRecoveredValue: 'The game ended first',
  engineToppedOutValue: 'It topped out too',
  /** The engine was still alive but hadn't gotten tetris ready yet. */
  engineStillDiggingValue: 'Still digging',

  // --- How it ended ---
  howItEndedTitle: 'How it ended',
  howItEndedCaption: (level: number, lines: number, holeCount: number) =>
    `You topped out on level ${level} with ${plural(lines, 'line')} and ${plural(holeCount, 'hole')} on the board.`,

  loadingEngineLabel: LOADING_ENGINE_LABEL,

  // --- Trends report: the multi-game report over a picked set ---
  trendsKicker: 'Trends report',
  trendsTitle: (n: number) => `${n} games`,
  trendsLensPickerIntro:
    "Pick the speed to grade these games at. Games you've already graded keep the speed they were graded at.",
  trendsGradingProgress: (gameIndex: number, gameTotal: number, pct: number) =>
    `Game ${gameIndex} of ${gameTotal}: ${pct}%`,
  trendsGameListItem: (number: number, label: string, lensLabel: string) =>
    `Game ${number}: ${label} (${lensLabel})`,
  trendsLensSingleLine: (label: string) => `Every game was graded for: ${label}.`,
  trendsLensMixedLine: "These games weren't all graded at the same speed.",
  trendsEvidenceSummary: (parts: string[]) => `Button presses: ${parts.join(', ')}.`,
  trendsEvidenceNativePart: (count: number) => `${plural(count, 'game')} recorded exactly`,
  trendsEvidenceDisplayPart: (count: number, avgReadPct: number) =>
    `${plural(count, 'game')} read from Gym's displays on ${avgReadPct}% of frames`,
  trendsEvidenceNonePart: (count: number) => `${plural(count, 'game')} without any`,

  trendsNoClaims: "There's no clear pattern yet. More games will help.",
  trendsHabitLine: (
    category: Category,
    instances: number,
    gamesWith: number,
    n: number,
    trend: string | null,
    isFirst: boolean,
  ) => {
    const lead = isFirst ? 'Work on this first' : 'Also';
    const spread =
      n === 1
        ? 'in this game'
        : gamesWith === n
          ? `across all ${n} games`
          : `across ${gamesWith} of your ${n} games`;
    const clause =
      trend === 'worse'
        ? ', and getting worse'
        : trend === 'improving'
          ? ', and improving'
          : trend === 'steady'
            ? ', holding steady'
            : '';
    return `${lead}: ${habitClaim(category, instances)} ${spread}${clause}.`;
  },
  trendsBelowBarLine: (list: string) =>
    `These came up too, but not enough to call a habit: ${list}.`,
  trendsBelowBarItem: (category: Category, instances: number) => `${category} (${instances})`,

  trendsNumbersTitle: 'The numbers',
  trendsRowGames: 'Games',
  trendsRowBestScore: 'Best score',
  trendsWholeTetrisRateLabel: 'Tetris rate (TRT)',
  trendsRowMeanLoss: 'Average points lost per piece',
  trendsRowRecovery: 'Pieces to dig back out (average)',
  trendsNoRecovery: 'Never dug back out',
  trendsRowFiveTaps: 'Five-tap success (share of tries)',
  trendsNoFiveTaps: 'None tried',

  trendsAcrossTimeTitle: 'Across time',
  trendsTimeViewOff: (minBody: number, n: number) =>
    `Pick ${minBody} games or more to see this. You picked ${n}.`,
  trendsTimeViewIntro: (half: number, marginPct: number) =>
    `Your first ${half} games next to your last ${half}. We only call it a change when it's more than ${marginPct}%.`,
  trendsMixedLensCaveat:
    "These games weren't all graded at the same speed, so don't compare the points lost. The habit counts are fine.",
  trendsColEarlier: 'Earlier',
  trendsColLater: 'Later',
  trendsColRead: 'Change',
  trendsHalvesTetrisRateLabel: 'Tetris rate',
  trendsHalvesBurnedLabel: 'Burned lines per 10 cleared',
  trendsHalvesMeanLossLabel: 'Average points lost per piece',
  trendsHalvesRecoveryLabel: 'Pieces to dig back out',
  trendsHalvesBurstLabel: 'Usual tap speed',
  trendsHalvesFiveTapLabel: 'Five-tap success',
  trendsHabitWeightedLabel: (category: Category) => `${cap(category)} (per game)`,

  trendsColGame: 'Game',
  trendsColScore: 'Score',
  trendsColLines: 'Lines',
  trendsColTetrisRate: 'Tetris rate',
  trendsColJudgedMisses: 'Mistakes',
  trendsColTopHabit: 'Biggest habit',

  trendsPraisePhrase: {
    'tetris-rate': 'your tetris rate',
    'placement-quality': 'where you put your pieces',
    'recovery-speed': 'how fast you dig back out',
  } as Record<ImprovingMetric, string>,
  trendsPraiseLine: (parts: string) => `Getting better over these games: ${parts}.`,
} as const;

export function topRecommendationLine(rec: Recommendation): string {
  switch (rec.kind) {
    case 'clean':
      return coachingCopy.cleanGameMessage;
    case 'all-scramble':
      return coachingCopy.allScrambleMessage;
    case 'habit':
      return habitClaimLine(rec.category, rec.count);
    case 'biggest-miss':
      return `Your biggest mistake was piece ${rec.pieceIndex}: ${CATEGORY_PHRASE[rec.category]}.`;
  }
}
