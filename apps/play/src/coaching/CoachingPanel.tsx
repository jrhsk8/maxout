/** The coaching panel in Analysis. */

import { useEffect, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';
import type { NesGameOptions } from '@trainer/game';

import type { AnalysisEngine, ExtractedPlacement } from '../analysis/index.js';
import type { ReplayStream } from '../capture/index.js';
import { coachingCopy, lensSpeedWord } from '../copy/coaching.js';
import { proCopy } from '../copy/pro.js';
import { ProGate } from '../pro/index.js';
import { buildCoachReport, type CoachGameInput, type CoachReport } from './build-report.js';
import { CoachReportBody } from './CoachingReport.js';
// Imported from the file itself. Going through index.js breaks once the build splits this folder
// up.
import { type Lens, READY_19_HZ, READY_29_HZ } from './model.js';
import { speaks29 } from './readiness.js';
import { createWasmCoachOps } from './wasm-ops.js';

export interface CoachingPanelProps {
  label: string;
  options?: NesGameOptions;
  inputs?: Uint8Array;
  placements?: ExtractedPlacement[];
  replay?: ReplayStream;
  lens: Lens;
  engine: AnalysisEngine | null;
  /** Set when they've already seen this one. */
  cachedReport: CoachReport | null;
  /** Fires once a report finishes building, so the caller can cache it. */
  onReportBuilt: (report: CoachReport) => void;
  onFocusTags?: (tags: PuzzleTag[]) => void;
  isPro: boolean;
  /** The report only talks about 29 if they've gotten there. */
  historyReaches29: boolean;
  onSeePro?: () => void;
}

/** Always shown, even without Pro. */
function panelReadiness(report: CoachReport, historyReaches29: boolean): string | null {
  const r = report.readiness;
  return r.gap === 'no-19-play'
    ? coachingCopy.readinessGapNo19Play
    : r.gap === 'weak-taps'
      ? coachingCopy.readinessGapWeakTaps(READY_19_HZ)
      : r.gap === 'quality-drift'
        ? coachingCopy.readinessGapQualityDrift(lensSpeedWord(report.lens.name))
        : report.evidenceGrade !== 'none' &&
            r.bestHeld !== null &&
            r.bestHeld >= READY_29_HZ &&
            speaks29(r, historyReaches29)
          ? coachingCopy.readiness29Held(r.bestHeld.toFixed(2), true, READY_29_HZ)
          : report.evidenceGrade === 'none'
            ? coachingCopy.readinessNoEvidence
            : r.bursts19Count === 0
              ? coachingCopy.readiness19NoTaps
              : coachingCopy.readiness19Taps(
                  r.bursts19Median!.toFixed(2),
                  r.bursts19Count,
                  r.meeting19SharePct!,
                );
}

export function CoachingPanel({
  label,
  options,
  inputs,
  placements,
  replay,
  lens,
  engine,
  cachedReport,
  onReportBuilt,
  onFocusTags,
  isPro,
  historyReaches29,
  onSeePro,
}: CoachingPanelProps) {
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [buildError, setBuildError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!engine || cachedReport) return;
    let cancelled = false;
    setBuildError(null);
    setProgress({ done: 0, total: 0 });
    const ops = createWasmCoachOps(engine);
    const input: CoachGameInput = { label, options, inputs, placements, replay };
    void buildCoachReport(input, lens, ops, (done, total) => {
      if (!cancelled) setProgress({ done, total });
    }).then(
      (built) => {
        if (!cancelled) onReportBuilt(built);
      },
      (e) => {
        if (!cancelled) setBuildError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, cachedReport, lens]);

  // The panel next to this one already says the engine is loading.
  if (!engine) return null;

  if (buildError) {
    return (
      <aside className="panel coach-panel" data-testid="coach-panel">
        <p className="panel-title">{coachingCopy.panelTitle}</p>
        <p role="alert">
          {coachingCopy.buildErrorPrefix}
          {buildError}
        </p>
      </aside>
    );
  }

  if (!cachedReport) {
    return (
      <aside className="panel coach-panel" data-testid="coach-panel">
        <p className="panel-title">{coachingCopy.panelTitle}</p>
        <p data-testid="coach-progress">
          {coachingCopy.gradingProgress(progress.done, progress.total)}
        </p>
        <div className="margin-bar" aria-hidden="true">
          <div
            className="margin-fill"
            style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
          />
        </div>
      </aside>
    );
  }

  const readiness = panelReadiness(cachedReport, historyReaches29);

  return (
    <aside className="panel coach-panel" data-testid="coach-panel">
      <p className="panel-title">{coachingCopy.panelTitle}</p>
      {readiness ? <p data-testid="coach-panel-readiness">{readiness}</p> : null}
      {isPro ? (
        <>
          <button
            type="button"
            className="cta-ghost cta-ghost-sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? coachingCopy.collapseReportButton : coachingCopy.expandReportButton}
          </button>
          {expanded ? (
            <div className="coach-panel-full">
              <CoachReportBody
                report={cachedReport}
                historyReaches29={historyReaches29}
                onFocusTags={onFocusTags}
              />
            </div>
          ) : null}
        </>
      ) : onSeePro ? (
        /* The top fix is free. The full report is Pro. */
        <ProGate
          heading={proCopy.coachGateHeading}
          body={proCopy.coachGateBody}
          onSeePro={onSeePro}
        />
      ) : null}
    </aside>
  );
}
