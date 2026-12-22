/** Text for recent activity. */

export const activityCopy = {
  // --- Puzzle rows ---
  solvedPuzzle: 'Solved a puzzle',
  missedPuzzle: 'Missed a puzzle',
  untagged: 'Untagged',

  // --- Solo rows ---
  soloGame: 'Solo game',
  /** A practice game's headline names its drill, e.g. "Solo game (Crunch 15)". */
  soloPracticeGame: (mode: string) => `Solo game (${mode})`,
  newPersonalBest: 'New personal best',
  /** The score-and-level caption under a solo row, e.g. "500,000 · L18 start". */
  soloMeta: (score: number, startLevel: number) =>
    `${score.toLocaleString()} · L${startLevel} start`,

  // --- Ranked rows (the duel outcome verb) ---
  duelWon: 'Won a ranked game',
  duelLost: 'Lost a ranked game',
  duelDrew: 'Drew a ranked game',
  duelAbandoned: 'Abandoned a ranked game',
  duelVoid: "Ranked game that didn't count",
  duelPending: 'Ranked game, waiting on the result',
} as const;
