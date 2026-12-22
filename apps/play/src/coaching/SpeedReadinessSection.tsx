/** The part of the report about whether you're fast enough for 19 and 29. */

import { coachingCopy, lensSpeedWord } from '../copy/coaching.js';
import type { EvidenceGrade } from './build-report.js';
// Imported from the files themselves. Going through index.js breaks once the build splits this
// folder up.
import {
  type Lens,
  READY_19_HZ,
  READY_29_HZ,
  READY_MIN_PLACEMENTS,
  READY_QUALITY_DRIFT,
  YARDSTICK_LINES,
} from './model.js';
import { speaks29, type SpeedReadinessData } from './readiness.js';

export interface SpeedReadinessSectionProps {
  data: SpeedReadinessData;
  /** Null when it's about several games. */
  evidenceGrade: EvidenceGrade | null;
  /** So it can say rolling, tapping or DAS. Null when the games were graded at different speeds. */
  lensName: Lens['name'] | null;
  multiGame: boolean;
  historyReaches29: boolean;
}

export function SpeedReadinessSection({
  data: r,
  evidenceGrade,
  lensName,
  multiGame,
  historyReaches29,
}: SpeedReadinessSectionProps) {
  const hasEvidence = evidenceGrade !== 'none';
  return (
    <section>
      <h3>{coachingCopy.speedReadinessTitle}</h3>
      <p>{coachingCopy.readiness19Intro(multiGame)}</p>
      <ul>
        <li>
          {!hasEvidence
            ? coachingCopy.readinessNoEvidence
            : r.bursts19Count === 0
              ? coachingCopy.readiness19NoTaps
              : coachingCopy.readiness19Taps(
                  r.bursts19Median!.toFixed(2),
                  r.bursts19Count,
                  r.meeting19SharePct!,
                )}
        </li>
        <li>
          {r.lateCount === 0
            ? coachingCopy.readinessNoLateStretch(YARDSTICK_LINES)
            : coachingCopy.readinessQuality(
                r.lateMean.toFixed(1),
                r.earlyMean.toFixed(1),
                r.lateMean - r.earlyMean <= READY_QUALITY_DRIFT,
              )}
        </li>
        <li>{coachingCopy.readinessTimeAt19(r.at19, r.at19 >= READY_MIN_PLACEMENTS)}</li>
      </ul>
      {speaks29(r, historyReaches29) ? (
        <>
          <p>{coachingCopy.readiness29Intro}</p>
          <ul>
            <li>
              {hasEvidence && r.bestHeld !== null
                ? coachingCopy.readiness29Held(
                    r.bestHeld.toFixed(2),
                    r.bestHeld >= READY_29_HZ,
                    READY_29_HZ,
                  )
                : coachingCopy.readiness29NoHeld}
            </li>
            <li>{coachingCopy.readinessTimeAt29(r.at29, multiGame)}</li>
          </ul>
        </>
      ) : null}
      {r.gap === 'no-19-play' ? (
        <p>{coachingCopy.readinessGapNo19Play}</p>
      ) : r.gap === 'weak-taps' ? (
        <p>{coachingCopy.readinessGapWeakTaps(READY_19_HZ)}</p>
      ) : r.gap === 'quality-drift' ? (
        <p>{coachingCopy.readinessGapQualityDrift(lensSpeedWord(lensName))}</p>
      ) : null}
    </section>
  );
}
