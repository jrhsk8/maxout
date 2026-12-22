/** Reads the keyboard, controller and touch buttons for a live game. */

import { useEffect, useMemo, useRef } from 'react';

import { type GameBindings, keyButton } from './game-bindings.js';
import { readPads } from './gamepad.js';

export interface GameInput {
  read(): number;
  press(bit: number): void;
  release(bit: number): void;
  releaseAll(): void;
}

/** The window's position and outer size as one comparable string. */
function windowRect(): string {
  return `${window.screenX},${window.screenY},${window.outerWidth},${window.outerHeight}`;
}

/** Listens for the clone's controls under `bindings`. */
export function useGameInput(bindings: GameBindings): GameInput {
  const keyByteRef = useRef(0);
  // Kept apart from the keyboard, so letting go of a key doesn't let go of a touch button.
  const touchByteRef = useRef(0);
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const bit = keyButton(bindingsRef.current, e.key);
      if (bit) {
        keyByteRef.current |= bit;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const bit = keyButton(bindingsRef.current, e.key);
      if (bit) keyByteRef.current &= ~bit;
    };
    // If you switch windows we never hear you let go, so let go of everything.
    const blur = () => {
      keyByteRef.current = 0;
      touchByteRef.current = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // Dragging the window by its title bar has the same problem, and the browser doesn't tell us.
  // Watch for the window moving.
  const windowRectRef = useRef(windowRect());

  return useMemo(
    () => ({
      read: () => {
        const rect = windowRect();
        if (rect !== windowRectRef.current) {
          windowRectRef.current = rect;
          keyByteRef.current = 0;
        }
        return keyByteRef.current | touchByteRef.current | readPads(bindingsRef.current);
      },
      press: (bit: number) => {
        touchByteRef.current |= bit;
      },
      release: (bit: number) => {
        touchByteRef.current &= ~bit;
      },
      releaseAll: () => {
        touchByteRef.current = 0;
      },
    }),
    [],
  );
}
