/**
 * Keeps the page still while you play by touch, so a thumb that misses a button doesn't scroll or
 * select text.
 */

import { useEffect, useSyncExternalStore } from 'react';

export type TouchLock = 'off' | 'steady' | 'full';

/** The level a player gets before choosing one. */
export const DEFAULT_TOUCH_LOCK: TouchLock = 'steady';

export const TOUCH_LOCK_LEVELS: readonly TouchLock[] = ['off', 'steady', 'full'];

const STORAGE_KEY = 'maxout:touch-lock';

function isTouchLock(value: unknown): value is TouchLock {
  return value === 'off' || value === 'steady' || value === 'full';
}

// For private windows, where nothing can be saved.
let memory: TouchLock = DEFAULT_TOUCH_LOCK;
const listeners = new Set<() => void>();

function getTouchLock(): TouchLock {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isTouchLock(value) ? value : memory;
  } catch {
    return memory;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setTouchLock(next: TouchLock): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    memory = next;
  }
  for (const listener of listeners) listener();
}

export function nextTouchLock(lock: TouchLock): TouchLock {
  return TOUCH_LOCK_LEVELS[(TOUCH_LOCK_LEVELS.indexOf(lock) + 1) % TOUCH_LOCK_LEVELS.length];
}

export function useTouchLock(): TouchLock {
  return useSyncExternalStore(subscribe, getTouchLock, () => DEFAULT_TOUCH_LOCK);
}

/** Lets go again when you leave the game, so menus scroll normally. */
export function useApplyTouchLock(): void {
  const lock = useTouchLock();
  useEffect(() => {
    if (lock === 'off') return;
    const root = document.documentElement;
    root.dataset.touchLock = lock;
    return () => {
      delete root.dataset.touchLock;
    };
  }, [lock]);
}
