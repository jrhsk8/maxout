/** Reads command-line options. */

import { parseArgs } from 'node:util';

export interface GeneratorArgOption {
  type: 'string' | 'number' | 'boolean';
  default?: string | number | boolean;
}

export type GeneratorArgSpec = Record<string, GeneratorArgOption>;

export type GeneratorArgs<S extends GeneratorArgSpec> = {
  [K in keyof S]: S[K]['type'] extends 'boolean'
    ? boolean
    : S[K] extends { default: unknown }
      ? S[K]['type'] extends 'number'
        ? number
        : string
      : S[K]['type'] extends 'number'
        ? number | undefined
        : string | undefined;
};

export function parseGeneratorArgs<S extends GeneratorArgSpec>(
  argv: readonly string[],
  spec: S,
): GeneratorArgs<S> {
  const options: Record<string, { type: 'string' | 'boolean' }> = {};
  for (const [name, opt] of Object.entries(spec)) {
    options[name] = { type: opt.type === 'boolean' ? 'boolean' : 'string' };
  }
  const { values } = parseArgs({ args: [...argv], options, strict: true, allowPositionals: false });

  const out: Record<string, string | number | boolean | undefined> = {};
  for (const [name, opt] of Object.entries(spec)) {
    const raw = values[name];
    if (opt.type === 'boolean') {
      out[name] = typeof raw === 'boolean' ? raw : (opt.default ?? false);
    } else if (opt.type === 'number') {
      const parsed = typeof raw === 'string' ? Number(raw) : Number.NaN;
      out[name] = Number.isNaN(parsed) ? opt.default : parsed;
    } else {
      out[name] = typeof raw === 'string' ? raw : opt.default;
    }
  }
  return out as GeneratorArgs<S>;
}
