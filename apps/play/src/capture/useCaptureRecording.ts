/** Records a console session to a file for tracking down bad reads. */

import { useEffect, useRef, useState } from 'react';

import type { FullCalibration } from './calibration.js';
import { type CaptureRecorder, createCaptureRecorder, encodeRecording } from './capture-record.js';
import type { VideoSource } from './useVideoSource.js';

/** Recording cap: ~60s at 60fps. Sparse frames are ~18KB each (~65MB total). */
const MAX_RECORD_FRAMES = 3600;

export interface CaptureRecordingControls {
  recording: boolean;
  recFrames: number;
  startRecording(): void;
  stopRecording(): void;
  downloadRecording(): void;
}

export function useCaptureRecording(
  source: VideoSource,
  calibration: FullCalibration | null,
): CaptureRecordingControls {
  const [recording, setRecording] = useState(false);
  const [recFrames, setRecFrames] = useState(0);
  const recorderRef = useRef<CaptureRecorder | null>(null);
  const stopRecRef = useRef<(() => void) | null>(null);

  const startRecording = () => {
    if (!calibration || recording) return;
    const recorder = createCaptureRecorder(calibration);
    recorderRef.current = recorder;
    setRecFrames(0);
    setRecording(true);
    stopRecRef.current = source.onFrame((frame, t) => {
      const rec = recorderRef.current;
      if (!rec) return;
      if (rec.frameCount() >= MAX_RECORD_FRAMES) {
        stopRecRef.current?.();
        stopRecRef.current = null;
        setRecFrames(rec.frameCount());
        setRecording(false);
        return;
      }
      rec.observe(frame, t);
    });
  };

  const stopRecording = () => {
    stopRecRef.current?.();
    stopRecRef.current = null;
    setRecording(false);
    setRecFrames(recorderRef.current?.frameCount() ?? 0);
  };

  const downloadRecording = () => {
    const rec = recorderRef.current?.recording();
    if (!rec || rec.frames.length === 0) return;
    const blob = new Blob([encodeRecording(rec)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `capture-recording-${rec.frames.length}f.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Updates the count now and then, not on every frame.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecFrames(recorderRef.current?.frameCount() ?? 0), 300);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => () => stopRecRef.current?.(), []);

  // If the video stops, save what we have.
  useEffect(() => {
    if (recording && !source.active) stopRecording();
  }, [recording, source.active]);

  return { recording, recFrames, startRecording, stopRecording, downloadRecording };
}
