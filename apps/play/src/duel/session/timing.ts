/** How long things take in a match. */

/** Send inputs this often, about every quarter second. */
export const CHUNK_FRAMES = 15;
/**
 * Send the whole game so far about every 15 seconds, so someone who just started watching can catch
 * up.
 */
export const SYNC_FRAMES = 900;
/** How long to wait for an answer before asking again. */
export const HANDSHAKE_TIMEOUT_MS = 10_000;
/** How often to look for an opponent while waiting. */
export const QUEUE_RECHECK_MS = 2_000;
/** How long before a bot steps in when nobody else is waiting. */
export const BOT_FALLBACK_MS = 15_000;
/** How long to wait for the opponent's result after our game ends. */
export const OPPONENT_FINISH_GRACE_MS = 120_000;
/** How long to wait for the opponent to press Ready before going back to the queue. */
export const STARTING_TIMEOUT_MS = 60_000;
export const STARTING_TIMEOUT_CAPTURE_MS = 180_000;
export const RESULT_INSERT_ATTEMPTS = 3;
/** How long to wait to hear that they checked us, before looking in the database. */
export const RATING_CONFIRM_GRACE_MS = 15_000;
export const GO_COUNTDOWN_MS = 3_000;
/** Show the result after this long even if the opponent's board never finishes. */
export const REVEAL_FAILSAFE_MS = 60_000;
export const SET_RESUME_WINDOW_MS = 120_000;
/** How long to stay on a finished game before the score between games. */
export const INTERMISSION_HOLD_MS = 3_200;
