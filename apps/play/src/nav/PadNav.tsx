/** Lets you get around the site with a controller. */

import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';

import { connectedPads } from '../game/gamepad.js';
import { createNavDetector, type NavAction, pickNext } from './pad-nav.js';

interface PadNavContextValue {
  suspend(): () => void;
}

const PadNavContext = createContext<PadNavContextValue | null>(null);

export function usePadNavSuspend(active: boolean): void {
  const ctx = useContext(PadNavContext);
  useEffect(() => {
    if (!ctx || !active) return;
    return ctx.suspend();
  }, [ctx, active]);
}

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function isVisible(el: HTMLElement): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if ((el as HTMLButtonElement).disabled) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function candidates(doc: Document): HTMLElement[] {
  return [...doc.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isVisible);
}

/** B always does this. */
function handleBack(doc: Document): void {
  const back = candidates(doc).find((el) => el.hasAttribute('data-pad-back'));
  back?.click();
}

/** Start always does this. */
function handleStart(doc: Document): void {
  const start = candidates(doc).find((el) => el.hasAttribute('data-pad-start'));
  start?.click();
}

function handleActivate(active: HTMLElement | null): void {
  active?.click();
}

/** A controller can't open a dropdown, so left and right change it. */
function handleSelectEdit(active: HTMLElement | null, action: NavAction): boolean {
  if (!(active instanceof HTMLSelectElement) || (action !== 'left' && action !== 'right')) {
    return false;
  }
  const next = active.selectedIndex + (action === 'right' ? 1 : -1);
  if (next < 0 || next >= active.options.length) return false;
  active.selectedIndex = next;
  active.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** If nothing is picked yet, start at the top left. */
function handleSpatialMove(
  doc: Document,
  active: HTMLElement | null,
  action: 'up' | 'down' | 'left' | 'right',
): void {
  const list = candidates(doc);
  if (list.length === 0) return;
  let target: HTMLElement | null = null;
  if (!active || !list.includes(active)) {
    target = [...list].sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return Math.round(ra.top / 24) - Math.round(rb.top / 24) || ra.left - rb.left;
    })[0];
  } else {
    const rects = list.map((el) => el.getBoundingClientRect());
    const idx = pickNext(rects, active.getBoundingClientRect(), action);
    if (idx >= 0) target = list[idx];
  }
  if (target && target !== active) {
    target.focus({ preventScroll: false });
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    markPadFocus(doc, target);
  }
}

export function applyNavAction(doc: Document, action: NavAction): void {
  const active = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;

  if (action === 'back') return handleBack(doc);
  if (action === 'start') return handleStart(doc);
  if (action === 'activate') return handleActivate(active);
  if (handleSelectEdit(active, action)) return;
  handleSpatialMove(doc, active, action);
}

function markPadFocus(doc: Document, el: HTMLElement): void {
  doc.querySelectorAll('.pad-focus').forEach((prev) => prev.classList.remove('pad-focus'));
  el.classList.add('pad-focus');
}

export interface PadNavProviderProps {
  children: ReactNode;
}

export function PadNavProvider({ children }: PadNavProviderProps) {
  const suspensions = useRef(0);
  const detector = useMemo(() => createNavDetector(), []);

  const value = useMemo<PadNavContextValue>(
    () => ({
      suspend() {
        suspensions.current += 1;
        return () => {
          suspensions.current -= 1;
          if (suspensions.current === 0) detector.arm();
        };
      },
    }),
    [detector],
  );

  useEffect(() => {
    let raf = 0;
    const loop = (nowMs: number) => {
      raf = requestAnimationFrame(loop);
      if (suspensions.current > 0) return;
      const pad = connectedPads()[0] ?? null;
      for (const action of detector.poll(pad, nowMs)) {
        applyNavAction(document, action);
      }
    };
    raf = requestAnimationFrame(loop);
    // Hide the ring when they use the mouse or keyboard.
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && !target.classList.contains('pad-focus')) {
        document
          .querySelectorAll('.pad-focus')
          .forEach((prev) => prev.classList.remove('pad-focus'));
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [detector]);

  return <PadNavContext.Provider value={value}>{children}</PadNavContext.Provider>;
}
