/**
 * Checks seeded construction below the lifecycle so resume and worker-count changes cannot alter a
 * family's candidate stream.
 */
import { describe, expect, it } from 'vitest';

import { constructBuried } from '../../buried-pocket.js';
import { constructForcedSpin } from '../../forced-spin.js';
import { constructSpintuckBoard, findSpintuck } from '../../spintuck-board.js';
import { constructSZDigSpin } from '../../sz-dig-board.js';
import { variedBoard } from '../../varied-board.js';
import { constructVitsBoard } from '../../vits-board.js';
import { randomForCandidate } from '../identity.js';

function sequence<T>(build: (random: () => number) => T): T[] {
  const random = randomForCandidate('family-seed', 'constructor', 17);
  return Array.from({ length: 12 }, () => build(random));
}

describe('seeded family constructors', { timeout: 30_000 }, () => {
  it('replays every pure family constructor exactly', () => {
    const builders: Array<(random: () => number) => unknown> = [
      (random: () => number) => variedBoard(random),
      (random: () => number) => constructVitsBoard(random),
      (random: () => number) => constructForcedSpin('J', { random }),
      (random: () => number) => constructSZDigSpin(random),
      (random: () => number) => constructBuried('L', random),
      (random: () => number) => {
        const board = constructSpintuckBoard(random);
        return { board, answer: findSpintuck(board, random) };
      },
    ];

    for (const build of builders) expect(sequence(build)).toEqual(sequence(build));
  });
});
