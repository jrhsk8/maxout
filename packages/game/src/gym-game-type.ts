/** Gym's practice modes and their settings. */

/** The setups drill's preset index: which of the eight fixed boards loads. */
export type GymSetupsPreset = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The number is the one next to the mode in Gym's menu. */
export type GymGameType =
  | { kind: 'floor'; height: number }
  | { kind: 'drought'; modifier: number }
  | { kind: 'tspins' }
  | { kind: 'garbage'; style: 0 | 1 | 2 | 3 }
  | { kind: 'transition'; modifier: number }
  | { kind: 'lowstack'; modifier: number }
  | { kind: 'crunch'; modifier: number }
  | { kind: 'btype'; height: number }
  | { kind: 'qtap'; modifier: number }
  | { kind: 'tapqty'; modifier: number }
  | { kind: 'setups'; preset: GymSetupsPreset }
  | { kind: 'pace'; modifier: number };

export function encodeGameType(gameType: GymGameType): string {
  switch (gameType.kind) {
    case 'floor':
      return `floor:${gameType.height}`;
    case 'drought':
      return `drought:${gameType.modifier}`;
    case 'tspins':
      return 'tspins';
    case 'garbage':
      return `garbage:${gameType.style}`;
    case 'transition':
      return `transition:${gameType.modifier}`;
    case 'lowstack':
      return `lowstack:${gameType.modifier}`;
    case 'crunch':
      return `crunch:${gameType.modifier}`;
    case 'btype':
      return `btype:${gameType.height}`;
    case 'qtap':
      return `qtap:${gameType.modifier}`;
    case 'tapqty':
      return `tapqty:${gameType.modifier}`;
    case 'setups':
      return `setups:${gameType.preset}`;
    case 'pace':
      return `pace:${gameType.modifier}`;
  }
}

const NUMERIC_GAME_TYPES: Record<string, { lo: number; hi: number }> = {
  floor: { lo: 0, hi: 12 },
  drought: { lo: 0, hi: 18 },
  transition: { lo: 0, hi: 16 },
  lowstack: { lo: 0, hi: 18 },
  crunch: { lo: 0, hi: 15 },
  btype: { lo: 0, hi: 8 },
  qtap: { lo: 0, hi: 32 },
  tapqty: { lo: 0, hi: 31 },
  pace: { lo: 0, hi: 15 },
};

export function decodeGameType(value: string): GymGameType | null {
  if (value === 'tspins') return { kind: 'tspins' };
  const [kind, numStr] = value.split(':');
  if (!numStr || !/^\d+$/.test(numStr)) return null;
  const n = Number(numStr);
  // Style 4, Infinite Dig, isn't made yet.
  if (kind === 'garbage') {
    return n === 0 || n === 1 || n === 2 || n === 3 ? { kind: 'garbage', style: n } : null;
  }
  if (kind === 'setups') {
    return n === 0 || n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6 || n === 7
      ? { kind: 'setups', preset: n }
      : null;
  }
  const spec = NUMERIC_GAME_TYPES[kind];
  if (!spec || n < spec.lo || n > spec.hi) return null;
  switch (kind) {
    case 'floor':
      return { kind: 'floor', height: n };
    case 'drought':
      return { kind: 'drought', modifier: n };
    case 'transition':
      return { kind: 'transition', modifier: n };
    case 'lowstack':
      return { kind: 'lowstack', modifier: n };
    case 'crunch':
      return { kind: 'crunch', modifier: n };
    case 'btype':
      return { kind: 'btype', height: n };
    case 'qtap':
      return { kind: 'qtap', modifier: n };
    case 'tapqty':
      return { kind: 'tapqty', modifier: n };
    case 'pace':
      return { kind: 'pace', modifier: n };
    default:
      return null;
  }
}
