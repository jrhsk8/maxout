/** Blocks offensive usernames. The same list is in schema.sql, so change both. */

/** So `sh1t` gets caught too. */
const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
};

export function normalizeUsername(username: string): string {
  return username
    .toLowerCase()
    .replace(/[_-]/g, '')
    .replace(/[0134578]/g, (c) => LEET_MAP[c]);
}

/** Matched anywhere in the name. Keep it short, because long lists catch innocent names. */
export const BANNED_TERMS: readonly string[] = [
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'whore',
  'slut',
  'bastard',
  'wank',
  'twat',
  'bollock',
  'asshole',
  'dickhead',
  'cocksuck',
  'nigger',
  'nigga',
  'faggot',
  'kike',
  'wetback',
];

export function isBannedUsername(username: string): boolean {
  const normalized = normalizeUsername(username);
  return BANNED_TERMS.some((term) => normalized.includes(term));
}
