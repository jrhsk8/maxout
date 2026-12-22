/** Writes the sample puzzles to supabase/seed.sql. Run `npm run sample-bank:build`. */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildSampleBank, SAMPLE_BANK_SIZE, sampleBankSql } from './sample-bank.js';

async function main(): Promise<void> {
  const out = fileURLToPath(new URL('../../../supabase/seed.sql', import.meta.url));
  const puzzles = await buildSampleBank();
  if (puzzles.length < SAMPLE_BANK_SIZE) {
    throw new Error(`only ${puzzles.length} of ${SAMPLE_BANK_SIZE} sample puzzles survived`);
  }
  writeFileSync(out, sampleBankSql(puzzles));
  console.log(`wrote ${puzzles.length} sample puzzles to ${out}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
