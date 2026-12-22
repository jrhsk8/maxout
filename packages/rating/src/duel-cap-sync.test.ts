/** Checks the server's per-game duel rating cap to the client math. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SEED_RATING } from '@trainer/data';

import { MAX_BOOSTED_DELTA } from './glicko.js';

const schema = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'schema.sql'),
  'utf8',
);

describe('the duel rating cap matches between server and client', () => {
  it('record_duel_rating clamps to the stored rating plus or minus MAX_BOOSTED_DELTA', () => {
    const start = schema.indexOf('create or replace function public.record_duel_rating(');
    const body = schema.slice(start, schema.indexOf('$$;', schema.indexOf('as $$', start) + 5));
    expect(body).toContain(`v_before - ${MAX_BOOSTED_DELTA}`);
    expect(body).toContain(`v_before + ${MAX_BOOSTED_DELTA}`);
    expect(body).toContain(`coalesce(v_before, ${SEED_RATING})`);
  });
});
