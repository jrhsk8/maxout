/** The full coaching report for one game. */

import { useMemo } from 'react';

import type { PuzzleTag } from '@trainer/core';

import { coachingCopy, LENS_LABELS } from '../copy/coaching.js';
import type { CoachReport } from './build-report.js';
import {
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
import { SpeedReadinessSection } from './SpeedReadinessSection.js';

export interface CoachReportBodyProps {
  report: CoachReport;
  /** The report only talks about 29 if they've gotten there. */
  historyReaches29: boolean;
  onFocusTags?: (tags: PuzzleTag[]) => void;
}

/** The time in the video, so they can find it. */
function videoClock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The full coaching report's sections, given an already-built `CoachReport`. */
export function CoachReportBody({ report, historyReaches29, onFocusTags }: CoachReportBodyProps) {
  const mistakesAll = useMemo(() => report.graded.filter((g) => g.tier !== null), [report]);

  const r = report.readiness;
  const stats = report.stats;
  const lastPlacement = report.graded[report.graded.length - 1]?.placement;
  const finalScore = lastPlacement?.scoreAfter ?? lastPlacement?.score ?? 0;
  const finalLines = lastPlacement?.lines ?? 0;
  const at19 = report.graded.find((g) => g.placement.level >= 19)?.placement;

  return (
    <div data-testid="coach-report">
      <p className="muted">{coachingCopy.lensLine(LENS_LABELS[report.lens.name])}</p>
      <p className="muted" data-testid="coach-evidence-grade">
        {coachingCopy.evidencePrefix}
        {report.evidenceGrade === 'display'
          ? coachingCopy.evidenceDisplayLabel(Math.round((report.hzReadRate ?? 0) * 100))
          : report.evidenceGrade === 'native'
            ? coachingCopy.evidenceNativeLabel
            : coachingCopy.evidenceNoneLabel}
      </p>
      {report.firstT != null ? (
        <p className="muted">
          {coachingCopy.timestampPrefix}
          {videoClock(report.firstT)}
        </p>
      ) : null}

      <WorkOnThisSection
        mistakesAllLength={mistakesAll.length}
        judgedLength={report.judged.length}
        topCategories={report.topCategories}
        shapeOnlyCount={report.shapeOnlyCount}
        biggestMiss={report.biggestMiss}
        decidedAt={report.decidedAt}
        onFocusTags={onFocusTags}
      />

      <ScoreboardSection
        finalScore={finalScore}
        finalLines={finalLines}
        levelReached={stats.levelReached}
        at19={at19}
      />

      <StatsSection stats={stats} fiveTaps={report.fiveTaps} />

      <TapSpeedSection
        evidenceGrade={report.evidenceGrade}
        lensHz={report.lens.hz}
        execs={report.execs}
      />

      <SpeedReadinessSection
        data={r}
        evidenceGrade={report.evidenceGrade}
        lensName={report.lens.name}
        multiGame={false}
        historyReaches29={historyReaches29}
      />

      {mistakesAll.length > 0 ? (
        <JudgmentSection
          evidenceGrade={report.evidenceGrade}
          mistakesAll={mistakesAll}
          rollLens={report.lens.name.startsWith('roll')}
        />
      ) : null}

      {report.studyBoards.length > 0 ? <MoveListSection studyBoards={report.studyBoards} /> : null}

      {report.slightMisses.length > 0 ? <SlightMissesSection rows={report.slightMisses} /> : null}

      {report.scramble.length > 0 ? <ScrambleSection rows={report.scramble} /> : null}

      {report.escapes.length > 0 ? <DiggingOutSection escapes={report.escapes} /> : null}

      {stats.deathContext ? (
        <HowItEndedSection
          deathContext={stats.deathContext}
          levelReached={stats.levelReached}
          finalLines={finalLines}
        />
      ) : null}
    </div>
  );
}
