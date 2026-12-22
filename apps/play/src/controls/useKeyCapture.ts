/** Waits for the next key press when you're changing a control. Escape cancels. */

import { useEffect, useRef } from 'react';

export function useKeyCapture(
  active: boolean,
  onKey: (key: string, event: KeyboardEvent) => void,
  onCancel: () => void,
): void {
  // These change every render, so keep them in refs.
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      if (event.key === 'Escape') {
        onCancelRef.current();
        return;
      }
      onKeyRef.current(event.key, event);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
