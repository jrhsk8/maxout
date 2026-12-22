export { VERSION } from './version.js';

export { PIECES, isPiece, ORIENTATIONS, PIECE_GROUP } from './pieces.js';
export type { Piece, Orientation, ColorGroup } from './pieces.js';

export { encodeBase64, decodeBase64, pipeBytes } from './bytes.js';

export {
  ROWS,
  COLS,
  emptyBoard,
  cloneBoard,
  decodeBoard,
  encodeBoard,
  gridFromRows,
  colorGridFromRows,
  applyPlacement,
  restingCells,
  clearFullRows,
  fullRowIndices,
  cellCount,
  fullRowCount,
  sameOccupancy,
  isBuildableStartBoard,
  emptyColorGrid,
  cloneColorGrid,
  encodeColors,
  decodeColors,
  applyPlacementColored,
} from './board.js';
export type { Grid, Placement, ColorGrid, Line } from './board.js';

export {
  pieceCells,
  rotationDelta,
  fitsAt,
  isResting,
  applyRestingPlacement,
  reachableStates,
  enumerateResting,
  inputReachableRestingPlacements,
  isInputReachable,
  moveToColumn,
  lateralMove,
  spin,
  boardKey,
  findRestingLine,
  resolveLineByOutcome,
  buildReachableSet,
  SPAWN_COLUMNS,
  spawnColumn,
} from './placement.js';
export type { RestingPlacement, ReachableSet } from './placement.js';

export { slideReachableAtSpeed, spinReachableAtSpeed } from './nes-reachability.js';

export {
  deterministicAvatar,
  resolveAvatar,
  rotationStates,
  stableStringHash,
  AVATAR_LEVELS,
  AVATAR_SCALES,
  AVATAR_SCALE_DEFAULT,
} from './avatar.js';
export type { AvatarSelection, ResolvedAvatar } from './avatar.js';

export { maneuver, isSpintuck, isODoubletuck } from './maneuver.js';
export type { ManeuverKind } from './maneuver.js';

export { columnHeights, bumpiness, holes, boardMetrics } from './metrics.js';
export type { BoardMetrics } from './metrics.js';

export { floatingCellCount, hasFloatingIsland, isNaturalBoard } from './board-shape.js';

export {
  gradeCombo,
  gradeUserLine,
  comboOutcomeKey,
  matchesLine,
  sameLine,
  entryToLine,
  CORRECT_SCORE_THRESHOLD,
  CORRECT_ROUND_UP_FROM,
  gradedScore,
} from './combo.js';
export type { ComboEntry, ComboTable, ComboResult } from './combo.js';

export {
  restingLineForEntry,
  lockAndClear,
  replayLine,
  lineClearsTetris,
  classifyComboLine,
} from './combo-replay.js';
export type { ManeuverPly } from './combo-replay.js';

export {
  tagPuzzle,
  dominantTag,
  ALL_PUZZLE_TAGS,
  isPuzzleTag,
  DOMINANT_TAG_PRIORITY,
  hasNoAccommodation,
  wellColumns,
  WELL_DEPTH,
  SPIN_TAG,
  singlePieceDependencies,
  tetrisReady,
} from './tags.js';
export type { PuzzleTag, Dependency } from './tags.js';

export { PUZZLE_RATING_MODEL_VERSION } from './puzzle-rating-model.js';
