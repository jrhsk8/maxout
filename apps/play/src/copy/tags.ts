/** Names and explanations for puzzle types, and the badges. */

export const PUZZLE_TAG_TEXT = {
  burn: {
    label: 'Burn',
    blurb: 'The best answer clears one to three lines now instead of waiting for a tetris.',
  },
  tetris: {
    label: 'Tetris',
    blurb: 'The best answer clears four lines at once.',
  },
  'tetris-ready': {
    label: 'Tetris ready',
    blurb: 'The best answer leaves you ready to score a tetris as soon as you get a longbar.',
  },
  dig: {
    label: 'Dig',
    blurb: 'The best answer clears a line and opens up or fills a hole.',
  },
  tuck: {
    label: 'Tuck',
    blurb:
      "The best answer slides a piece under an overhang, where you couldn't drop it straight in.",
  },
  spin: {
    label: 'Spin',
    blurb:
      "The best answer rotates a piece into place low in the stack, where you couldn't drop it or slide it in.",
  },
  spintuck: {
    label: 'Spintuck',
    blurb:
      'The piece has to go under something, and the only way in at DAS speed is to rotate it at the last moment.',
  },
  't-spin': {
    label: 'T-spin',
    blurb: "The best answer spins the T into a spot it can't slide into.",
  },
  's-spin': {
    label: 'S-spin',
    blurb: "The best answer spins the S into a spot it can't slide into.",
  },
  'z-spin': {
    label: 'Z-spin',
    blurb: "The best answer spins the Z into a spot it can't slide into.",
  },
  'l-spin': {
    label: 'L-spin',
    blurb: "The best answer spins the L into a spot it can't slide into.",
  },
  'j-spin': {
    label: 'J-spin',
    blurb: "The best answer spins the J into a spot it can't slide into.",
  },
  'clean-stacking': {
    label: 'Clean stacking',
    blurb:
      'No clears, tucks or spins here. The best answer keeps the stack flat and makes no new holes.',
  },
  'well-maintenance': {
    label: 'Well maintenance',
    blurb:
      'The best answer keeps the well open. Other placements look almost as good but would cover it.',
  },
  'no-accommodation': {
    label: 'No accommodation',
    blurb: "There's no good spot for this piece. Pick the one that does the least damage.",
  },
  'avoid-i-dependency': {
    label: 'Avoid I-dep',
    blurb: 'The best answer avoids leaving a deep gap that only a longbar can fill.',
  },
  'avoid-s-dependency': {
    label: 'Avoid S-dep',
    blurb: 'The best answer avoids leaving a gap that only an S fills cleanly.',
  },
  'avoid-z-dependency': {
    label: 'Avoid Z-dep',
    blurb: 'The best answer avoids leaving a gap that only a Z fills cleanly.',
  },
  'avoid-j-dependency': {
    label: 'Avoid J-dep',
    blurb: 'The best answer avoids leaving a gap that only a J fills cleanly.',
  },
  'avoid-l-dependency': {
    label: 'Avoid L-dep',
    blurb: 'The best answer avoids leaving a gap that only an L fills cleanly.',
  },
} as const;

export const PLAYER_BADGE_LABEL = {
  'ctwc-winner': 'CTWC Winner',
  'ctm-winner': 'CTM Winner',
  developer: 'Dev',
  // 'paid' is the Pro badge.
  paid: 'Pro',
} as const;

export const tagsCopy = {
  // --- Bot marker ---
  botLabel: 'BOT',
  botAriaLabel: 'bot player',

  // --- Player badges ---
  playerBadgesAriaLabel: 'player badges',

  // --- Puzzle-type chips ---
  puzzleTypesAriaLabel: 'puzzle types',

  // --- Per-type accuracy chart ---
  accuracyHeading: 'Puzzle accuracy by type',
  accuracyEmptyDefault: 'No rated puzzles yet. Play some to see which types you miss.',

  // --- Admin badge controls ---
  adminGrantBadgesLabel: 'Admin: grant badges',

  // --- Admin role controls ---
  adminGrantRolesLabel: 'Admin: grant roles',
  rolePro: 'Pro',
  roleAdmin: 'Admin',
  roleAdminNeedsEmail: 'Admin needs a verified email, and this account has none.',
  roleOwnerLocked: 'The owner is always an admin.',

  // --- Drill mode ---
  drillingNote: 'Drill: unrated practice',
  changeTypesButton: 'Change types',
  drillPickerIntro: 'Pick the types you want to work on. Drill is ',
  drillPickerEmphasis: 'unrated practice',
  drillPickerOutro: ", so it won't change your rating.",
  drillTypesAriaLabel: 'drill types',
  startDrillingButton: 'Start drilling',
  accuracyAriaLabel: 'puzzle accuracy by type',
} as const;
