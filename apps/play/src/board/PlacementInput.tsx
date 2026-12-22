/** Lets you move a piece anywhere it can really go in a puzzle, and confirm it. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type ColorGrid, type Grid, type Piece, type Placement } from '@trainer/core';

import { playCopy } from '../copy/play.js';
import { usePrefs } from '../prefs/index.js';
import { Board } from './Board.js';
import { resolveAction } from './keybindings.js';
import { createMoveEngine, type MoveEngine } from './move-engine.js';
import { isTypingTarget } from './typing-target.js';
import { useHoldToSnap } from './useHoldToSnap.js';

export interface PlacementInputProps {
  board: Grid;
  colorGrid?: ColorGrid;
  piece: Piece;
  /** Called with the confirmed resting placement once the player locks it in. */
  onConfirm: (placement: Placement) => void;
  /** Optional label shown above the board (e.g. "Piece 1 of 2"). */
  label?: string;
}

export function PlacementInput({ board, colorGrid, piece, onConfirm, label }: PlacementInputProps) {
  const { bindings } = usePrefs();
  const [, forceRender] = useState(0);
  const engineRef = useRef<MoveEngine | null>(null);

  const engine = useMemo(() => {
    const e = createMoveEngine(board, piece, () => forceRender((n) => n + 1));
    engineRef.current = e;
    return e;
  }, [board, piece]);

  useEffect(() => {
    engine.reset();
  }, [engine]);

  const s = engine.state();

  const boardSurfaceRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const dragToClientX = useCallback(
    (clientX: number) => {
      const gridEl = boardSurfaceRef.current?.querySelector('.board');
      if (!gridEl) return;
      const rect = gridEl.getBoundingClientRect();
      if (rect.width === 0) return;
      engine.dragToClientFraction((clientX - rect.left) / rect.width);
    },
    [engine],
  );

  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      dragToClientX(event.clientX);
    },
    [dragToClientX],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      if (!dragging.current) return;
      dragToClientX(event.clientX);
    },
    [dragToClientX],
  );

  const endDrag = useCallback((event: React.PointerEvent) => {
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }, []);

  // A tap goes down one row. Holding drops it all the way.
  const { begin: beginSoftDrop, end: endSoftDrop } = useHoldToSnap(engine);

  const confirm = useCallback(() => {
    const result = engine.confirm();
    if (result) onConfirm(result);
  }, [engine, onConfirm]);

  // The keys work wherever you last clicked, and the board doesn't need focus. Focusing it drew a
  // ring around it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const action = resolveAction(bindings, event.key);
      if (!action) return;
      event.preventDefault();
      switch (action) {
        case 'move-left':
          engine.moveLeft();
          break;
        case 'move-right':
          engine.moveRight();
          break;
        case 'rotate-cw':
          engine.rotateCw();
          break;
        case 'rotate-ccw':
          engine.rotateCcw();
          break;
        case 'soft-drop':
          if (!event.repeat) beginSoftDrop();
          break;
        case 'move-up':
          engine.raise();
          break;
        case 'confirm':
          confirm();
          break;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (resolveAction(bindings, event.key) === 'soft-drop') endSoftDrop();
    };
    // If you switch windows we never hear you let go, so stop here.
    const onBlur = () => endSoftDrop();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [bindings, engine, confirm, beginSoftDrop, endSoftDrop]);

  const canRaise = s.row > 0;
  const canDrop = !s.resting;

  return (
    <div
      className="placement-input"
      aria-label={playCopy.placementInputLabel}
      data-rotation={s.rotation}
      data-col={s.col}
      data-row={s.row}
      data-resting={s.resting}
    >
      {label ? <p className="placement-label">{label}</p> : null}
      <div
        ref={boardSurfaceRef}
        className="placement-board-surface"
        aria-label={playCopy.boardDragSurfaceLabel}
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <Board
          grid={board}
          colorGrid={colorGrid}
          outlineCells={s.outlineCells}
          outlinePiece={piece}
          outlineResting={s.resting}
        />
      </div>
      <div className="placement-controls" role="group" aria-label={playCopy.placementControlsLabel}>
        <button type="button" onClick={() => engine.moveLeft()} aria-label={playCopy.moveLeft}>
          &#9664;
        </button>
        {/* An O can't rotate, so the button drops it instead. */}
        <button type="button" onClick={() => engine.rotateCcw()} aria-label={playCopy.rotateCcw}>
          &#8634;
        </button>
        <button type="button" onClick={() => engine.rotateCw()} aria-label={playCopy.rotateCw}>
          &#8635;
        </button>
        <button type="button" onClick={() => engine.moveRight()} aria-label={playCopy.moveRight}>
          &#9654;
        </button>
        <button
          type="button"
          onClick={() => engine.raise()}
          aria-label={playCopy.moveUp}
          disabled={!canRaise}
        >
          &#9650;
        </button>
        <button
          type="button"
          onPointerDown={beginSoftDrop}
          onPointerUp={endSoftDrop}
          onPointerLeave={endSoftDrop}
          onPointerCancel={endSoftDrop}
          aria-label={playCopy.softDrop}
          disabled={!canDrop}
        >
          &#9660;
        </button>
        <button
          type="button"
          onClick={confirm}
          aria-label={playCopy.confirmPlacement}
          disabled={!s.resting}
        >
          {playCopy.confirm}
        </button>
      </div>
    </div>
  );
}
