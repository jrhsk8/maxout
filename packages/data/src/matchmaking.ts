/** What gets sent when asking the database for a puzzle near your level. */

export const ANTISTREAK_WINDOW = 5;

export interface MatchmadePuzzleRequest {
  userId: string;
  recentIds?: readonly string[];
  recentTags?: readonly string[];
  random?: () => number;
}

export function distinctRecent(idsNewestFirst: readonly string[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of idsNewestFirst) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}
