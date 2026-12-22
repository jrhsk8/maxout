/** On-screen buttons for phones. */

import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';

import { controlsCopy } from '../copy/controls.js';
import { soloCopy } from '../copy/solo.js';
import { ACTION_BUTTON, type GameAction } from './game-bindings.js';
import {
  nextTouchLock,
  setTouchLock,
  type TouchLock,
  useApplyTouchLock,
  useTouchLock,
} from './touch-lock.js';
import type { GameInput } from './useGameInput.js';

export type TouchInput = Pick<GameInput, 'press' | 'release'> & {
  /** Release every held touch button; called on unmount so nothing sticks. */
  releaseAll?: () => void;
};

interface ButtonSpec {
  action: GameAction;
  glyph: string;
  label: string;
}

// Left and right on the left, B and A on the right, like a controller.
const MOVE_BUTTONS: ButtonSpec[] = [
  { action: 'left', glyph: '◀', label: soloCopy.touchMoveLeftLabel },
  { action: 'right', glyph: '▶', label: soloCopy.touchMoveRightLabel },
];
const ROTATE_BUTTONS: ButtonSpec[] = [
  { action: 'b', glyph: '↺', label: soloCopy.touchRotateCcwLabel },
  { action: 'a', glyph: '↻', label: soloCopy.touchRotateCwLabel },
];

export interface TouchControlsProps {
  input: TouchInput;
}

export function TouchControls({ input }: TouchControlsProps) {
  // Only for how the buttons look. The game reads `input`.
  const [held, setHeld] = useState(0);
  useApplyTouchLock();

  const hold = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, bit: number) => {
      // Or the page scrolls and selects text while you play.
      event.preventDefault();
      input.press(bit);
      setHeld((h) => h | bit);
    },
    [input],
  );
  const release = useCallback(
    (bit: number) => {
      input.release(bit);
      setHeld((h) => h & ~bit);
    },
    [input],
  );

  // Let go of everything if the game ends with a finger still down.
  useEffect(() => () => input.releaseAll?.(), [input]);

  const renderButton = ({ action, glyph, label }: ButtonSpec) => {
    const bit = ACTION_BUTTON[action];
    const isHeld = (held & bit) !== 0;
    return (
      <button
        key={action}
        type="button"
        className={isHeld ? 'touch-btn is-held' : 'touch-btn'}
        data-action={action}
        aria-label={label}
        aria-pressed={isHeld}
        onPointerDown={(e) => hold(e, bit)}
        onPointerUp={() => release(bit)}
        onPointerLeave={() => release(bit)}
        onPointerCancel={() => release(bit)}
        // Holding a button opens a menu on some phones.
        onContextMenu={(e) => e.preventDefault()}
      >
        <span aria-hidden="true">{glyph}</span>
      </button>
    );
  };

  return (
    <div className="touch-controls" role="group" aria-label={soloCopy.touchControlsGroupLabel}>
      <div className="touch-cluster touch-move">{MOVE_BUTTONS.map(renderButton)}</div>
      <div className="touch-cluster touch-rotate">{ROTATE_BUTTONS.map(renderButton)}</div>
    </div>
  );
}

export interface OnscreenControlsToggleProps {
  visible: boolean;
  onToggle: () => void;
}

export function OnscreenControlsToggle({ visible, onToggle }: OnscreenControlsToggleProps) {
  return (
    <button
      type="button"
      className={visible ? 'touch-toggle is-on' : 'touch-toggle'}
      aria-pressed={visible}
      aria-label={visible ? soloCopy.hideOnscreenControlsLabel : soloCopy.showOnscreenControlsLabel}
      onClick={onToggle}
    >
      <span className="touch-toggle-glyph" aria-hidden="true">
        🎮
      </span>
      <span className="touch-toggle-label">
        {visible ? soloCopy.onscreenChipLabel : soloCopy.controllerChipLabel}
      </span>
    </button>
  );
}

const LOCK_CHIP_LABEL: Record<TouchLock, string> = {
  off: controlsCopy.touchLockChipOff,
  steady: controlsCopy.touchLockChipSteady,
  full: controlsCopy.touchLockChipFull,
};

const LOCK_LEVEL_NAME: Record<TouchLock, string> = {
  off: controlsCopy.touchLockOffTitle,
  steady: controlsCopy.touchLockSteadyTitle,
  full: controlsCopy.touchLockFullTitle,
};

export function TouchLockToggle() {
  const lock = useTouchLock();
  const next = nextTouchLock(lock);
  return (
    <button
      type="button"
      className={lock === 'off' ? 'touch-toggle' : 'touch-toggle is-on'}
      data-testid="touch-lock-chip"
      aria-label={controlsCopy.touchLockChipAria(LOCK_LEVEL_NAME[lock], LOCK_LEVEL_NAME[next])}
      onClick={() => setTouchLock(next)}
    >
      <span className="touch-toggle-label">{LOCK_CHIP_LABEL[lock]}</span>
    </button>
  );
}
