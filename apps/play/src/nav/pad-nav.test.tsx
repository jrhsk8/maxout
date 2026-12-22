/** Checks controller UI navigation at the user-visible level. */
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { PadLike } from '../game/gamepad.js';
import {
  createNavDetector,
  type NavRect,
  pickNext,
  REPEAT_DELAY_MS,
  REPEAT_EVERY_MS,
} from './pad-nav.js';
import { applyNavAction } from './PadNav.js';

function pad(...pressed: number[]): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) }));
  return { buttons, axes: [0, 0] };
}

const A = 0;
const START = 9;
const DOWN = 13;

describe('nav detector (edges, repeat, arming)', () => {
  it('fires a direction on the press edge and repeats only after the delay', () => {
    const d = createNavDetector();
    d.poll(pad(), 0);

    expect(d.poll(pad(DOWN), 100)).toEqual(['down']);
    expect(d.poll(pad(DOWN), 100 + REPEAT_DELAY_MS - 50)).toEqual([]);
    expect(d.poll(pad(DOWN), 100 + REPEAT_DELAY_MS + 1)).toEqual(['down']);
    expect(d.poll(pad(DOWN), 100 + REPEAT_DELAY_MS + 10)).toEqual([]);
    expect(d.poll(pad(DOWN), 100 + REPEAT_DELAY_MS + REPEAT_EVERY_MS + 20)).toEqual(['down']);
    d.poll(pad(), 2000);
    expect(d.poll(pad(DOWN), 2100)).toEqual(['down']);
  });

  it('fires activate/start on edges only, and arm() swallows held buttons', () => {
    const d = createNavDetector();
    d.poll(pad(), 0);
    expect(d.poll(pad(A), 10)).toEqual(['activate']);
    expect(d.poll(pad(A), 20)).toEqual([]);

    // They're mashing A when the game ends. It has to be let go before it counts.
    d.arm();
    expect(d.poll(pad(A), 30)).toEqual([]);
    expect(d.poll(pad(A), 40)).toEqual([]);
    d.poll(pad(), 50);
    expect(d.poll(pad(A, START), 60)).toEqual(expect.arrayContaining(['activate', 'start']));
  });
});

describe('pickNext (spatial focus)', () => {
  const at = (left: number, top: number): NavRect => ({ left, top, width: 40, height: 20 });

  it('prefers the aligned neighbor over a nearer diagonal one', () => {
    const from = at(0, 0);
    const aligned = at(100, 0);
    const diagonal = at(60, 60);
    expect(pickNext([aligned, diagonal], from, 'right')).toBe(0);
  });

  it('returns -1 when nothing lies in the direction of travel', () => {
    expect(pickNext([at(0, 100)], at(0, 0), 'up')).toBe(-1);
  });
});

/** Places an element at a fixed rect so jsdom's zero-layout has geometry. */
function placeAt(el: HTMLElement, left: number, top: number): void {
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      width: 60,
      height: 24,
      right: left + 60,
      bottom: top + 24,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('applyNavAction (DOM focus cursor)', () => {
  afterEach(cleanup);

  it('moves real focus spatially, activates with A, and honors back/start shortcuts', () => {
    let clicked = '';
    render(
      <div>
        <button onClick={() => (clicked = 'one')}>One</button>
        <button onClick={() => (clicked = 'two')}>Two</button>
        <button data-pad-back onClick={() => (clicked = 'dismiss')}>
          Dismiss
        </button>
        <button data-pad-start onClick={() => (clicked = 'again')}>
          Play again
        </button>
      </div>,
    );
    placeAt(screen.getByText('One'), 0, 0);
    placeAt(screen.getByText('Two'), 0, 50);
    placeAt(screen.getByText('Dismiss'), 0, 100);
    placeAt(screen.getByText('Play again'), 100, 0);

    applyNavAction(document, 'down');
    expect(document.activeElement).toBe(screen.getByText('One'));
    expect(document.activeElement?.classList.contains('pad-focus')).toBe(true);

    applyNavAction(document, 'down');
    expect(document.activeElement).toBe(screen.getByText('Two'));

    applyNavAction(document, 'activate');
    expect(clicked).toBe('two');

    applyNavAction(document, 'back');
    expect(clicked).toBe('dismiss');
    applyNavAction(document, 'start');
    expect(clicked).toBe('again');
  });

  it('edits a focused select in place; the boundary press exits to navigation', () => {
    let value = '18';
    render(
      <div>
        <select
          aria-label="Start level"
          defaultValue="18"
          onChange={(e) => (value = e.target.value)}
        >
          <option value="18">18</option>
          <option value="19">19</option>
        </select>
        <button>Play</button>
      </div>,
    );
    const select = screen.getByLabelText('Start level') as HTMLSelectElement;
    placeAt(select, 0, 0);
    placeAt(screen.getByText('Play'), 100, 0);
    select.focus();

    applyNavAction(document, 'right');
    expect(value).toBe('19');
    expect(document.activeElement).toBe(select);
    applyNavAction(document, 'right');
    expect(value).toBe('19');
    expect(document.activeElement).toBe(screen.getByText('Play'));
  });
});
