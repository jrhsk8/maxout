/** The site's animations. */

import {
  animate,
  AnimatePresence,
  domAnimation,
  LazyMotion,
  m,
  MotionConfig,
  MotionGlobalConfig,
  type Transition,
  useReducedMotion,
  type Variants,
} from 'framer-motion';
import { type ReactNode, useEffect, useRef, useState } from 'react';

export { m, AnimatePresence, useReducedMotion };

export interface MotionProviderProps {
  children: ReactNode;
}

export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

export const springSnap: Transition = { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 };

export const springSoft: Transition = { type: 'spring', stiffness: 260, damping: 30 };

export const springPop: Transition = { type: 'spring', stiffness: 500, damping: 22, mass: 0.8 };

export const easeQuint: Transition = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };

export const fadeRise: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0 },
};

export const staggerParent: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};

export const listItem: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: springSoft },
};

/** Only fades, for rows that already move in the CSS. */
export const fadeItem: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: easeQuint },
};

/** Use it with `mode="wait"`, so there's never two pages at once. */
export const viewTransition: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } },
};

export interface CountUpProps {
  value: number;
  format?: (n: number) => string;
  durationMs?: number;
}

export function CountUp({ value, format, durationMs = 550 }: CountUpProps) {
  const reduce = useReducedMotion();
  const snap = Boolean(reduce) || MotionGlobalConfig.skipAnimations;
  const render = (n: number) => (format ? format(n) : String(Math.round(n)));
  const from = useRef(snap ? value : 0);
  const [text, setText] = useState(() => render(from.current));
  useEffect(() => {
    if (snap) {
      from.current = value;
      setText(render(value));
      return;
    }
    const controls = animate(from.current, value, {
      duration: durationMs / 1000,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (n) => setText(render(n)),
    });
    from.current = value;
    return () => controls.stop();
    // Roll only when the target changes; `from` is a ref, not a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render is captured once by design; this effect drives the rAF loop and must not restart when the draw closure identity changes.
  }, [value, snap, durationMs]);
  return <>{text}</>;
}
