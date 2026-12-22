/** Text for Analysis. */

import { cap, LOADING_ENGINE_LABEL } from './shared.js';

export const analysisCopy = {
  kicker: 'Analysis',
  backButton: '← Back',
  backPlainButton: 'Back',
  noPlacementsMessage: "There aren't any pieces in this recording to analyze.",

  // --- Seed / practice ---
  seedChipPrefix: 'Seed ',
  practiceSeedButton: 'Practice this seed',

  // --- Transport ---
  firstPieceAria: 'first piece',
  previousPieceAria: 'previous piece',
  nextPieceAria: 'next piece',
  lastPieceAria: 'last piece',
  playAria: 'play',
  pauseAria: 'pause',
  lossByPieceAria: 'loss by piece',

  pieceLabel: 'piece ',
  slashSep: ' / ',
  dotSep: ' · ',
  nextLabel: ' next',
  levelSep: ' · level ',
  dotSepNoTrail: ' ·',

  gapBeforePrefix: 'Missing pieces before this one: ',
  pieceRailLabel: 'Piece',

  // Why some pieces are missing.
  gapMidGameResume: 'the capture started in the middle of the game',
  gapDesyncBetweenPlacements: 'the capture lost track of the board for a bit',
  gapDesyncDuringClear: 'the capture lost track during a line clear',
  gapDesyncPlacement: 'the capture missed one',

  engineErrorPrefix: "The engine didn't load: ",
  loadingEngineLabel: LOADING_ENGINE_LABEL,
  /** The engine only knows NTSC. */
  palNoReportNote: 'The engine only knows NTSC, so this PAL game can be replayed but not graded.',
  palVerdictNote: 'PAL games are not graded.',
  unratedLabel: "The game ends here, so there's nothing to rate.",
  /** The engine can't find some tucks and spins. */
  unreachableMoveLabel: "The engine can't find a way to make this placement, so it isn't rated.",
  rateFailedLabel: "Couldn't rate this placement.",
  ratingLabel: 'Rating…',
  engineApprovedLabel: 'Engine-approved',
  lossPts: (n: number) => `−${n} pts`,
  yourValuePrefix: 'Your ',
  bestValueSep: ' · best ',
  /** They top out whatever comes next. Never show the engine's huge number for it. */
  doomedLabel: 'Game-ending',
  doomedNote: 'Wherever the next piece goes, you top out.',
  /** We compared the boards because the engine couldn't rate the move itself. */
  maneuverValuedNote: 'Engine has issues with tucks; evaluation is based off your resulting board.',
  stateAfterLabel: 'Your move',
  stateBestLabel: 'Engine best',
  rawCaptureButton: 'Raw capture',
  rawCaptureNoFrameTitle: 'There is no raw capture for this piece.',
  rawCaptureNote:
    'This is exactly what was read from your console for this piece. Check it if a grade looks wrong.',
  gradeAtLabel: 'Grade at',

  // --- Top-5 placement list ---
  /** Always five spaces, even when there are fewer moves. */
  topMovesLabel: (n: number) => `Top ${n} placements`,
  rowLossPts: (n: number) => `−${n.toFixed(1)} pts`,
  /** Columns count from 1. */
  rowWhere: (upright: boolean | null, colStart: number, colEnd: number) => {
    const cols = colStart === colEnd ? `col ${colStart}` : `cols ${colStart}-${colEnd}`;
    if (upright === null) return cap(cols);
    return upright ? `Upright, ${cols}` : `Flat, ${cols}`;
  },
  /** The engine couldn't rate this one directly. */
  rowUnrankedPts: '? pts',
  rowDoomedPts: 'Tops out',

  // --- Severity tiers (severity.ts) ---
  severityCleanLabel: 'CLEAN',
  severityMinorLabel: 'MINOR',
  severityMistakeLabel: 'MISTAKE',
  severityBlunderLabel: 'BLUNDER',

  // --- Grading lenses and playstyles (engine.ts) ---
  lensDasLabel: 'DAS (10Hz)',
  lens12HzLabel: '12Hz tap',
  lens15HzLabel: '15Hz tap',
  lens20HzLabel: '20Hz tap',
  lens30HzLabel: '30Hz roll',
  playstyleDasLabel: 'DAS',
  playstyleTapLabel: 'Tap',
  playstyleRollLabel: 'Roll',

  /** Split up so the changing number can have its own box. */
  frameLabel: 'frame ',
  frameTotal: (total: number) => ` / ${total}`,

  // --- Stored-game Analysis labels and notes (history/analysis-target.ts) ---
  soloGameLabel: (startLevel: number, score: number) =>
    `Solo · L${startLevel} · ${score.toLocaleString()}`,
  noRecordingNote: 'There is no recording of this game. It was played before Analysis existed.',
  noPlacementRecordNote: "This console game's recording can't be read.",

  lossReasonsAria: 'Where the points went',
  /** One line's points, signed and whole, e.g. "−50" or "+6". */
  signedPts: (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`,
  lossReasonRest: (gained: boolean) => (gained ? 'Won back elsewhere' : 'Everything else'),
  /** The names on the left are the engine's. */
  lossReason: {
    surface: 'Surface shape',
    surfaceLeft: 'Left side shape',
    avgHeight: 'Stack height',
    lineClear: 'Lines cleared',
    hole: 'Holes',
    holeWeight: 'Blocks over holes',
    guaranteedBurns: "Burns you can't avoid",
    likelyBurns: 'Likely burns',
    inaccessibleLeft: 'Left side out of reach',
    inaccessibleRight: 'Right side out of reach',
    coveredWell: 'Covered well',
    highCol9: 'Column 9 too high',
    tetrisReady: 'Tetris ready',
    builtOutLeft: 'Built-out left',
    unableToBurn: 'Hard to burn',
    lookahead: 'Next few pieces',
  } as Record<string, string>,

  // --- A shared game link: /game/ID opens someone's replay ---
  loadingSharedGame: 'Loading the game…',
  sharedGameLabel: (username: string | null, base: string) =>
    username ? `${username} · ${base}` : base,
} as const;
