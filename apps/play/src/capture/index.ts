// This has to be last, or the files import each other in a circle.
export { digitizeFrame, flattenReading } from './read-frame.js';
export type { FrameReading, DigitizeOptions } from './read-frame.js';
export { readBoardCells, classifyNextPieceAt, frameQuality, DEFAULT_THRESHOLD } from './ocr.js';
export { createAlignmentGuard, type AlignmentGuard } from './alignment.js';
export { autoCalibrate } from './autocal.js';
export type { AutoCalibrateFailure, AutoCalibrateOutcome } from './autocal.js';
export type { FrameLike, Region, CaptureCalibration, FrameQuality } from './ocr.js';
export { createSequenceTracker, STABLE_FRAMES, VERIFY_PIECES } from './sequence.js';
export type { SequenceStatus, SequenceTracker } from './sequence.js';
export { loadCalibration, saveCalibration } from './calibration.js';
export type { FullCalibration } from './calibration.js';
export { readDigits, readGameDigits, MIN_AGREEMENT } from './digits.js';
export type { DigitCalibration, DigitReading } from './digits.js';
export { REPLAY_VERSION, decodeReplayStream, encodeReplayStream } from './replay-stream.js';
export type { ReplayFrame, ReplayStream } from './replay-stream.js';
export { packBoard, unpackBoard } from './board-codec.js';
export { createReplayRecorder } from './replay-recorder.js';
export type { ReplayReading, ReplayRecorder } from './replay-recorder.js';
export { deriveTrueCounters, LEVEL_STRIP_GLITCH, STOCK_PIN } from './true-counters.js';
export type { CounterFrame, TrueCounters } from './true-counters.js';
export { useConsoleDefault } from './useConsoleDefault.js';
export type { ConsoleDefault } from './useConsoleDefault.js';
export { useVideoSource } from './useVideoSource.js';
export type { VideoSource } from './useVideoSource.js';
export {
  appendExecSample,
  attachExecTrack,
  createGymDisplayReader,
  gymRegionsFor,
} from './gym-display.js';
export type { ExecSample, GymDisplayReader, GymRegions } from './gym-display.js';
export type {
  DecodedGame,
  VideoDecodeDone,
  VideoDecodeError,
  VideoDecodeProgress,
  VideoDecodeRequest,
  VideoDecodeResponse,
} from './video-decode-worker.js';
export { extractPlacementsOffline } from './offline-extract.js';
export { detectDoubledGravity, SUPER_KILLSCREEN_LEVEL } from './killscreen-check.js';
export type { GravityVerdict } from './killscreen-check.js';
export { decodeCapturePlacements } from './placement-extract.js';
// CaptureView isn't here on purpose. It's loaded only when it's needed, and listing it would put it
// on every page.
