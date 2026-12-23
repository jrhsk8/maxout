/** A bot's avatar. Bots without one get a piece picked from their key. */

import { deterministicAvatar, resolveAvatar, type ResolvedAvatar } from '@trainer/core';
import type { BotPersonaRecord } from '@trainer/data';

export function botAvatar(bot: BotPersonaRecord): ResolvedAvatar {
  if (bot.avatarPiece == null) return deterministicAvatar(bot.key);
  return resolveAvatar(
    {
      piece: bot.avatarPiece,
      rotation: bot.avatarRotation,
      level: bot.avatarLevel,
      glitchLevel: null,
    },
    bot.key,
    false,
  );
}
