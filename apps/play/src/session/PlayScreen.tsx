/** The puzzle layout. The board stays put and only the sides change. */

import type { ReactNode, Ref } from 'react';

import { playCopy } from '../copy/play.js';

export interface PlayScreenProps {
  /** The order doesn't matter. puzzle.css puts each one in its place. */
  children: ReactNode;
  /** The grid's root element, for callers that scroll the screen into view. */
  screenRef?: Ref<HTMLDivElement>;
}

export function PlayScreen({ children, screenRef }: PlayScreenProps) {
  return (
    <div ref={screenRef} className="play-screen" aria-label={playCopy.playScreenLabel}>
      {children}
    </div>
  );
}
