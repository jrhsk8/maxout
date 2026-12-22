/**
 * The feedback view's keyboard-only loop: N (next-puzzle) advances, R (replay) restarts the
 * animation. Deliberately not Enter/Space (those stay confirm), so the piece-2 confirm keypress can
 * never bleed through into "next".
 */

import { useEffect } from 'react';

import { type KeyBindings, resolveAction } from '../board/index.js';

export interface UseFeedbackKeyboardOptions {
  bindings: KeyBindings;
  /** Called on the next-puzzle shortcut; omit (or leave undefined) to disable it. */
  onNext?: () => void;
  onReplay: () => void;
}

export function useFeedbackKeyboard({
  bindings,
  onNext,
  onReplay,
}: UseFeedbackKeyboardOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveAction(bindings, event.key);
      if (action === 'next-puzzle' && onNext) {
        event.preventDefault();
        onNext();
      } else if (action === 'replay') {
        event.preventDefault();
        onReplay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bindings, onNext, onReplay]);
}
