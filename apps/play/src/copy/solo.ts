/** Text for Solo and the practice modes. */

import { abbreviateScore, BINDABLE_CONTROLS_HINT, START_GAME_ON_CONSOLE_PROMPT } from './shared.js';

function crunchWall(columns: number, wall: 'left' | 'right'): string {
  if (columns === 0) return `the ${wall} wall stays where it is`;
  return `the ${wall} wall comes in ${columns} column${columns === 1 ? '' : 's'}`;
}

export const soloCopy = {
  soloKicker: 'Solo',
  freePlayTitle: 'Free play',
  playOnLabel: 'Play on',
  inBrowserTitle: 'In browser',
  inBrowserHint: 'Keyboard / controller',
  fromConsoleTitle: 'From console',
  fromConsoleHint: 'Set it up on the Console page first, then come back',
  fromConsoleReadyHint: 'Your console is connected and ready',
  startLevelLabel: 'Start level',
  otherLevelButton: 'Other',
  levelFromConsoleHint: 'The start level is read from your console.',
  // --- The console-game pick: what the cart is running ---
  consoleGameLabel: 'Console game',
  consoleNtscTitle: 'Standard',
  consoleNtscHint: 'The regular NTSC game',
  // This is what Gym calls it.
  consolePalTitle: 'PAL Mode',
  consolePalHint: 'Your TetrisGym cart has PAL Mode turned on',
  consolePalNote: 'This saves as a PAL game. PAL has its own personal bests.',
  consoleFeedNotReadyHint:
    "The site can't read your console right now. Go back to the Console page to reconnect.",
  playButton: 'Play',
  statPersonalBest: 'Personal best',
  statLevelBest: (level: number) => `Level ${level} best`,
  statLevelBestLines: 'Lines',

  // --- Game type picker ---
  gameTypeLabel: 'Game type',
  gameTypeStandardTitle: 'Standard',
  gameTypeStandardHint: 'A normal full game.',
  gameTypePalTitle: 'PAL',
  gameTypePalHint:
    'NES Tetris as released in PAL regions: different gravity, different DAS, 50 frames a second.',
  // The small board-side tag during PAL play.
  palAsideTag: 'PAL',
  gameTypeFloorTitle: 'Floor',
  gameTypeFloorHint: 'The bottom of the board starts filled in, so you have less room.',
  gameTypeDroughtTitle: 'Drought',
  gameTypeDroughtHint: 'You get fewer longbars. The higher you set it, the fewer you get.',
  gameTypeTspinsTitle: 'T-Spins',
  gameTypeTspinsHint:
    'Every piece is a T. Spin it into the gap to score, and then you get a new gap.',
  gameTypeGarbageTitle: 'Garbage',
  gameTypeGarbageHint: 'Garbage rows keep coming up from the bottom, and you dig through them.',
  gameTypeTransitionTitle: 'Transition',
  gameTypeTransitionHint:
    'You start ten lines before the level speeds up, so you can practice the transition over and over.',
  gameTypeLowStackTitle: 'Low Stack',
  gameTypeLowStackHint:
    'The game ends if your stack goes over the dashed line, so stay low and burn when you need to.',
  gameTypeCrunchTitle: 'Crunch',
  gameTypeCrunchHint: 'The walls close in, so you have fewer columns to stack in.',
  gameTypeBTypeTitle: 'B-Type',
  gameTypeBTypeHint: 'You start on top of garbage and clear 25 lines to win.',
  gameTypeTapsTitle: 'Taps',
  gameTypeTapsHint: "There's a tower against one wall. Tap the longbar across the gap next to it.",
  gameTypeTapQtyTitle: 'Tap Quantity',
  gameTypeTapQtyHint:
    'Stand the longbar up and tap it over to the well. The next well is marked too.',
  gameTypeSetupsTitle: 'Setups',
  gameTypeSetupsHint:
    'Practice one tuck or spin over and over. The board resets after every piece.',
  gameTypePaceTitle: 'Pace',
  gameTypePaceHint:
    'A normal game, with a number next to the board that shows if your score is ahead of or behind a target.',

  floorHeightLabel: 'Floor height',
  floorHeightOption: (height: number) => (height === 0 ? '0 (no burns)' : String(height)),
  floorHeightExplainer: (height: number) =>
    height === 0
      ? 'There is no floor, but burns are off. Only a tetris clears lines.'
      : `The bottom ${height} rows start filled in.`,
  droughtLevelLabel: 'Drought level',
  droughtExplainer: (modifier: number) =>
    modifier === 0
      ? 'You get as many longbars as normal.'
      : `At ${modifier} out of 18, ${modifier < 13 ? 'you get fewer longbars' : 'you hardly get any longbars'}.`,
  garbageStyleLabel: 'Garbage style',
  garbageStyleOption: (style: 0 | 1 | 2 | 3) =>
    (['Always Tetris ready', 'Normal', 'Smart', 'Hard'] as const)[style],
  garbageStyleExplainer: (style: 0 | 1 | 2 | 3) =>
    [
      'The garbage always leaves you tetris ready on the right.',
      'Garbage comes up at random, with the hole in a random spot.',
      'Garbage comes up with the hole under your tallest column.',
      'Garbage comes up fast once your stack gets high.',
    ][style],

  transitionModifierLabel: 'Score head start',
  transitionModifierOption: (modifier: number) =>
    modifier === 16 ? 'No head start' : abbreviateScore(modifier * 100000),
  transitionExplainer: (modifier: number) =>
    modifier === 16
      ? 'You start at zero, and the level goes up every ten lines right away.'
      : `You start at ${abbreviateScore(modifier * 100000)}, ten lines before the transition.`,
  lowStackHeightLabel: 'Stack limit',
  lowStackExplainer: (modifier: number) =>
    `The game ends when your stack reaches ${modifier + 1} rows.`,
  crunchLeftLabel: 'Columns off the left wall',
  crunchRightLabel: 'Columns off the right wall',
  crunchExplainer: (left: number, right: number) => {
    const first = crunchWall(left, 'left');
    return `${first[0].toUpperCase()}${first.slice(1)} and ${crunchWall(right, 'right')}, so you have ${10 - left - right} columns to stack in.`;
  },
  btypeHeightLabel: 'Garbage height',
  btypeExplainer: (height: number) =>
    `${[0, 3, 5, 8, 10, 12, 14, 16, 18][height]} garbage rows to start. Clear 25 lines to win.`,

  // Gym puts the side and height in one number.
  tapsSideLabel: 'Tower side',
  tapsSideOption: (side: 'none' | 'left' | 'right') =>
    ({ none: 'No tower', left: 'Left wall', right: 'Right wall' })[side],
  tapsHeightLabel: 'Tower height',
  tapsExplainer: (side: 'none' | 'left' | 'right', height: number) =>
    side === 'none'
      ? 'The board is empty. Just tap the longbar across it.'
      : `There's a ${height} row tower on the ${side} wall. Tap the longbar across the gap next to it.`,

  tapQtyDepthLabel: 'Well depth',
  tapQtyBurnsLabel: 'When the well fills',
  tapQtyBurnsOption: (burns: boolean) => (burns ? 'Lines clear' : 'Piece just locks'),
  tapQtyExplainer: (depth: number, burns: boolean) =>
    burns
      ? `The well is ${depth} rows deep. When you fill it, the lines clear.`
      : `The well is ${depth} rows deep. When you fill it, the piece locks and nothing clears.`,

  // Uses Gym's names for the boards.
  setupsPresetLabel: 'Drill board',
  setupsPresetOption: (preset: number) =>
    ['Z', 'T / S', 'T', 'I', 'Buco', 'Various', 'L / J Spintuck', 'L / J Doubletuck'][preset],
  setupsExplainer: (preset: number) =>
    [
      'Tuck the Z under a ledge to fill the gap.',
      'Tuck a T or an S into the gap under the ledge in the corner.',
      'Spin the T into the gap in the middle.',
      'Tuck the longbar flat under the ledges on the right side.',
      'The Buco setup, for the J and the L. Tuck each piece into the slots.',
      'You only get the I, L, J and T, and each one has a different tuck to find.',
      'Spintuck the L or the J under the ledge in the corner.',
      'Doubletuck the L or the J. It goes under the ledge, then over again to get all the way in.',
    ][preset],

  paceTargetLabel: 'Target score',
  paceTargetOption: (target: number) => abbreviateScore(target),
  paceExplainer: (target: number) =>
    target === 0
      ? 'There is no target. The number next to the board only shows your score against an even pace.'
      : `Try to get ${abbreviateScore(target)} by 230 lines. The number next to the board shows how far ahead or behind you are.`,
  paceReadoutTarget: (target: number) => `Target ${abbreviateScore(target)}`,
  paceReadoutDelta: (delta: number) => `${delta >= 0 ? '+' : '-'}${Math.abs(delta)}`,
  paceReadoutOverrun: 'Past 230 lines',
  paceValueLabel: 'PACE',
  paceDisplayRegionLabel: 'Pace against target',

  typedGameNote: "Practice games don't count toward your personal best.",
  gameWonLabel: 'YOU WIN',

  gameOverLabel: 'GAME OVER',
  newPersonalBestLabel: 'NEW PERSONAL BEST',
  playAgainButton: 'Play again (Enter)',
  changeLevelButton: 'Change level',
  // For guests, where the coaching would be.
  postGameSignUpNudge:
    'Your game is saved. Sign up to find it in your history and see what to work on.',
  readyButton: 'Ready (Enter)',
  readyHint: 'Get your hands ready',
  goFlash: 'GO!',

  // These never top out, so they need a way back.
  endlessExitNote: "This one doesn't end. Go back to the menu when you're done.",
  endlessExitButton: 'Back to menu',

  // --- The in-game aside notes ---
  asidePbPrefix: 'Level ',
  asidePbMid: ' best ',
  asideSeedPrefix: 'Seed ',
  asideSeedSuffix: ': enter it in TetrisGym for the same game',
  asideKeysNote: BINDABLE_CONTROLS_HINT,

  // --- Console mirror ---
  mirrorWatchingLabel: 'Watching for a new game on your console…',
  mirrorWaitingFeedTitle: 'Waiting for the capture feed',
  mirrorWaitingFeedBody: "The site isn't getting any video from your console.",
  mirrorStartPrompt: START_GAME_ON_CONSOLE_PROMPT,
  mirrorDescription: "This is your console's board, read live from the capture. It's not rated.",
  mirrorLevelNote: 'The level and colors come from your console.',
  mirrorRealignedNote:
    'The board was being read a little off center, so the site lined it back up.',
  playCloneButton: 'Play on keyboard instead',

  nesScoreLabel: 'SCORE',
  nesLevelLabel: 'LEVEL',
  bcastLevelLabel: 'Level',
  linesPrefix: 'LINES-',
  droughtLabel: 'DRT',
  tetrisRateLabel: 'TRT',
  doneSuffix: ' · DONE',
  /** The unit word in the score-diff-as-tetrises readout ("+1.02 Tetris"). */
  tetrisUnit: 'Tetris',

  // --- Touch controls ---
  touchMoveLeftLabel: 'Move left',
  touchMoveRightLabel: 'Move right',
  touchRotateCcwLabel: 'Rotate counter-clockwise',
  touchRotateCwLabel: 'Rotate clockwise',
  touchControlsGroupLabel: 'on-screen controls',
  hideOnscreenControlsLabel: 'Hide on-screen controls',
  showOnscreenControlsLabel: 'Show on-screen controls',
  onscreenChipLabel: 'On-screen',
  controllerChipLabel: 'Controller',

  // --- Settings-panel game action labels (game-bindings.ts) ---
  actionMoveLeftLabel: 'Move left',
  actionMoveRightLabel: 'Move right',
  actionSoftDropLabel: 'Soft drop',
  actionRotateCwLabel: 'A: rotate clockwise',
  actionRotateCcwLabel: 'B: rotate counter-clockwise',
  /** A captured gamepad button control's label, e.g. "Button 2". */
  padButtonLabel: (n: string) => `Button ${n}`,
  /** A captured gamepad axis control's label, e.g. "Axis 1 +". */
  padAxisLabel: (n: string, direction: string) => `Axis ${n} ${direction}`,
  topScoreLabel: 'Top',

  // --- Tap speed display: HzDisplay's native hz/TAP/DLY/DIR readout ---
  hzValueLabel: 'HZ',
  tapValueLabel: 'TAP',
  dlyValueLabel: 'DLY',
  dirValueLabel: 'DIR',
  hzDisplayRegionLabel: 'Tap speed display',
} as const;
