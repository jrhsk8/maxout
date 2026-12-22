/** The verdict banner's super-killscreen cap note and its rematch surface. */

// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { duelCopy } from '../copy/duel.js';
import type { DuelSessionState, DuelVerdict } from './duel-session.js';
import { DuelVerdictBanner } from './DuelVerdict.js';

function uiWith(verdict: Partial<DuelVerdict>, ui: Record<string, unknown> = {}): DuelSessionState {
  return {
    verdict: {
      outcome: 'loss',
      voidReason: null,
      myScore: 620_000,
      opponentScore: 700_000,
      myScoreCapped: false,
      rating: null,
      ratingPending: false,
      recorded: true,
      ...verdict,
    },
    set: null,
    oppIsBot: false,
    botKey: null,
    opponent: { userId: 'opp', username: 'opp', rating: 1500 },
    rematchRequested: false,
    opponentWantsRematch: false,
    ...ui,
  } as unknown as DuelSessionState;
}

function renderBanner(ui: DuelSessionState, onHumanRematch: () => void = () => {}) {
  return render(
    <DuelVerdictBanner
      ui={ui}
      showResult
      revealDone
      onRematch={() => {}}
      onHumanRematch={onHumanRematch}
      onReset={() => {}}
    />,
  );
}

describe('the verdict banner cap note (owner ruling 2026-07-22)', () => {
  afterEach(cleanup);

  it('explains a capped console score in plain language', () => {
    renderBanner(uiWith({ myScoreCapped: true }));
    expect(screen.getByTestId('duel-score-capped').textContent).toBe(duelCopy.scoreCappedNote);
  });

  it('a casual match says casual, never the failed-rating copy', () => {
    renderBanner(uiWith({}, { match: { rated: false } }));
    expect(screen.getByTestId('duel-casual-note').textContent).toBe(duelCopy.casualNoRatingNote);
    expect(screen.queryByText(duelCopy.ratingUnavailable)).toBeNull();
  });

  it('shows nothing extra when the cap never bit', () => {
    renderBanner(uiWith({}));
    expect(screen.queryByTestId('duel-score-capped')).toBeNull();
  });
});

describe('the verdict rematch surface', () => {
  afterEach(cleanup);

  it('a human opponent gets a Rematch button that fires the human path', async () => {
    const onHumanRematch = vi.fn();
    renderBanner(uiWith({}, { match: { rated: true } }), onHumanRematch);
    await userEvent.click(screen.getByTestId('duel-human-rematch'));
    expect(onHumanRematch).toHaveBeenCalledOnce();
  });

  it("the opponent's rematch offer shows as a note with their username", () => {
    renderBanner(uiWith({}, { match: { rated: false }, opponentWantsRematch: true }));
    expect(screen.getByTestId('duel-rematch-offer').textContent).toBe(
      duelCopy.rematchOfferNote('opp'),
    );
  });

  it('no offer note before the opponent asks', () => {
    renderBanner(uiWith({}, { match: { rated: true } }));
    expect(screen.queryByTestId('duel-rematch-offer')).toBeNull();
  });
});
