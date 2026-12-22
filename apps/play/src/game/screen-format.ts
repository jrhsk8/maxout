/** Formats the counters on a game screen. */

import type { BroadcastStatsView } from './broadcast-stats.js';

/** The score HUD digits, left-padded to the ROM's fixed 6-digit width. */
export function padScore(score: number): string {
  return String(score).padStart(6, '0');
}

/** The lines HUD digits, left-padded to the ROM's fixed 3-digit width. */
export function padLines(lines: number): string {
  return String(lines).padStart(3, '0');
}

export function isInDrought(stats: BroadcastStatsView | null | undefined): boolean {
  return stats?.drought != null;
}

export function heartsGlyphs(hearts: { won: number; of: number }): string {
  return '♥'.repeat(hearts.won) + '♡'.repeat(Math.max(0, hearts.of - hearts.won));
}

/** Adds `${base}-shell` when there's something beside the board. */
export function shellClassName(base: string, aside: unknown, extra?: string): string {
  return [base, aside !== undefined ? `${base}-shell` : '', extra].filter(Boolean).join(' ');
}
