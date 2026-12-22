/** Text for uploading gameplay. */

import type { VideoDecodeError } from '../capture/index.js';
import { plural } from './shared.js';

export const videoAnalyzeCopy = {
  openButton: 'Upload gameplay',
  title: 'Upload gameplay',
  closeButton: 'Close',
  intro:
    'Upload an MP4 of a game, from a capture card or a screen recording. 60fps works best. Anything slower still works, but it might miss some pieces.',
  fileFieldLabel: 'Video file',

  error: {
    'not-mp4': "That's not an MP4. Upload an MP4 recording.",
    'mkv-needs-remux':
      'That looks like an MKV from OBS. OBS can turn it into an MP4: open File, then Remux Recordings, and upload the MP4 it makes.',
    'no-video-track': "There's no video in that file.",
    'codec-unsupported':
      "Your browser can't play this recording. If you record in H.264, it works in every browser.",
    'decode-failed': "Couldn't read this recording.",
    'never-calibrated': "Couldn't find the game screen in this video.",
  } satisfies Record<VideoDecodeError['reason'], string>,

  errorHevc:
    "This recording is HEVC, and your browser can't play that. Chrome and Edge usually can. You can also set OBS to record in H.264, which works in every browser.",

  decodeErrorLine: (error: VideoDecodeError): string => {
    const hevc = error.codec?.startsWith('hvc1') || error.codec?.startsWith('hev1');
    if (error.reason === 'codec-unsupported' && hevc) return videoAnalyzeCopy.errorHevc;
    return videoAnalyzeCopy.error[error.reason];
  },

  // --- Decode progress ---
  progressPct: (pct: number) => `Reading the video: ${pct}%`,
  calibrating: 'Finding the game screen',
  calibrated: 'Game screen found',
  gamesFoundSoFar: (n: number) => `${plural(n, 'game')} found so far`,
  fpsCaveat: (fps: number) =>
    `This recording is ${fps}fps. 60fps works best, so this might miss some pieces.`,

  // --- Row table ---
  colStart: 'Level',
  colScore: 'Score',
  colPieces: 'Pieces',
  colDuration: 'Duration',
  colVideoTime: 'Video time',
  colActions: 'Actions',
  execTag: 'Inputs read',
  gapsNote: 'Some pieces are missing',
  skipped: 'Skipped',
  skippedReason: 'Too short to analyze.',

  // --- Row actions ---
  analyze: 'Analyze',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved',
  saveFailed: "Couldn't save this game.",
} as const;
