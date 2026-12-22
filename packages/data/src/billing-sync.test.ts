/** Checks the deployed copy of the billing core to the standard one. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('the edge-function billing core stays a byte-identical copy', () => {
  it('supabase/functions/_shared/billing.ts equals packages/data/src/billing.ts', () => {
    const canonical = readFileSync(join(HERE, 'billing.ts'), 'utf8');
    const deployed = readFileSync(
      join(HERE, '..', '..', '..', 'supabase', 'functions', '_shared', 'billing.ts'),
      'utf8',
    );
    expect(deployed).toBe(canonical);
  });
});
