export {
  TIER_FLOOR,
  TIER_NOTABLE,
  TIER_WAY,
  TRANSITION_WINDOW,
  DANGER_HEIGHT,
  HIGH_STACK,
  WELL_WINDOW,
  WELL_VOTES,
  LATE_DLY,
  TAP_GAP_FRAMES,
  TAP_SEQ_CAP,
  NTSC_HZ,
  ESCAPE_CAP,
  STUDY_MIN_BOARDS,
  READY_19_HZ,
  READY_29_HZ,
  READY_SHARE,
  READY_QUALITY_DRIFT,
  READY_MIN_PLACEMENTS,
  YARDSTICK_LINES,
  LOSS_CAP,
  TREND_GAMES_SHARE,
  TREND_MIN_INSTANCES,
  TREND_MIN_BODY,
  TREND_MARGIN,
  LENSES,
  HEADLINE_ORDER,
} from './model.js';
export type {
  Lens,
  CoachPlacement,
  Category,
  Tier,
  GradedPlacement,
  EscapeIncident,
  Burst,
  PieceExecution,
} from './model.js';
export { pressEdges, pieceExecutions, median } from './execution.js';
export {
  fitLanding,
  tetrisReady,
  inferredWell,
  wellState,
  categorize,
  headline,
  attribute,
  markScramble,
} from './taxonomy.js';
export {
  srLevel,
  NO_LOOKAHEAD_NOTE,
  MANEUVER_VALUED_NOTE,
  gradeGame,
  escapeBenchmark,
} from './grade.js';
export type { CoachQuery, CoachEngineOps } from './grade.js';
export { segmentOf, tierWeight, selectStudyBoards, gameStats } from './stats.js';
export type {
  Segment,
  SegmentedStat,
  BurnStats,
  TransitionWindowStats,
  DeathContext,
  GameStats,
} from './stats.js';
export { fiveTapRead, fiveTapStats } from './five-tap.js';
export type { FiveTapRead, FiveTapStats } from './five-tap.js';
export { speedReadinessData } from './readiness.js';
export type { ReadinessGap, SpeedReadinessData } from './readiness.js';
export { trendWord, sessionTrends } from './trends.js';
export type {
  SessionGame,
  CategoryStat,
  ClaimedCategory,
  PerGameRow,
  HalvesRow,
  ImprovingMetric,
  SessionTrends,
} from './trends.js';
export { buildCoachReport, recommendationExample, topRecommendation } from './build-report.js';
export type {
  CategoryCount,
  CoachGameInput,
  CoachReport,
  EvidenceGrade,
  Recommendation,
} from './build-report.js';
export { CoachingPanel } from './CoachingPanel.js';
export type { CoachingPanelProps } from './CoachingPanel.js';
export {
  DiggingOutSection,
  HowItEndedSection,
  JudgmentSection,
  MoveListSection,
  ScoreboardSection,
  ScrambleSection,
  SlightMissesSection,
  StatsSection,
  TapSpeedSection,
  WorkOnThisSection,
} from './CoachReportSections.js';
export type {
  DiggingOutSectionProps,
  HowItEndedSectionProps,
  JudgmentSectionProps,
  MoveListSectionProps,
  MoveTableSectionProps,
  ScoreboardSectionProps,
  StatsSectionProps,
  TapSpeedSectionProps,
  WorkOnThisSectionProps,
} from './CoachReportSections.js';
// TrendsReport isn't here on purpose. It's loaded only when it's needed.
export type { TrendsGameEntry, TrendsReportProps } from './TrendsReport.js';
export { SpeedReadinessSection } from './SpeedReadinessSection.js';
export type { SpeedReadinessSectionProps } from './SpeedReadinessSection.js';
export { CoachReportBody } from './CoachingReport.js';
export type { CoachReportBodyProps } from './CoachingReport.js';
