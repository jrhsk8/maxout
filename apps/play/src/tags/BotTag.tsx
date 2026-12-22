/** The BOT tag. */

import { tagsCopy } from '../copy/tags.js';

/** Renders the "BOT" identity tag placed next to a bot player's name. */
export function BotTag() {
  return (
    <span className="player-badge player-badge-bot" aria-label={tagsCopy.botAriaLabel}>
      {tagsCopy.botLabel}
    </span>
  );
}
