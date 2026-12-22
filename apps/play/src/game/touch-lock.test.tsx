/** Checks the touch lock as a player meets it. */

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TouchLockPicker } from '../controls/TouchLockPicker.js';
import { TouchControls, TouchLockToggle } from './TouchControls.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const rootLock = () => document.documentElement.dataset.touchLock;
const input = () => ({ press: vi.fn(), release: vi.fn() });

describe('touch lock', () => {
  it('holds the page at Steady while the touch buttons are up, and lets go when they leave', () => {
    const view = render(<TouchControls input={input()} />);
    expect(rootLock()).toBe('steady');
    view.unmount();
    expect(rootLock()).toBeUndefined();
  });

  it('leaves the page alone when the buttons are not showing', () => {
    render(<TouchLockToggle />);
    expect(rootLock()).toBeUndefined();
  });

  it('steps Steady, Full lock, Off, and back with each chip tap, live mid-game', () => {
    render(
      <>
        <TouchLockToggle />
        <TouchControls input={input()} />
      </>,
    );
    const chip = screen.getByTestId('touch-lock-chip');
    expect(chip.textContent).toBe('Lock: Steady');
    expect(chip.getAttribute('aria-label')).toBe(
      'Screen lock is Steady. Tap to switch to Full lock.',
    );

    fireEvent.click(chip);
    expect(chip.textContent).toBe('Lock: Full');
    expect(rootLock()).toBe('full');

    fireEvent.click(chip);
    expect(chip.textContent).toBe('Lock: Off');
    expect(rootLock()).toBeUndefined();

    fireEvent.click(chip);
    expect(rootLock()).toBe('steady');
  });

  it('remembers the pick on this device for the next game', () => {
    const first = render(<TouchLockToggle />);
    fireEvent.click(screen.getByTestId('touch-lock-chip'));
    first.unmount();

    render(<TouchControls input={input()} />);
    expect(rootLock()).toBe('full');
  });

  it('keeps the Settings picker and the game chip in step', () => {
    render(
      <>
        <TouchLockPicker />
        <TouchLockToggle />
      </>,
    );
    const picker = screen.getByRole('radiogroup', { name: 'Screen lock while playing' });
    expect(picker.querySelector('[aria-checked="true"]')?.textContent).toBe('Steady');
    expect(screen.getByText(/You can still scroll up and down and zoom/)).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'Off' }));
    expect(screen.getByTestId('touch-lock-chip').textContent).toBe('Lock: Off');
    expect(screen.getByText('The page scrolls and zooms like normal while you play.')).toBeTruthy();

    fireEvent.click(screen.getByTestId('touch-lock-chip'));
    expect(picker.querySelector('[aria-checked="true"]')?.textContent).toBe('Steady');
  });
});
