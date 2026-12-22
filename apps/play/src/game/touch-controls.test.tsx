/**
 * Checks the on-screen buttons: each holds its NES bit while pressed and clears it on release, so a
 * held button drives the engine's DAS like a held key.
 */

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BUTTON } from '@trainer/game';

import { TouchControls } from './TouchControls.js';

afterEach(cleanup);

// The test browser doesn't have touch events.
const ptr = (type: string) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });

describe('TouchControls', () => {
  it('holds a bit on pointer down and releases it on pointer up', () => {
    const press = vi.fn();
    const release = vi.fn();
    render(<TouchControls input={{ press, release }} />);
    const left = screen.getByLabelText('Move left');

    fireEvent(left, ptr('pointerdown'));
    expect(press).toHaveBeenCalledWith(BUTTON.LEFT);
    expect(left.getAttribute('aria-pressed')).toBe('true');

    fireEvent(left, ptr('pointerup'));
    expect(release).toHaveBeenCalledWith(BUTTON.LEFT);
    expect(left.getAttribute('aria-pressed')).toBe('false');
  });

  it('releases the bit when the pointer is cancelled', () => {
    const press = vi.fn();
    const release = vi.fn();
    render(<TouchControls input={{ press, release }} />);
    const right = screen.getByLabelText('Move right');
    fireEvent(right, ptr('pointerdown'));
    fireEvent(right, ptr('pointercancel'));
    expect(release).toHaveBeenCalledWith(BUTTON.RIGHT);
  });

  it('offers exactly four buttons and no soft drop (gravity owns descent on touch)', () => {
    render(<TouchControls input={{ press: vi.fn(), release: vi.fn() }} />);
    expect(screen.queryByLabelText('Soft drop')).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Move left',
      'Move right',
      'Rotate counter-clockwise',
      'Rotate clockwise',
    ]);
  });

  it('maps the rotate buttons to the A (clockwise) and B (counter-clockwise) bits', () => {
    const press = vi.fn();
    render(<TouchControls input={{ press, release: vi.fn() }} />);
    fireEvent(screen.getByLabelText('Rotate clockwise'), ptr('pointerdown'));
    fireEvent(screen.getByLabelText('Rotate counter-clockwise'), ptr('pointerdown'));
    expect(press).toHaveBeenCalledWith(BUTTON.A);
    expect(press).toHaveBeenCalledWith(BUTTON.B);
  });
});
