/** The sections of the coaching report. */

import { useEffect, useMemo, useRef } from 'react';

import { bumpiness, type Grid, holes, type Piece, type PuzzleTag } from '@trainer/core';
import { boardOnlySnapshot, type NesGameSnapshot } from '@trainer/game';

import { NextPieceBox } from '../board/index.js';
import {
  CATEGORY_PHRASE,
  coachingCopy,
  DRILL_ROUTE,
  habitClaimLine,
  TIER_COPY,
} from '../copy/coaching.js';
import { cap } from '../copy/shared.js';
import { CELL, drawGame } from '../game/draw.js';
import { flattenGrid } from './board-flat.js';
import type { CategoryCount, EvidenceGrade } from './build-report.js';
// Imported from the files themselves. Going through index.js breaks once the build splits this
// folder up.
import { median } from './execution.js';
import type { FiveTapStats } from './five-tap.js';
import {
  type CoachPlacement,
  type EscapeIncident,
  type GradedPlacement,
  LATE_DLY,
  type PieceExecution,
} from './model.js';
import type { DeathContext, GameStats, SegmentedStat } from './stats.js';
import { headline } from './taxonomy.js';

function boardSnapshot(grid: Grid, level: number, nextPiece: Piece | null): NesGameSnapshot {
  return boardOnlySnapshot({
    board: flattenGrid(grid),
    nextPiece,
    score: 0,
    lines: 0,
    level,
  });
}

function CoachBoard({
  board,
  level,
  nextPiece,
  label,
}: {
  board: Grid;
  level: number;
  nextPiece: Piece | null;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    drawGame(canvasRef.current, boardSnapshot(board, level, nextPiece));
  }, [board, level, nextPiece]);
  return (
    <div className="coach-board">
      {label ? <p className="coach-board-label">{label}</p> : null}
      <canvas ref={canvasRef} width={CELL * 10} height={CELL * 20} className="coach-board-canvas" />
      <NextPieceBox piece={nextPiece} level={level} />
    </div>
  );
}

function MoveRow({ g }: { g: GradedPlacement }) {
  return (
    <tr>
      <td>{g.placement.index}</td>
      <td>{g.placement.piece}</td>
      <td>{g.placement.level}</td>
      <td>{cap(headline(g.categories))}</td>
      <td>{g.lossCapped ? coachingCopy.lossPositionShort : g.loss!.toFixed(1)}</td>
      <td>{g.attribution ? coachingCopy.attributionShort[g.attribution] : '-'}</td>
    </tr>
  );
}

function MoveTableHead() {
  return (
    <thead>
      <tr>
        <th>{coachingCopy.columnPiece}</th>
        <th />
        <th>{coachingCopy.columnLevel}</th>
        <th>{coachingCopy.columnHeadline}</th>
        <th>{coachingCopy.columnLoss}</th>
        <th>{coachingCopy.columnAttribution}</th>
      </tr>
    </thead>
  );
}

export interface WorkOnThisSectionProps {
  mistakesAllLength: number;
  judgedLength: number;
  topCategories: CategoryCount[];
  shapeOnlyCount: number;
  biggestMiss: GradedPlacement | null;
  decidedAt: EscapeIncident | null;
  onFocusTags?: (tags: PuzzleTag[]) => void;
}

export function WorkOnThisSection({
  mistakesAllLength,
  judgedLength,
  topCategories,
  shapeOnlyCount,
  biggestMiss,
  decidedAt,
  onFocusTags,
}: WorkOnThisSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.workOnThisTitle}</h3>
      {mistakesAllLength === 0 ? (
        <p>{coachingCopy.cleanGameMessage}</p>
      ) : judgedLength === 0 ? (
        <p>{coachingCopy.allScrambleMessage}</p>
      ) : (
        <ul className="stack">
          {topCategories.map(({ category, count }) => (
            <li key={category} data-testid={`coach-habit-${category}`}>
              <p>
                <strong>{habitClaimLine(category, count)}</strong>
              </p>
              {onFocusTags ? (
                <button
                  type="button"
                  className="cta-ghost cta-ghost-sm"
                  data-testid={`coach-train-${category}`}
                  onClick={() => onFocusTags(DRILL_ROUTE[category])}
                >
                  {coachingCopy.trainThisButton}
                </button>
              ) : null}
            </li>
          ))}
          {shapeOnlyCount > 0 ? <li>{coachingCopy.shapeOnlyLine(shapeOnlyCount)}</li> : null}
        </ul>
      )}
      {biggestMiss ? (
        <p>
          {coachingCopy.biggestMissLine(
            biggestMiss.placement.index,
            CATEGORY_PHRASE[headline(biggestMiss.categories)],
          )}
        </p>
      ) : null}
      {decidedAt ? <p>{coachingCopy.decidedAtLine(decidedAt.pieceIndex, decidedAt.kind)}</p> : null}
    </section>
  );
}

