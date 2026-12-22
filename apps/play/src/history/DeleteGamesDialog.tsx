/** Asks before deleting games, and lists which ones. They can't be brought back. */

import { useEffect, useRef } from 'react';

import type { SoloGameRecord } from '@trainer/data';

import { historyCopy } from '../copy/history.js';
import { fmt } from '../tables/format.js';

/** How many games are named before the dialog switches to a count. */
const NAMED_LIMIT = 6;

export interface DeleteGamesDialogProps {
  games: readonly SoloGameRecord[];
  /** Both buttons turn off while it's deleting, so a double click can't delete twice. */
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteGamesDialog({ games, busy, onCancel, onConfirm }: DeleteGamesDialogProps) {
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const named = games.slice(0, NAMED_LIMIT);
  const count = games.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  return (
    <div className="delete-overlay" role="presentation" onClick={() => !busy && onCancel()}>
      <div
        className="delete-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={historyCopy.deleteHeading(count)}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{historyCopy.deleteHeading(count)}</h3>
        <ul className="delete-list">
          {named.map((g) => (
            <li key={g.id}>
              <span className="delete-score">{fmt(g.score)}</span>
              <span className="delete-meta">
                {historyCopy.deleteGameLine(
                  g.lines,
                  g.startLevel,
                  new Date(g.playedAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  }),
                )}
              </span>
            </li>
          ))}
          {count > named.length ? (
            <li className="delete-more">{historyCopy.deleteMore(count - named.length)}</li>
          ) : null}
        </ul>
        <p className="delete-warning">{historyCopy.deleteWarning(count)}</p>
        <div className="delete-actions">
          <button type="button" className="cta-ghost" disabled={busy} onClick={onCancel}>
            {historyCopy.deleteCancelButton}
          </button>
          <button
            type="button"
            className="danger-button"
            data-testid="delete-confirm"
            ref={confirmRef}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? historyCopy.opening : historyCopy.deleteConfirmButton(count)}
          </button>
        </div>
      </div>
    </div>
  );
}
