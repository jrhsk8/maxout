/**
 * Checks the builder's own contract: an overridden method runs the test's implementation, and
 * anything left un-faked throws with the method name in the message rather than silently returning
 * undefined.
 */

import { describe, expect, it } from 'vitest';

import { createFakeDataAccess } from './fake-data-access.js';

describe('createFakeDataAccess', () => {
  it('runs the override a test supplies', async () => {
    const db = createFakeDataAccess({
      async getUserRating(userId) {
        return { userId, rating: 1500, deviation: 350, volatility: 0.06 };
      },
    });

    await expect(db.getUserRating('u1')).resolves.toMatchObject({ userId: 'u1', rating: 1500 });
  });

  it('throws naming the method when a test never faked it', () => {
    const db = createFakeDataAccess();

    expect(() => db.getUserRating('u1')).toThrow('not faked in this test: getUserRating');
  });

  it('leaves every other un-faked method throwing its own name, independent of overrides', () => {
    const db = createFakeDataAccess({
      async isAdmin() {
        return true;
      },
    });

    expect(() => db.insertClientError({} as never)).toThrow(
      'not faked in this test: insertClientError',
    );
  });
});
