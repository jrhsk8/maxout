/** Loads the saved calibration for Solo and Duels. */

import { useEffect, useMemo, useState } from 'react';

import { type FullCalibration, loadCalibration } from './calibration.js';
import type { VideoSource } from './useVideoSource.js';

export interface ConsoleDefault {
  /** The saved Console-view calibration, digit strips included; null if absent. */
  captureCal: FullCalibration | null;
  captureCalReady: boolean;
  consoleMode: boolean;
  /** Once they pick, we don't change it. */
  setConsoleMode: (on: boolean) => void;
}

export function useConsoleDefault(video: VideoSource): ConsoleDefault {
  const captureCal = useMemo(
    () => (typeof localStorage === 'undefined' ? null : loadCalibration(localStorage)),
    [],
  );
  const captureCalReady = Boolean(captureCal?.score && captureCal?.lines);

  // If they've set up a console before, reconnect it for them.
  const autoConnect = video.autoConnect;
  useEffect(() => {
    if (captureCalReady) void autoConnect();
  }, [captureCalReady, autoConnect]);

  const [consoleMode, setConsoleMode] = useState(false);

  return { captureCal, captureCalReady, consoleMode, setConsoleMode };
}
