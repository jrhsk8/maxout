/** The click to calibrate, and dragging the regions by hand if that fails. */

import { type RefObject, useEffect, useRef, useState } from 'react';

import { autoCalibrate, type AutoCalibrateOutcome } from './autocal.js';
import { type FullCalibration, saveCalibration } from './calibration.js';
import { DEFAULT_THRESHOLD, type Region } from './ocr.js';
import type { VideoSource } from './useVideoSource.js';

/** Which region a manual drag calibrates, the advanced fallback's target. */
export type CalibrationTarget = 'board' | 'next' | 'score' | 'lines';

/** A region's on-screen box as CSS percentages of the preview. */
export interface RegionPercent {
  left: string;
  top: string;
  width: string;
  height: string;
}

export interface CalibrationOverlay {
  overlayRef: RefObject<HTMLDivElement | null>;
  frameSizeRef: RefObject<{ w: number; h: number } | null>;
  autoArmed: boolean;
  setAutoArmed: (armed: boolean) => void;
  lastOutcome: AutoCalibrateOutcome | null;
  setLastOutcome: (outcome: AutoCalibrateOutcome | null) => void;
  calibrating: CalibrationTarget | null;
  setCalibrating: (target: CalibrationTarget | null) => void;
  dragRegion: Region | null;
  /** The frame's current pixel size, for sizing the preview's overlay boxes. */
  size: { w: number; h: number } | null;
  pct(region: Region): RegionPercent | undefined;
  onAutoClick(e: React.MouseEvent): void;
  onMouseDown(e: React.MouseEvent): void;
  onMouseMove(e: React.MouseEvent): void;
  onMouseUp(): void;
}

export function useCalibrationOverlay(
  source: VideoSource,
  calibration: FullCalibration | null,
  setCalibration: (calibration: FullCalibration) => void,
): CalibrationOverlay {
  const [autoArmed, setAutoArmed] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<AutoCalibrateOutcome | null>(null);
  const [calibrating, setCalibrating] = useState<CalibrationTarget | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragRegion, setDragRegion] = useState<Region | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const frameSizeRef = useRef<{ w: number; h: number } | null>(null);
  const dragConsumedRef = useRef(false);

  // If nothing is set up yet, go straight to asking for a click.
  useEffect(() => {
    if (source.active && !calibration) setAutoArmed(true);
    if (!source.active) setLastOutcome(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.active]);

  const videoIntrinsicSize = (): { w: number; h: number } | null => {
    const video = source.videoRef.current;
    return video && video.videoWidth > 0 ? { w: video.videoWidth, h: video.videoHeight } : null;
  };

  const toFramePoint = (e: React.MouseEvent): { x: number; y: number } | null => {
    const overlay = overlayRef.current;
    const size = frameSizeRef.current ?? videoIntrinsicSize();
    if (!overlay || !size) return null;
    const rect = overlay.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * size.w,
      y: ((e.clientY - rect.top) / rect.height) * size.h,
    };
  };

  const onAutoClick = (e: React.MouseEvent) => {
    if (dragConsumedRef.current) {
      dragConsumedRef.current = false;
      return;
    }
    if (!autoArmed || calibrating) return;
    const point = toFramePoint(e);
    const frame = source.readFrame();
    if (!point || !frame) return;
    frameSizeRef.current = { w: frame.width, h: frame.height };
    const outcome = autoCalibrate(frame, point);
    setLastOutcome(outcome);
    if (outcome.ok) {
      setCalibration(outcome.calibration);
      if (typeof localStorage !== 'undefined') saveCalibration(localStorage, outcome.calibration);
      setAutoArmed(false);
    }
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (!calibrating) return;
    const p = toFramePoint(e);
    if (p) setDragStart(p);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!calibrating || !dragStart) return;
    const p = toFramePoint(e);
    if (!p) return;
    setDragRegion({
      x: Math.min(dragStart.x, p.x),
      y: Math.min(dragStart.y, p.y),
      w: Math.abs(p.x - dragStart.x),
      h: Math.abs(p.y - dragStart.y),
    });
  };

  const onMouseUp = () => {
    if (!calibrating) return;
    dragConsumedRef.current = true;
    if (!dragRegion || dragRegion.w < 4 || dragRegion.h < 4) {
      setDragStart(null);
      setDragRegion(null);
      return;
    }
    const next: FullCalibration = {
      board: calibration?.board ?? dragRegion,
      next: calibration?.next ?? dragRegion,
      threshold: calibration?.threshold ?? DEFAULT_THRESHOLD,
      score: calibration?.score,
      lines: calibration?.lines,
      [calibrating]: dragRegion,
    };
    setCalibration(next);
    if (typeof localStorage !== 'undefined') saveCalibration(localStorage, next);
    setCalibrating(null);
    setDragStart(null);
    setDragRegion(null);
  };

  const size = frameSizeRef.current ?? videoIntrinsicSize();
  const pct = (region: Region): RegionPercent | undefined =>
    size
      ? {
          left: `${(region.x / size.w) * 100}%`,
          top: `${(region.y / size.h) * 100}%`,
          width: `${(region.w / size.w) * 100}%`,
          height: `${(region.h / size.h) * 100}%`,
        }
      : undefined;

  return {
    overlayRef,
    frameSizeRef,
    autoArmed,
    setAutoArmed,
    lastOutcome,
    setLastOutcome,
    calibrating,
    setCalibrating,
    dragRegion,
    size,
    pct,
    onAutoClick,
    onMouseDown,
    onMouseMove,
    onMouseUp,
  };
}
