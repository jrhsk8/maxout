/**
 * A fake database for tests. Anything a test didn't set up throws, so tests can't lean on
 * something by accident.
 */

import type { DataAccess } from '@trainer/data';

export type FakeDataAccessOverrides = Partial<DataAccess>;

/** Builds a DataAccess whose only working methods are `overrides`. */
export function createFakeDataAccess(overrides: FakeDataAccessOverrides = {}): DataAccess {
  const proxy = new Proxy(overrides, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      return () => {
        throw new Error(`not faked in this test: ${String(prop)}`);
      };
    },
  });
  return proxy as DataAccess;
}
