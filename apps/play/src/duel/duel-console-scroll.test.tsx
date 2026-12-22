/** A console player's match screen reveals the opponent's board on its own. */

// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createBroadcastStats } from '../game/broadcast-stats.js';
import type { GameInput } from '../game/useGameInput.js';
import type { DuelSessionState } from './duel-session.js';
import { DuelMatchScreen } from './play-screens/DuelMatchScreen.js';

function uiWith(mySource: 'clone' | 'capture'): DuelSessionState {
  return {
    phase: 'playing',
    mySource,
    oppSource: 'clone',
    match: { matchId: 'm1', seed: 'ABC123', startLevel: 18, rated: true },
    opponent: { userId: 'opp', username: 'opp', rating: 1500, tags: [] },
    oppIsBot: false,
    verdict: null,
    set: null,
    me: null,
    opp: null,
    myCapture: { started: true, latest: null },
    oppCapture: null,
    revealReady: false,
    rematchRequested: false,
    opponentWantsRematch: false,
  } as unknown as DuelSessionState;
}

function renderMatch(ui: DuelSessionState) {
  const stats = createBroadcastStats().read();
  return render(
    <DuelMatchScreen
      ui={ui}
      username="me"
      tags={[]}
      myCountry={null}
      oppCountry={null}
      myAccent={null}
      oppAccent={null}
      showResult={false}
      revealDone={false}
      onRevealDone={() => {}}
      onRematch={() => {}}
      onHumanRematch={() => {}}
      onReset={() => {}}
      onSkipReveal={() => {}}
      onDeclareGameOver={() => {}}
      resumeSecsLeft={null}
      backgroundSecs={null}
      onDismissBackgroundNotice={() => {}}
      onscreenAvailable={false}
      onscreenVisible={false}
      onOnscreenToggle={() => {}}
      myClone={ui.mySource === 'clone'}
      myGameLive={false}
      input={{} as GameInput}
      meSnap={null}
      oppSnap={null}
      myCanvas={createRef()}
      oppCanvas={createRef()}
      myDiff={null}
      myStats={stats}
      oppStats={stats}
      myHearts={{ won: 0, of: 1 }}
      oppHearts={{ won: 0, of: 1 }}
      feedPanel={null}
    />,
  );
}

describe('the console match screen reveals the opponent board at GO', () => {
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
  });
  afterEach(cleanup);

  it('scrolls the opponent panel into view when a console player reaches the boards', () => {
    renderMatch(uiWith('capture'));
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0]!.classList.contains('nes-screen-mini')).toBe(true);
  });

  it('never scrolls for a clone player, whose own board must not move mid-game', () => {
    renderMatch(uiWith('clone'));
    expect(scrolled).toHaveLength(0);
  });
});
