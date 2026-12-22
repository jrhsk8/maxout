/** The puzzle's number and share button. */

import { useState } from 'react';

import { playCopy } from '../copy/play.js';
import { puzzleShareUrl } from '../share.js';

export interface PuzzleTitleProps {
  number: number | null;
}

export function PuzzleTitle({ number }: PuzzleTitleProps) {
  const [copied, setCopied] = useState(false);
  if (number === null) return null;

  const onShare = async () => {
    try {
      await navigator.clipboard?.writeText(puzzleShareUrl(number));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // If copying fails, the link is still in the address bar.
    }
  };

  return (
    <div className="puzzle-title" data-testid="puzzle-title">
      <span className="puzzle-title-label">{playCopy.puzzleNumber(number)}</span>
      <button
        type="button"
        className="puzzle-share"
        onClick={() => void onShare()}
        aria-label={playCopy.shareLinkLabel(number)}
      >
        {copied ? playCopy.copied : playCopy.share}
      </button>
    </div>
  );
}
