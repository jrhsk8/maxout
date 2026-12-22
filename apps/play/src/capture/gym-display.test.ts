/**
 * Checks the Gym hz and input display reader against synthetic screens built from the pinned
 * geometry.
 */

import { describe, expect, it } from 'vitest';

import { autoCalibrate } from './autocal.js';
import type { FullCalibration } from './calibration.js';
import { createGymDisplayReader } from './gym-display.js';
import { clickField, freshGame, type GymDisplayRender } from './gym-screen.fixture.js';

function calibrate(gym?: GymDisplayRender): FullCalibration {
  const screen = freshGame(gym ? { gym } : {});
  const result = autoCalibrate(screen.frame, clickField(screen));
  if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
  return result.calibration;
}

function readScreen(gym: GymDisplayRender, calibration = calibrate()) {
  const reader = createGymDisplayReader(calibration);
  const screen = freshGame({ gym });
  return { sample: reader.read(screen.frame, 0), reader };
}

describe('gym display reader', () => {
  it('reads the hz cells and the TAP counter once the cell block locks', () => {
    const { sample, reader } = readScreen({ hzInt: '12', hzFrac: '48', tap: '3' });
    expect(reader.locked()).toBe(true);
    expect(sample.hz).toBe(12.48);
    expect(sample.tap).toBe(3);
  });

  it('reads a letter TAP cell as its nibble value (A-F are 10-15)', () => {
    const { sample } = readScreen({ hzInt: '00', hzFrac: '00', tap: 'C' });
    expect(sample.tap).toBe(12);
  });

  it('reads DLY, and negates it when the minus tile is lit', () => {
    const plus = readScreen({ hzInt: '10', hzFrac: '00', dly: '4' });
    expect(plus.sample.dly).toBe(4);
    const minus = readScreen({ hzInt: '10', hzFrac: '00', dly: '2', dlyMinus: true });
    expect(minus.sample.dly).toBe(-2);
  });

  it('locks through the two-pixel geometry slip real footage shows', () => {
    const calibration = calibrate();
    const reader = createGymDisplayReader(calibration);
    const screen = freshGame({ gym: { hzInt: '13', hzFrac: '57' }, gymShift: { x: 2, y: 1 } });
    const sample = reader.read(screen.frame, 0);
    expect(reader.locked()).toBe(true);
    expect(sample.hz).toBe(13.57);
  });

  it('reads recolored hz digits down the threshold ladder', () => {
    // The hz digits change color with speed, so draw them dim.
    const calibration = calibrate();
    const dimLuma = Math.round(calibration.threshold * 0.65);
    const { sample } = readScreen({ hzInt: '14', hzFrac: '20', hzLuma: dimLuma }, calibration);
    expect(sample.hz).toBe(14.2);
  });

  it('reads the five button sprites as held state', () => {
    const { sample } = readScreen({
      hzInt: '00',
      hzFrac: '00',
      held: { left: true, down: true, a: true },
    });
    expect(sample.left).toBe(true);
    expect(sample.right).toBe(false);
    expect(sample.down).toBe(true);
    expect(sample.a).toBe(true);
    expect(sample.b).toBe(false);
  });

  it('never locks on a vanilla screen and reads all cells null', () => {
    const calibration = calibrate();
    const reader = createGymDisplayReader(calibration);
    const screen = freshGame();
    const sample = reader.read(screen.frame, 0);
    expect(reader.locked()).toBe(false);
    expect(sample.hz).toBeNull();
    expect(sample.tap).toBeNull();
    expect(sample.dly).toBeNull();
    expect(reader.hzReadRate()).toBe(0);
  });
});