export interface ScoreboardSectionProps {
  finalScore: number;
  finalLines: number;
  levelReached: number;
  at19: CoachPlacement | undefined;
}

export function ScoreboardSection({
  finalScore,
  finalLines,
  levelReached,
  at19,
}: ScoreboardSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.scoreboardTitle}</h3>
      <div className="coach-table-scroll">
        <table className="data-table">
          <tbody>
            <tr>
              <td>{coachingCopy.finalScoreLabel}</td>
              <td>{finalScore.toLocaleString('en-US')}</td>
            </tr>
            <tr>
              <td>{coachingCopy.linesLabel}</td>
              <td>{finalLines}</td>
            </tr>
            <tr>
              <td>{coachingCopy.levelReachedLabel}</td>
              <td>{levelReached}</td>
            </tr>
            {at19 ? (
              <>
                <tr>
                  <td>{coachingCopy.scoreAtTransitionLabel}</td>
                  <td>{at19.score.toLocaleString('en-US')}</td>
                </tr>
                <tr>
                  <td>{coachingCopy.scoreAfterTransitionLabel}</td>
                  <td>{(finalScore - at19.score).toLocaleString('en-US')}</td>
                </tr>
              </>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const fmtLoss = (v: number | null) => (v === null ? '-' : v.toFixed(1));
const fmtPct = (v: number | null) => (v === null ? '-' : `${v.toFixed(0)}%`);
const fmtNum = (v: number | null) => (v === null ? '-' : String(v));

function SegmentedRow({
  label,
  stat,
  fmt,
}: {
  label: string;
  stat: SegmentedStat;
  fmt: (v: number | null) => string;
}) {
  return (
    <tr>
      <td>{label}</td>
      <td>{fmt(stat.whole)}</td>
      <td>{fmt(stat.bySegment['pre-transition'])}</td>
      <td>{fmt(stat.bySegment['19-28'])}</td>
      <td>{fmt(stat.bySegment['29+'])}</td>
    </tr>
  );
}

export interface StatsSectionProps {
  stats: GameStats;
  fiveTaps: FiveTapStats;
}

export function StatsSection({ stats, fiveTaps }: StatsSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.statsTitle}</h3>
      <div className="coach-table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{coachingCopy.statColumnStat}</th>
              <th>{coachingCopy.statColumnWhole}</th>
              <th>{coachingCopy.statColumnPre}</th>
              <th>{coachingCopy.statColumn1928}</th>
              <th>{coachingCopy.statColumn29}</th>
            </tr>
          </thead>
          <tbody>
            <SegmentedRow
              label={coachingCopy.tetrisRateRow}
              stat={stats.tetrisRatePct}
              fmt={fmtPct}
            />
            <SegmentedRow
              label={coachingCopy.burnedLinesRow}
              stat={stats.burnedLines}
              fmt={fmtNum}
            />
            <SegmentedRow label={coachingCopy.meanLossRow} stat={stats.meanLoss} fmt={fmtLoss} />
            <SegmentedRow
              label={coachingCopy.mistakesRow}
              stat={stats.mistakeCounts}
              fmt={fmtNum}
            />
            <SegmentedRow
              label={coachingCopy.fiveTapsCameUpRow}
              stat={fiveTaps.cameUp}
              fmt={fmtNum}
            />
            <tr>
              <td>{coachingCopy.fiveTapsLandedRow}</td>
              <td>{coachingCopy.fiveTapCell(fiveTaps.landed.whole, fiveTaps.attempted.whole)}</td>
              <td>
                {coachingCopy.fiveTapCell(
                  fiveTaps.landed.bySegment['pre-transition'],
                  fiveTaps.attempted.bySegment['pre-transition'],
                )}
              </td>
              <td>
                {coachingCopy.fiveTapCell(
                  fiveTaps.landed.bySegment['19-28'],
                  fiveTaps.attempted.bySegment['19-28'],
                )}
              </td>
              <td>
                {coachingCopy.fiveTapCell(
                  fiveTaps.landed.bySegment['29+'],
                  fiveTaps.attempted.bySegment['29+'],
                )}
              </td>
            </tr>
            <tr>
              <td>{coachingCopy.burnHeightRow}</td>
              <td colSpan={4}>
                {stats.burns.heightMedian !== null
                  ? `${stats.burns.heightMedian} (${stats.burns.heightMin}-${stats.burns.heightMax})`
                  : '-'}
              </td>
            </tr>
            <tr>
              <td>{coachingCopy.burnSizesRow}</td>
              <td colSpan={4}>{stats.burns.bySize.join(' / ')}</td>
            </tr>
            <tr>
              <td>{coachingCopy.qualitySplitTroubleRow}</td>
              <td colSpan={4}>
                {coachingCopy.splitVsLine(
                  fmtLoss(stats.cleanMeanLoss),
                  fmtLoss(stats.troubleMeanLoss),
                )}
              </td>
            </tr>
            <tr>
              <td>{coachingCopy.qualitySplitStackRow}</td>
              <td colSpan={4}>
                {coachingCopy.splitVsLine(
                  fmtLoss(stats.lowStackMeanLoss),
                  fmtLoss(stats.highStackMeanLoss),
                )}
              </td>
            </tr>
            <tr>
              <td>{coachingCopy.droughtsRow}</td>
              <td colSpan={4}>
                {coachingCopy.droughtsValue(stats.droughts, stats.longestDrought)}
              </td>
            </tr>
            <tr>
              <td>{coachingCopy.closeCallsRow(5)}</td>
              <td colSpan={4}>{stats.closeCalls}</td>
            </tr>
            <tr>
              <td>{coachingCopy.timeHighRow}</td>
              <td colSpan={4}>{coachingCopy.timeHighValue(stats.timeHighSharePct)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export interface TapSpeedSectionProps {
  evidenceGrade: EvidenceGrade;
  /** The graded lens's declared hz, the meeting-share bar. */
  lensHz: number;
  execs: PieceExecution[];
}

export function TapSpeedSection({ evidenceGrade, lensHz, execs }: TapSpeedSectionProps) {
  const burstPieces = useMemo(() => execs.filter((e) => e.displayHz !== null), [execs]);
  const sustained = useMemo(
    () => execs.filter((e) => e.maxTap >= 5 && e.displayHz !== null),
    [execs],
  );
  const meeting = useMemo(
    () => burstPieces.filter((e) => e.displayHz! >= lensHz - 0.25),
    [burstPieces, lensHz],
  );
  const dlys = useMemo(
    () => execs.map((e) => e.dly).filter((d): d is number => d !== null),
    [execs],
  );

  return (
    <section>
      <h3>{coachingCopy.tapSpeedTitle}</h3>
      {evidenceGrade === 'none' ? (
        <p>{coachingCopy.noExecEvidenceMessage}</p>
      ) : (
        <ul>
          <li>
            {coachingCopy.medianBurstLine(
              median(burstPieces.map((e) => e.displayHz!))?.toFixed(2) ?? '-',
              burstPieces.length,
            )}
          </li>
          <li>
            {coachingCopy.bestHeldLine(
              sustained.length ? Math.max(...sustained.map((e) => e.displayHz!)).toFixed(2) : '-',
              sustained.length,
            )}
          </li>
          {burstPieces.length > 0 && (
            <li>
              {coachingCopy.meetingShareLine(
                lensHz,
                ((meeting.length / burstPieces.length) * 100).toFixed(0),
              )}
            </li>
          )}
          <li>
            {coachingCopy.firstInputDelayLine(
              median(dlys)?.toString() ?? '-',
              dlys.length
                ? ((dlys.filter((d) => d >= LATE_DLY).length / dlys.length) * 100).toFixed(0)
                : '-',
            )}
          </li>
        </ul>
      )}
    </section>
  );
}

export interface JudgmentSectionProps {
  evidenceGrade: EvidenceGrade;
  /** Every tier-cleared placement (judged and scramble alike): the judgment line's denominator. */
  mistakesAll: GradedPlacement[];
  rollLens: boolean;
}

export function JudgmentSection({ evidenceGrade, mistakesAll, rollLens }: JudgmentSectionProps) {
  const attributed = mistakesAll.filter((g) => g.attribution !== null);
  const fingers = attributed.filter((g) => g.attribution === 'fingers');
  const choice = attributed.filter((g) => g.attribution === 'choice');
  const unattributed = attributed.filter((g) => g.attribution === 'unattributed');
  return (
    <section>
      <h3>{coachingCopy.judgmentTitle}</h3>
      <p>
        {evidenceGrade === 'none'
          ? coachingCopy.judgmentNoEvidence
          : coachingCopy.judgmentLine(
              mistakesAll.length,
              choice.length,
              fingers.length,
              unattributed.length,
              rollLens ? 'roll' : 'tap',
            )}
      </p>
    </section>
  );
}

export interface MoveListSectionProps {
  studyBoards: GradedPlacement[];
}

export function MoveListSection({ studyBoards }: MoveListSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.moveListTitle}</h3>
      {studyBoards.map((g) => {
        const head = headline(g.categories);
        const others = g.categories.filter((c) => c !== head);
        const lossText = g.lossCapped
          ? coachingCopy.lossPositionText
          : coachingCopy.lossPointsText(g.loss!);
        const wellNote =
          g.wellKill === 'roofed'
            ? coachingCopy.wellRoofedNote
            : g.wellKill === 'filled'
              ? coachingCopy.wellFilledNote
              : null;
        return (
          <article
            key={g.placement.index}
            className="panel coach-move"
            data-testid={`coach-move-${g.placement.index}`}
          >
            <h4>
              {coachingCopy.moveHeading(
                g.placement.index,
                g.placement.piece,
                g.placement.level,
                TIER_COPY[g.tier!],
              )}
            </h4>
            <p>{coachingCopy.moveHeadlineLine(head, others, lossText, wellNote, g.gradeNote)}</p>
            {g.attribution ? (
              <p>{coachingCopy.attributionLine(g.attribution, g.attributionWhy!)}</p>
            ) : null}
            {g.playerLanding && g.bestLanding && g.boardAfterBest ? (
              <div className="coach-board-pair">
                <CoachBoard
                  board={g.boardAfterPlayer}
                  level={g.placement.level}
                  nextPiece={g.placement.nextPiece}
                  label={coachingCopy.youBoardLabel}
                />
                <CoachBoard
                  board={g.boardAfterBest}
                  level={g.placement.level}
                  nextPiece={g.placement.nextPiece}
                  label={coachingCopy.engineBestBoardLabel}
                />
              </div>
            ) : null}
            {g.boardAfterBest ? (
              <p className="muted">
                {coachingCopy.bumpinessHolesLine(
                  bumpiness(g.boardAfterPlayer),
                  bumpiness(g.boardAfterBest),
                  holes(g.boardAfterPlayer),
                  holes(g.boardAfterBest),
                )}
              </p>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}

export interface MoveTableSectionProps {
  rows: GradedPlacement[];
}

export function SlightMissesSection({ rows }: MoveTableSectionProps) {
  return (
    <section>
      <h4>{coachingCopy.slightMissesTitle(rows.length)}</h4>
      <p className="muted">{coachingCopy.slightMissesIntro}</p>
      <div className="coach-table-scroll">
        <table className="data-table">
          <MoveTableHead />
          <tbody>
            {rows.map((g) => (
              <MoveRow key={g.placement.index} g={g} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ScrambleSection({ rows }: MoveTableSectionProps) {
  return (
    <section>
      <h4>{coachingCopy.scrambleTitle(rows.length)}</h4>
      <p className="muted">{coachingCopy.scrambleIntro}</p>
      <div className="coach-table-scroll">
        <table className="data-table">
          <MoveTableHead />
          <tbody>
            {rows.map((g) => (
              <MoveRow key={g.placement.index} g={g} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export interface DiggingOutSectionProps {
  escapes: EscapeIncident[];
}

export function DiggingOutSection({ escapes }: DiggingOutSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.diggingOutTitle}</h3>
      <p className="muted">{coachingCopy.diggingOutIntro}</p>
      <div className="coach-table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{coachingCopy.columnFromPiece}</th>
              <th>{coachingCopy.columnWhatHappened}</th>
              <th>{coachingCopy.columnYouTook}</th>
              <th>{coachingCopy.columnEngineNeeded}</th>
            </tr>
          </thead>
          <tbody>
            {escapes.map((e) => (
              <tr key={e.pieceIndex}>
                <td>{e.pieceIndex}</td>
                <td>{cap(e.kind)}</td>
                <td>{e.playerPieces ?? coachingCopy.neverRecoveredValue}</td>
                <td>
                  {e.enginePieces ??
                    (e.engineToppedOut
                      ? coachingCopy.engineToppedOutValue
                      : coachingCopy.engineStillDiggingValue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export interface HowItEndedSectionProps {
  deathContext: DeathContext;
  levelReached: number;
  finalLines: number;
}

export function HowItEndedSection({
  deathContext,
  levelReached,
  finalLines,
}: HowItEndedSectionProps) {
  return (
    <section>
      <h3>{coachingCopy.howItEndedTitle}</h3>
      <CoachBoard board={deathContext.board} level={levelReached} nextPiece={null} />
      <p className="muted">
        {coachingCopy.howItEndedCaption(levelReached, finalLines, deathContext.holes)}
      </p>
    </section>
  );
}
