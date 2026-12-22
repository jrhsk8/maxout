/** Text for the Console page. */

import type { AutoCalibrateFailure } from '../capture/index.js';
import { DEFAULT_CAPTURE_DEVICE, START_GAME_ON_CONSOLE_PROMPT } from './shared.js';

type CalibrationTarget = 'board' | 'next' | 'score' | 'lines';

export const captureCopy = {
  title: 'Console connection',

  // --- Connect panel ---
  connectIntro:
    'Connect a capture card, which shows up as a camera, or share your emulator window. Your video stays on your computer and never gets uploaded.',
  videoDeviceLabel: 'Video device',
  defaultDevice: DEFAULT_CAPTURE_DEVICE,
  deviceFallback: (id: string) => `Device ${id}`,
  connectCamera: 'Connect camera / capture card',
  shareEmulator: 'Share emulator window',
  couldNotStartVideo: (detail: string) => `Couldn't start the video: ${detail}`,

  // --- Auto-calibration ---
  calibrateHint: 'Start a new game, then click an empty part of the board.',
  calibrationFailure: {
    'click-not-dark': "That's not an empty spot. Click a dark, empty part of the board.",
    'no-board-found':
      "Couldn't find the board there. Make sure you can see the whole game screen, then click an empty part of the board.",
    'not-a-fresh-game':
      'This game already has pieces down. Start a new game, then click an empty part of the board.',
    'next-unreadable':
      'Found the board, but not the next box. Make sure you can see the whole game screen, then click again.',
  } satisfies Record<AutoCalibrateFailure, string>,

  // --- Mini solo preview ---
  idleWaiting: START_GAME_ON_CONSOLE_PROMPT,

  // --- Connection controls ---
  recalibrate: 'Recalibrate',
  disconnect: 'Disconnect',

  // --- Debug recording ---
  stopRecording: (frames: number) => `● Stop recording (${frames} frames)`,
  startRecording: 'Record a debug session',
  downloadRecording: (frames: number) => `Download recording (${frames} frames)`,
  recordingNote: 'Play until the thing that goes wrong happens again, then stop.',

  // --- Advanced: manual regions ---
  advancedSummary: 'Advanced: set regions by hand',
  dragOver: {
    board: 'Drag over the board…',
    next: 'Drag over the next box…',
    score: 'Drag over the score digits…',
    lines: 'Drag over the lines digits…',
  } satisfies Record<CalibrationTarget, string>,
  setRegion: {
    board: 'Set board region',
    next: 'Set next-box region',
    score: 'Set score digits',
    lines: 'Set lines digits',
  } satisfies Record<CalibrationTarget, string>,
  regionLegend:
    'Green is the board, blue is the next box, amber is the score and purple is the lines. This is saved on your device.',

  // --- Brightness fine-tune ---
  boardReadingLabel: 'Board reading',
  missingBlocks: 'Missing blocks',
  phantomBlocks: 'Extra blocks',
  brightnessHelp:
    "If blocks on your screen don't show up here, press Missing blocks. If you see blocks here that aren't on your screen, press Extra blocks.",

  // --- Setup checklist ---
  checklistTitle: 'Setup checklist',
  checklistVideo: 'Video signal',
  checklistCalibration: 'Calibration',
  checklistDigits: 'Score & lines digits',
  checklistLineProof: 'Clear one line',

  // --- Ready banner ---
  readyBadge: '✓ Console ready',
  readyDetail: '. Everything reads right, so you can go play.',
  soloPlay: 'Solo play',

  // --- Live readout ---
  liveReadoutTitle: 'Live readout',
  signalLabel: 'Signal:',
  signalWaiting: 'Waiting for frames…',
  signalOk: 'Ok',
  signalNoVideo: '⚠ No video signal',
  signalNoContrast: "⚠ Can't make out the board. Try recalibrating.",
  digitsWarning:
    "Couldn't read the score or lines. The board and next piece still work, but your score won't be tracked.",
  levelDetected: (level: number) =>
    `✓ You're on level ${level}. The site read it from your console.`,
  gymSeedLabel: 'Gym seed',
  seedFieldLabel: 'Expected seed',
  seedPlaceholder: 'CAFE01',
  verifySequence: 'Check the pieces',
  sequenceMismatch:
    "⚠ These pieces don't match this seed. It's the wrong seed, or an old version of Gym.",
  sequenceVerified: (matched: number) => `✓ On seed (${matched} pieces matched)`,
  sequenceVerifying: (matched: number, observed: number) =>
    `Checking… ${matched}/${observed} matched`,

  // --- Readiness checklist hints (readiness.ts) ---
  hintConnectSource: 'Connect a capture card or share your emulator window.',
  hintNoSignal: 'No video. Check your capture card and that the console is on.',
  hintNoContrast: "Can't make out the board. Recalibrate, or check that the console is on.",
  hintWaitingFrames: 'Waiting for video.',
  hintCalibrate: 'Start a new game, then click an empty part of the board to calibrate.',
  hintDigitsMissing:
    'Recalibrate, and make sure you can see the whole game screen with the score and lines.',
  hintDigitsWaiting: "Waiting to read your score and lines. Start a game if you aren't in one.",
  hintLineProof: 'Start a game on the console and clear one line.',
} as const;
