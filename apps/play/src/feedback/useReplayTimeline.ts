/** Runs the answer animation. */

import { useEffect, useMemo, useState } from 'react';

import {
  type ColorGrid,
  type ComboTable,
  type Grid,
  type Line,
  matchesLine,
  type Piece,
  resolveLineByOutcome,
} from '@trainer/core';

import { buildReplay, type Keyframe } from './replay.js';

export interface UseReplayTimelineOptions {
  board0: Grid;
  piece1: Piece;
  piece2: Piece;
  combos: ComboTable;
  selected: Line;
  baseColors?: ColorGrid;
  stepMs: number;
}

export interface ReplayTimeline {
  frame: Keyframe;
  replay(): void;
}

function selectedOutcomeKey(combos: ComboTable, selected: Line): string {
  if (selected[0].row !== undefined && selected[1].row !== undefined) return '';
  const entry = combos.entries.find((e) => matchesLine(e, selected));
  return entry?.boardKey ?? '';
}

export function useReplayTimeline({
  board0,
  piece1,
  piece2,
  combos,
  selected,
  baseColors,
  stepMs,
}: UseReplayTimelineOptions): ReplayTimeline {
  // Has to stay the same, or the replay starts over.
  const selectedKey = useMemo(() => selectedOutcomeKey(combos, selected), [combos, selected]);

  const timeline = useMemo<Keyframe[]>(() => {
    // Work out the row, so a tuck lands under the overhang and not on top of it.
    const resolved = selectedKey
      ? resolveLineByOutcome(board0, piece1, piece2, selected, selectedKey)
      : selected;
    // Plays even for people who've turned motion off, because it shows how the move is done.
    return buildReplay(board0, piece1, piece2, resolved, baseColors);
  }, [board0, piece1, piece2, selected, baseColors, selectedKey]);

  const [step, setStep] = useState(0);

  useEffect(() => setStep(0), [timeline]);

  useEffect(() => {
    if (step >= timeline.length - 1) return;
    const timer = setTimeout(() => setStep((s) => s + 1), stepMs);
    return () => clearTimeout(timer);
  }, [step, timeline.length, stepMs]);

  return {
    frame: timeline[Math.min(step, timeline.length - 1)],
    replay: () => setStep(0),
  };
}
