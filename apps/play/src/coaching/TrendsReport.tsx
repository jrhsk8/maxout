/** Compares the games a player picks, to show what's getting better and what isn't. */

import { useMemo, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';

import { loadAnalysisEngine } from '../analysis/index.js';
import { coachingCopy, DRILL_ROUTE, LENS_LABELS } from '../copy/coaching.js';
import { cap } from '../copy/shared.js';
import { fmt } from '../tables/format.js';
import { buildCoachReport, type CoachGameInput, type CoachReport } from './build-report.js';
// Imported from the file itself. Going through index.js breaks once the build splits this folder
// up.
import { type Lens, LENSES, TREND_MARGIN, TREND_MIN_BODY } from './model.js';
import { speedReadinessData } from './readiness.js';
import { SpeedReadinessSection } from './SpeedReadinessSection.js';
import { type SessionGame, sessionTrends, trendWord } from './trends.js';
import { createWasmCoachOps } from './wasm-ops.js';

export interface TrendsGameEntry {
  id: string;
  label: string;
  input: CoachGameInput;
}

export interface TrendsReportProps {
  /** Oldest first, because the report compares earlier games to later ones. */
  games: TrendsGameEntry[];
  /** Games they've already seen a report for don't get graded again. */
  cachedReports: ReadonlyMap<string, CoachReport>;
  onReportBuilt: (id: string, report: CoachReport) => void;
  onFocusTags?: (tags: PuzzleTag[]) => void;
  historyReaches29: boolean;
  onClose: () => void;
}

/** The evidence-grade summary sentence's clauses, only the nonzero groups. */
function evidenceParts(reports: CoachReport[]): string[] {
  const native = reports.filter((r) => r.evidenceGrade === 'native').length;
  const display = reports.filter((r) => r.evidenceGrade === 'display');
  const none = reports.filter((r) => r.evidenceGrade === 'none').length;
  const parts: string[] = [];
  if (native) parts.push(coachingCopy.trendsEvidenceNativePart(native));
  if (display.length) {
    const avgReadPct = Math.round(
      (display.reduce((a, r) => a + (r.hzReadRate ?? 0), 0) / display.length) * 100,
    );
    parts.push(coachingCopy.trendsEvidenceDisplayPart(display.length, avgReadPct));
  }
  if (none) parts.push(coachingCopy.trendsEvidenceNonePart(none));
  return parts;
}

export function TrendsReport({
  games,
  cachedReports,
  onReportBuilt,
  onFocusTags,
  historyReaches29,
  onClose,
}: TrendsReportProps) {
  const [lens, setLens] = useState<Lens>(LENSES[0]);
  const allCached = games.every((g) => cachedReports.has(g.id));
  const [phase, setPhase] = useState<'lens' | 'building' | 'report'>(allCached ? 'report' : 'lens');
  const [progress, setProgress] = useState<{ gameIndex: number; done: number; total: number }>({
    gameIndex: 0,
    done: 0,
    total: 0,
  });
  const [reports, setReports] = useState<Map<string, CoachReport>>(() => new Map(cachedReports));
  const [buildError, setBuildError] = useState<string | null>(null);

  const handleStart = async () => {
    setPhase('building');
    setBuildError(null);
    try {
      const built = new Map(reports);
      const needsBuild = games.some((g) => !built.has(g.id));
      const ops = needsBuild ? createWasmCoachOps(await loadAnalysisEngine()) : null;
      for (let i = 0; i < games.length; i++) {
        const g = games[i];
        if (built.has(g.id)) continue;
        setProgress({ gameIndex: i + 1, done: 0, total: 0 });
        const report = await buildCoachReport(g.input, lens, ops!, (done, total) =>
          setProgress({ gameIndex: i + 1, done, total }),
        );
        built.set(g.id, report);
        onReportBuilt(g.id, report);
      }
      setReports(built);
      setPhase('report');
    } catch (e) {
      setBuildError(e instanceof Error ? e.message : String(e));
      setPhase('lens');
    }
  };

  const orderedReports = useMemo(
    () => games.map((g) => reports.get(g.id)).filter((r): r is CoachReport => r !== undefined),
    [games, reports],
  );
  const n = orderedReports.length;

  const trends = useMemo(() => {
    const sessionGames: SessionGame[] = orderedReports.map((r, i) => ({
      number: i + 1,
      graded: r.graded,
      execs: r.execs,
      escapes: r.escapes,
    }));
    return sessionTrends(sessionGames);
  }, [orderedReports]);

  const readiness = useMemo(
    () =>
      speedReadinessData(
        orderedReports.flatMap((r) => r.graded),
        orderedReports.flatMap((r) => r.execs),
      ),
    [orderedReports],
  );

  const mixedLens = new Set(orderedReports.map((r) => r.lens.name)).size > 1;

  if (phase === 'lens') {
    return (
      <div data-testid="trends-lens-picker">
        <div className="screen-heading">
          <div className="screen-kicker">{coachingCopy.trendsKicker}</div>
          <div className="analysis-titlebar">
            <h2 className="screen-title">{coachingCopy.trendsTitle(games.length)}</h2>
            <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
              {coachingCopy.backButton}
            </button>
          </div>
        </div>
        <p className="info-banner">{coachingCopy.trendsLensPickerIntro}</p>
        <div
          className="coach-lens-options"
          role="group"
          aria-label={coachingCopy.lensPickerAriaLabel}
        >
          {LENSES.map((l) => (
            <button
              key={l.name}
              type="button"
              aria-pressed={lens.name === l.name}
              onClick={() => setLens(l)}
            >
              {LENS_LABELS[l.name]}
            </button>
          ))}
        </div>
        {buildError ? (
          <p role="alert">
            {coachingCopy.buildErrorPrefix}
            {buildError}
          </p>
        ) : null}
        <button type="button" className="cta-primary" onClick={() => void handleStart()}>
          {coachingCopy.startButton}
        </button>
      </div>
    );
  }

  if (phase === 'building') {
    const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <div data-testid="trends-progress">
        <p>{coachingCopy.trendsGradingProgress(progress.gameIndex, games.length, pct)}</p>
        <div className="margin-bar" aria-hidden="true">
          <div className="margin-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div data-testid="trends-report">
      <div className="screen-heading">
        <div className="screen-kicker">{coachingCopy.trendsKicker}</div>
        <div className="analysis-titlebar">
          <h2 className="screen-title">{coachingCopy.trendsTitle(n)}</h2>
          <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
            {coachingCopy.backButton}
          </button>
        </div>
      </div>

      <ul className="stack" data-testid="trends-game-list">
        {games.map((g, i) => {
          const r = reports.get(g.id);
          return (
            <li key={g.id}>
              {coachingCopy.trendsGameListItem(i + 1, g.label, r ? LENS_LABELS[r.lens.name] : '-')}
            </li>
          );
        })}
      </ul>
      <p className="muted">
        {mixedLens
          ? coachingCopy.trendsLensMixedLine
          : coachingCopy.trendsLensSingleLine(LENS_LABELS[orderedReports[0].lens.name])}
      </p>
      <p className="muted" data-testid="trends-evidence-summary">
        {coachingCopy.trendsEvidenceSummary(evidenceParts(orderedReports))}
      </p>

      <section>
        <h3>{coachingCopy.workOnThisTitle}</h3>
        {trends.claimed.length === 0 ? (
          <p>{coachingCopy.trendsNoClaims}</p>
        ) : (
          <ul className="stack">
            {trends.claimed.map((c, i) => {
              const word = c.trend ? trendWord(c.trend.earlierRate, c.trend.laterRate, true) : null;
              return (
                <li key={c.category} data-testid={`trends-habit-${c.category}`}>
                  <p>
                    <strong>
                      {coachingCopy.trendsHabitLine(
                        c.category,
                        c.instances,
                        c.gamesWith,
                        n,
                        word,
                        i === 0,
                      )}
                    </strong>
                  </p>
                  {onFocusTags ? (
                    <button
                      type="button"
                      className="cta-ghost cta-ghost-sm"
                      data-testid={`trends-train-${c.category}`}
                      onClick={() => onFocusTags(DRILL_ROUTE[c.category])}
                    >
                      {coachingCopy.trainThisButton}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {trends.belowBar.length ? (
          <p data-testid="trends-below-bar">
            {coachingCopy.trendsBelowBarLine(
              trends.belowBar
                .map((c) => coachingCopy.trendsBelowBarItem(c.category, c.instances))
                .join(', '),
            )}
          </p>
        ) : null}
      </section>

      <section>
        <h3>{coachingCopy.trendsNumbersTitle}</h3>
        <div className="coach-table-scroll">
          <table className="data-table">
            <tbody>
              <tr>
                <td>{coachingCopy.trendsRowGames}</td>
                <td>{n}</td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsRowBestScore}</td>
                <td>{fmt(trends.bestScore)}</td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsWholeTetrisRateLabel}</td>
                <td>{trends.whole.tetrisRatePct.toFixed(0)}%</td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsHalvesBurnedLabel}</td>
                <td>{trends.whole.burnedPer10.toFixed(1)}</td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsRowMeanLoss}</td>
                <td>{trends.whole.meanLoss.toFixed(1)}</td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsRowRecovery}</td>
                <td>
                  {trends.whole.recovery !== null
                    ? trends.whole.recovery.toFixed(1)
                    : coachingCopy.trendsNoRecovery}
                </td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsHalvesBurstLabel}</td>
                <td>
                  {trends.whole.burstMedian !== null
                    ? `${trends.whole.burstMedian.toFixed(2)}hz`
                    : '-'}
                </td>
              </tr>
              <tr>
                <td>{coachingCopy.trendsRowFiveTaps}</td>
                <td>
                  {trends.whole.fiveTapRatePct !== null
                    ? `${trends.whole.fiveTapRatePct.toFixed(0)}%`
                    : coachingCopy.trendsNoFiveTaps}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h3>{coachingCopy.trendsAcrossTimeTitle}</h3>
        {!trends.timeViewOn ? (
          <p>{coachingCopy.trendsTimeViewOff(TREND_MIN_BODY, n)}</p>
        ) : (
          <>
            <p>
              {coachingCopy.trendsTimeViewIntro(trends.halfSize, Math.round(TREND_MARGIN * 100))}
            </p>
            {mixedLens ? (
              <p data-testid="trends-mixed-lens-caveat">{coachingCopy.trendsMixedLensCaveat}</p>
            ) : null}
            <div className="coach-table-scroll">
              <table className="data-table" data-testid="trends-halves-table">
                <thead>
                  <tr>
                    <th />
                    <th>{coachingCopy.trendsColEarlier}</th>
                    <th>{coachingCopy.trendsColLater}</th>
                    <th>{coachingCopy.trendsColRead}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{coachingCopy.trendsHalvesTetrisRateLabel}</td>
                    <td>{trends.earlier.tetrisRatePct.toFixed(0)}%</td>
                    <td>{trends.later.tetrisRatePct.toFixed(0)}%</td>
                    <td>
                      {cap(
                        trendWord(trends.earlier.tetrisRatePct, trends.later.tetrisRatePct, false),
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>{coachingCopy.trendsHalvesBurnedLabel}</td>
                    <td>{trends.earlier.burnedPer10.toFixed(1)}</td>
                    <td>{trends.later.burnedPer10.toFixed(1)}</td>
                    <td>
                      {cap(trendWord(trends.earlier.burnedPer10, trends.later.burnedPer10, true))}
                    </td>
                  </tr>
                  <tr>
                    <td>{coachingCopy.trendsHalvesMeanLossLabel}</td>
                    <td>{trends.earlier.meanLoss.toFixed(1)}</td>
                    <td>{trends.later.meanLoss.toFixed(1)}</td>
                    <td>{cap(trendWord(trends.earlier.meanLoss, trends.later.meanLoss, true))}</td>
                  </tr>
                  {trends.earlier.recovery !== null && trends.later.recovery !== null ? (
                    <tr>
                      <td>{coachingCopy.trendsHalvesRecoveryLabel}</td>
                      <td>{trends.earlier.recovery.toFixed(1)}</td>
                      <td>{trends.later.recovery.toFixed(1)}</td>
                      <td>
                        {cap(trendWord(trends.earlier.recovery, trends.later.recovery, true))}
                      </td>
                    </tr>
                  ) : null}
                  {trends.earlier.burstMedian !== null && trends.later.burstMedian !== null ? (
                    <tr>
                      <td>{coachingCopy.trendsHalvesBurstLabel}</td>
                      <td>{`${trends.earlier.burstMedian.toFixed(2)}hz`}</td>
                      <td>{`${trends.later.burstMedian.toFixed(2)}hz`}</td>
                      <td>
                        {cap(
                          trendWord(trends.earlier.burstMedian, trends.later.burstMedian, false),
                        )}
                      </td>
                    </tr>
                  ) : null}
                  {trends.earlier.fiveTapRatePct !== null &&
                  trends.later.fiveTapRatePct !== null ? (
                    <tr>
                      <td>{coachingCopy.trendsHalvesFiveTapLabel}</td>
                      <td>{`${trends.earlier.fiveTapRatePct.toFixed(0)}%`}</td>
                      <td>{`${trends.later.fiveTapRatePct.toFixed(0)}%`}</td>
                      <td>
                        {cap(
                          trendWord(
                            trends.earlier.fiveTapRatePct,
                            trends.later.fiveTapRatePct,
                            false,
                          ),
                        )}
                      </td>
                    </tr>
                  ) : null}
                  {trends.claimed
                    .filter((c) => c.trend)
                    .map((c) => (
                      <tr key={c.category}>
                        <td>{coachingCopy.trendsHabitWeightedLabel(c.category)}</td>
                        <td>{c.trend!.earlierRate.toFixed(1)}</td>
                        <td>{c.trend!.laterRate.toFixed(1)}</td>
                        <td>{cap(trendWord(c.trend!.earlierRate, c.trend!.laterRate, true))}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="coach-table-scroll">
          <table className="data-table" data-testid="trends-per-game-table">
            <thead>
              <tr>
                <th>{coachingCopy.trendsColGame}</th>
                <th>{coachingCopy.trendsColScore}</th>
                <th>{coachingCopy.trendsColLines}</th>
                <th>{coachingCopy.trendsColTetrisRate}</th>
                <th>{coachingCopy.trendsColJudgedMisses}</th>
                <th>{coachingCopy.trendsColTopHabit}</th>
              </tr>
            </thead>
            <tbody>
              {trends.perGame.map((row) => (
                <tr key={row.number}>
                  <td>{row.number}</td>
                  <td>{fmt(row.score)}</td>
                  <td>{row.lines}</td>
                  <td>{row.tetrisRatePct.toFixed(0)}%</td>
                  <td>{row.judgedCount}</td>
                  <td>{row.topHabit ? cap(row.topHabit) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {trends.improving.length ? (
        <p data-testid="trends-praise-line">
          {coachingCopy.trendsPraiseLine(
            trends.improving.map((m) => coachingCopy.trendsPraisePhrase[m]).join(', '),
          )}
        </p>
      ) : null}

      <SpeedReadinessSection
        data={readiness}
        evidenceGrade={null}
        lensName={mixedLens ? null : (orderedReports[0]?.lens.name ?? null)}
        multiGame
        historyReaches29={historyReaches29}
      />
    </div>
  );
}
