/**
 * Checks `HzDisplay`'s render states: a null readout shows the Gym-style rest state, nibble cells
 * past 9 render as the letters A-F, and the held-button row lights only the buttons the readout
 * reports held.
 */
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { HzReadout } from './hz-model.js';
import { HzDisplay } from './HzDisplay.js';

afterEach(() => cleanup());

/** A full HzReadout with every field defaulted, so a test only overrides what it checks. */
function readout(overrides: Partial<HzReadout> = {}): HzReadout {
  return {
    hz: null,
    tap: 0,
    dly: null,
    dir: null,
    held: {
      left: false,
      right: false,
      down: false,
      up: false,
      a: false,
      b: false,
      start: false,
      select: false,
    },
    ...overrides,
  };
}

describe('HzDisplay', () => {
  it('renders the Gym rest state when the readout is null', () => {
    render(<HzDisplay readout={null} />);
    expect(screen.getByTestId('hz-display-hz').textContent).toBe('00.00');
    expect(screen.getByTestId('hz-display-tap').textContent).toBe('0');
    expect(screen.getByTestId('hz-display-dly').textContent).toBe('');
    expect(screen.getByTestId('hz-display-dir').textContent).toBe('');
  });

  it('formats the hz readout as two whole digits and two decimals', () => {
    render(<HzDisplay readout={readout({ hz: 9.5 })} />);
    expect(screen.getByTestId('hz-display-hz').textContent).toBe('09.50');
  });

  it('renders TAP 10-15 as the letters A-F', () => {
    render(<HzDisplay readout={readout({ tap: 10 })} />);
    expect(screen.getByTestId('hz-display-tap').textContent).toBe('A');
    cleanup();
    render(<HzDisplay readout={readout({ tap: 15 })} />);
    expect(screen.getByTestId('hz-display-tap').textContent).toBe('F');
  });

  it('renders a negative DLY with a minus sign and a lettered nibble', () => {
    render(<HzDisplay readout={readout({ dly: -12 })} />);
    expect(screen.getByTestId('hz-display-dly').textContent).toBe('-C');
  });

  it('renders a positive single-digit DLY plainly', () => {
    render(<HzDisplay readout={readout({ dly: 4 })} />);
    expect(screen.getByTestId('hz-display-dly').textContent).toBe('4');
  });

  it('renders the DIR arrow for the latched direction', () => {
    render(<HzDisplay readout={readout({ dir: 'left' })} />);
    expect(screen.getByTestId('hz-display-dir').textContent).toBe('←');
    cleanup();
    render(<HzDisplay readout={readout({ dir: 'right' })} />);
    expect(screen.getByTestId('hz-display-dir').textContent).toBe('→');
  });

  it('lights only the held buttons the readout reports', () => {
    render(
      <HzDisplay
        readout={readout({
          held: {
            left: true,
            right: false,
            down: false,
            up: false,
            a: true,
            b: false,
            start: false,
            select: false,
          },
        })}
      />,
    );
    const held = screen.getByTestId('hz-display-held');
    const buttons = held.querySelectorAll('.hz-display-btn');
    expect(buttons[0].className).toContain('is-lit');
    expect(buttons[1].className).not.toContain('is-lit'); // right not held
    expect(buttons[5].className).toContain('is-lit');
    expect(buttons[4].className).not.toContain('is-lit'); // B not held
  });
});
