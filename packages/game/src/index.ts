// --- The game ---
export {
  parseGymSeed,
  createGymPieceRng,
  gymPieceSequence,
  isV4SafeSeed,
  randomV4SafeSeed,
  toV4SafeSeed,
} from './gym-rng.js';
export type { GymPieceRng, GymSeedBytes } from './gym-rng.js';
export { createNesGame, replayNesGame } from './frame-engine.js';
export type { NesGame, NesGameOptions, NesGameSnapshot, ActivePiece } from './frame-engine.js';
export { boardOnlySnapshot } from './board-only-snapshot.js';
export type { BoardOnlySnapshotFields } from './board-only-snapshot.js';
export { encodeInputs, decodeInputs, gzipInputs, gunzipInputs } from './input-log.js';
export { recoverGymSeeds, recoverGymSeed } from './seed-infer.js';
export { encodeGameType, decodeGameType } from './gym-game-type.js';
export type { GymGameType, GymSetupsPreset } from './gym-game-type.js';
export { pacePosition, paceTargetHeadline } from './gym-pace.js';

// --- Planning primitives ---
export {
  BUTTON,
  SPAWN_ORIENTATION,
  ORIENTATION_CELLS,
  ORIENTATION_PIECE,
  ROTATION_TABLE,
  POINTS_TABLE,
  framesPerDrop,
  FRAMES_PER_DROP_NTSC,
  FRAMES_PER_DROP_PAL,
  REGION_TIMING,
  nesLevelForLines,
  cappedLevel,
  regionOption,
  palFlag,
} from './nes-tables.js';
export type { NesRegion } from './nes-tables.js';

export {
  orientationIdFor,
  rotationIndexOf,
  toCorePlacement,
  SPAWN_ROTATION,
} from './orientation-map.js';

export { FRAME_MS, frameMsForRegion, GYM_HZ, GYM_PAL_HZ, PAL_FRAME_MS } from './frame-rate.js';
