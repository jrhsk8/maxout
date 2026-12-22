/** The Console page's setup checklist. A single misread digit can't pass or fail it. */

import { captureCopy } from '../copy/capture.js';
import type { FullCalibration } from './calibration.js';
import type { FrameReading } from './read-frame.js';

/** One readiness checklist row's state, worst to best. */
export type ChecklistStatus = 'pending' | 'in-progress' | 'passed' | 'failed';

export interface ReadinessItem {
  status: ChecklistStatus;
  hint: string | null;
}

export interface ReadinessSnapshot {
  video: ReadinessItem;
  calibration: ReadinessItem;
  digits: ReadinessItem;
  lineProof: ReadinessItem;
  ready: boolean;
}

export interface ReadinessObservation {
  sourceActive: boolean;
  /** A frame came off the source this tick (judgeable before calibration). */
  frameAlive: boolean;
  calibration: FullCalibration | null;
  /** The tick's digitized reading; null before calibration exists. */
  reading: FrameReading | null;
}

/** Digits flicker while they change, so one odd read doesn't count. */
export const LINE_PROOF_STABLE_READINGS = 3;

const MAX_CLEAR_LINES = 4;

const item = (status: ChecklistStatus, hint: string | null = null): ReadinessItem => ({
  status,
  hint,
});

/** A fresh checklist tracker; create one per calibration session. */
export function createReadinessTracker(): {
  observe(o: ReadinessObservation): ReadinessSnapshot;
  status(): ReadinessSnapshot;
} {
  let lastCalibration: FullCalibration | null | undefined;
  let digitsPassed = false;
  let proofPassed = false;
  let acceptedLines: number | null = null;
  let candidateLines: number | null = null;
  let candidateCount = 0;
  let candidateCoherent = true;
  let snapshot = compute({
    sourceActive: false,
    frameAlive: false,
    calibration: null,
    reading: null,
  });

  function resetProof(): void {
    digitsPassed = false;
    proofPassed = false;
    acceptedLines = null;
    candidateLines = null;
    candidateCount = 0;
    candidateCoherent = true;
  }

  function videoItem(o: ReadinessObservation): ReadinessItem {
    if (!o.sourceActive) {
      return item('pending', captureCopy.hintConnectSource);
    }
    if (o.reading) {
      if (o.reading.quality.readable) return item('passed');
      return o.reading.quality.reason === 'no-signal'
        ? item('failed', captureCopy.hintNoSignal)
        : item('failed', captureCopy.hintNoContrast);
    }
    return o.frameAlive ? item('passed') : item('in-progress', captureCopy.hintWaitingFrames);
  }

  function calibrationItem(o: ReadinessObservation): ReadinessItem {
    return o.calibration ? item('passed') : item('pending', captureCopy.hintCalibrate);
  }

  function digitsItem(o: ReadinessObservation): ReadinessItem {
    if (!o.calibration) return item('pending');
    if (!o.calibration.score || !o.calibration.lines) {
      // The score decides who wins, so we have to be able to read it.
      return item('failed', captureCopy.hintDigitsMissing);
    }
    if (digitsPassed) return item('passed');
    const digits = o.reading?.digits;
    if (digits && digits.score !== null && digits.lines !== null) {
      digitsPassed = true;
      return item('passed');
    }
    return item('in-progress', captureCopy.hintDigitsWaiting);
  }

  function observeLines(o: ReadinessObservation): void {
    const lines = o.reading?.digits?.lines;
    if (lines == null || proofPassed) return;
    const coherent = o.reading?.board != null && o.reading.quality.readable;
    if (candidateLines === lines) {
      candidateCount += 1;
      candidateCoherent = candidateCoherent && coherent;
    } else {
      candidateLines = lines;
      candidateCount = 1;
      candidateCoherent = coherent;
    }
    if (candidateCount < LINE_PROOF_STABLE_READINGS) return;
    if (acceptedLines !== null && lines > acceptedLines) {
      const delta = lines - acceptedLines;
      if (delta <= MAX_CLEAR_LINES && candidateCoherent) proofPassed = true;
    }
    // The number went down or jumped, so this is another game. Start again from here.
    acceptedLines = lines;
  }

  function lineProofItem(digits: ReadinessItem): ReadinessItem {
    if (proofPassed) return item('passed');
    if (digits.status !== 'passed') return item('pending');
    return item('in-progress', captureCopy.hintLineProof);
  }

  function compute(o: ReadinessObservation): ReadinessSnapshot {
    const video = videoItem(o);
    const calibration = calibrationItem(o);
    const digits = digitsItem(o);
    observeLines(o);
    const lineProof = lineProofItem(digits);
    const ready =
      video.status === 'passed' &&
      calibration.status === 'passed' &&
      digits.status === 'passed' &&
      lineProof.status === 'passed';
    return { video, calibration, digits, lineProof, ready };
  }

  return {
    observe(o) {
      if (lastCalibration !== undefined && o.calibration !== lastCalibration) resetProof();
      lastCalibration = o.calibration;
      snapshot = compute(o);
      return snapshot;
    },
    status() {
      return snapshot;
    },
  };
}
