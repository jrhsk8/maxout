/** The page a shared solo game link opens. */

import { lazy, Suspense, useEffect, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';
import type { DataAccess } from '@trainer/data';
import type { NesRegion } from '@trainer/game';

import { analysisCopy } from '../copy/analysis.js';
import { notFoundCopy } from '../copy/nav.js';
import { saveCoachNote } from '../home/coach-notes.js';
import { GuardPage } from '../nav/GuardPage.js';
import { type AnalysisTarget, soloAnalysisTarget } from './analysis-target.js';

const AnalysisView = lazy(() =>
  import('../analysis/AnalysisView.js').then((m) => ({ default: m.AnalysisView })),
);

export type SharedGameDb = Pick<DataAccess, 'getSoloGame' | 'getSoloGameLog' | 'getUsernames'>;

export interface SharedGameViewProps {
  db: SharedGameDb;
  gameId: string;
  piece?: number;
  viewerId: string;
  onHome: () => void;
  onPracticeSeed?: (seed: string, startLevel: number, region?: NesRegion) => void;
  /** Opens Drill pre-filtered to a coaching habit's tag family. */
  onFocusTags?: (tags: PuzzleTag[]) => void;
  isPro?: boolean;
  onSeePro?: () => void;
}

type SharedGameState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'note'; note: string }
  | { kind: 'ready'; target: AnalysisTarget; ownerId: string };

/** Resolves a /game/ID address to the Analysis view of that game's replay. */
export function SharedGameView({
  db,
  gameId,
  piece,
  viewerId,
  onHome,
  onPracticeSeed,
  onFocusTags,
  isPro = false,
  onSeePro,
}: SharedGameViewProps) {
  const [state, setState] = useState<SharedGameState>({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    setState({ kind: 'loading' });
    void (async () => {
      const game = await db.getSoloGame(gameId);
      if (!alive) return;
      if (!game) {
        setState({ kind: 'missing' });
        return;
      }
      // Show whose game it is, if they have a username.
      const usernames = await db.getUsernames([game.userId]);
      const result = await soloAnalysisTarget(db.getSoloGameLog, game);
      if (!alive) return;
      if ('note' in result) {
        setState({ kind: 'note', note: result.note });
        return;
      }
      setState({
        kind: 'ready',
        ownerId: game.userId,
        target: {
          ...result.target,
          label: analysisCopy.sharedGameLabel(
            usernames.get(game.userId) ?? null,
            result.target.label,
          ),
        },
      });
    })().catch(() => {
      if (alive) setState({ kind: 'missing' });
    });
    return () => {
      alive = false;
    };
  }, [db, gameId]);

  if (state.kind === 'loading') {
    return <p>{analysisCopy.loadingSharedGame}</p>;
  }
  if (state.kind === 'missing') {
    return <GuardPage copy={notFoundCopy} onHome={onHome} testId="view-game-not-found" />;
  }
  if (state.kind === 'note') {
    return (
      <div data-testid="view-game-note">
        <p>{state.note}</p>
        <button type="button" onClick={onHome}>
          {analysisCopy.backPlainButton}
        </button>
      </div>
    );
  }
  return (
    <div data-testid="view-shared-game">
      <Suspense fallback={<p>{analysisCopy.loadingSharedGame}</p>}>
        <AnalysisView
          label={state.target.label}
          options={state.target.options}
          inputs={state.target.inputs}
          placements={state.target.placements}
          startLevel={state.target.startLevel}
          replay={state.target.replay}
          pal={state.target.pal}
          onPracticeSeed={onPracticeSeed}
          onFocusTags={onFocusTags}
          isPro={isPro}
          onSeePro={onSeePro}
          initialPiece={piece}
          onCoachRead={(rec, example) => {
            if (state.ownerId === viewerId) {
              saveCoachNote(localStorage, viewerId, gameId, { rec, piece: example });
            }
          }}
          onClose={onHome}
        />
      </Suspense>
    </div>
  );
}
