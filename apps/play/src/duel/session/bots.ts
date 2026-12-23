/** Playing against one of the saved bot games. */

import type {
  BotGameEndReason,
  BotGameRecord,
  DuelFinishReason,
  DuelFormat,
  Glicko,
} from '@trainer/data';
import { DUEL_CAP_LEVEL, serveBotMatch } from '@trainer/data';
import type { NesGameOptions } from '@trainer/game';
import { gunzipInputs, isV4SafeSeed } from '@trainer/game';
import { myCurrentDuelRating } from '@trainer/rating';

import { createReplayRecorder } from '../../capture/index.js';
import { duelCopy } from '../../copy/duel.js';
import { createCaptureRecorder } from '../capture-duel.js';
import { BOT_OPPONENT_POLICY, createInputPlayback } from '../playback.js';
import type { DuelCore } from './core.js';
import { GO_COUNTDOWN_MS } from './timing.js';
import type { SavedBotMatch } from './types.js';

export function bankedEndReason(endReason: BotGameEndReason): DuelFinishReason {
  return endReason === 'capped' ? 'capped' : 'topout';
}
export function createBots(s: DuelCore) {
  /**
   * Bots don't have accounts, but the match row needs a user id, so make one from the bot's key.
   */
  function botUserId(personaKey: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < personaKey.length; i++) {
      h = Math.imul(h ^ personaKey.charCodeAt(i), 0x01000193);
    }
    const hex = (h >>> 0).toString(16).padStart(8, '0');
    return `00000000-0000-4000-8000-0000${hex}`;
  }

  function adoptBankedOpponent(banked: BotGameRecord, botInputs: Uint8Array): void {
    s.oppPlayback = createInputPlayback(BOT_OPPONENT_POLICY);
    s.oppPlayback.adopt(botInputs);
    s.opponentClaim = {
      score: banked.score,
      lines: banked.lines,
      level: banked.level,
      endReason: bankedEndReason(banked.endReason),
      inputs: '',
      source: 'clone',
    };
  }

  async function startBotMatch(pinnedKey?: string): Promise<void> {
    if (s.phase !== 'queued' || !s.myTicket || s.startLevel === null) return;
    // Guests can play a bot, but not for a rating.
    if (s.isAnonymous && s.ratedMode) return;
    try {
      const bankReads = pinnedKey
        ? {
            ...s.db,
            listBotPersonas: async () =>
              (await s.db.listBotPersonas()).filter((p) => p.key === pinnedKey),
          }
        : s.db;
      const served = await serveBotMatch(bankReads, {
        rating: s.myTicket.glicko.rating,
        startLevel: s.startLevel,
        recentSeeds: s.playedSeeds,
        random: s.random,
        // Gym versions 4 and 5 turn some seeds into different pieces, so console players only get
        // seeds that work on both.
        seedFilter: s.myTicket.source === 'capture' ? isV4SafeSeed : undefined,
      });
      if (!served) return;
      const banked = await s.db.getBotGame(served.game.id);
      if (!banked) return;
      const botInputs = await gunzipInputs(banked.inputsGz);
      if (s.phase !== 'queued') return;

      const persona = served.persona;
      const botId = botUserId(persona.key);
      s.botMatch = { personaKey: persona.key, score: banked.score };
      const botFormat: DuelFormat = s.queueFormat === 'any' ? 'bo1' : s.queueFormat;
      const botSetId = s.uuid();
      s.match = {
        matchId: s.uuid(),
        seed: banked.seed,
        startLevel: s.startLevel,
        playerA: s.userId,
        playerB: botId,
        ratings: {
          a: s.myTicket.glicko,
          b: {
            rating: persona.rating,
            deviation: persona.deviation,
            volatility: persona.volatility,
          },
        },
        handles: { a: s.username, b: persona.name },
        tags: { a: s.myTags, b: [] },
        rated: s.ratedMode,
        // Games with guests aren't saved.
        persisted: !s.isAnonymous,
        sources: { a: 'clone', b: 'clone' },
        format: botFormat,
        setId: botSetId,
      };
      s.set.adoptSetFromMatch();
      s.opponent = {
        userId: botId,
        username: persona.name,
        rating: Math.round(persona.rating),
        tags: [],
      };
      if (s.match.persisted) {
        if (s.setId) {
          await s.db.insertDuelSet({
            id: s.setId,
            format: s.setFormat,
            playerA: s.userId,
            playerB: botId,
          });
        }
        await s.set.insertMatchRow(s.match, {
          source: 'clone',
          botKey: persona.key,
          botGameId: banked.id,
          botScore: banked.score,
        });
      }
      // The console keeps playing if the page reloads, so save enough to pick the match back up.
      s.savedBot =
        s.mySource === 'capture'
          ? {
              matchId: s.match.matchId,
              seed: s.match.seed,
              startLevel: s.match.startLevel,
              personaKey: persona.key,
              personaName: persona.name,
              personaGlicko: s.match.ratings.b,
              myGlicko: s.match.ratings.a,
              botGameId: banked.id,
              botScore: banked.score,
              rated: s.match.rated,
            }
          : null;

      if (s.left) return;
      await s.queueChannel?.leave().catch(() => {});
      s.queueChannel = null;
      s.recheckTimer = s.clearTimer(s.recheckTimer);

      adoptBankedOpponent(banked, botInputs);
      s.opponentReady = true;
      s.phase = 'starting';
      s.play.maybeBeginPlay();
      s.emit();
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** They picked the bot, so it skips the queue. */
  async function playBot(
    level: number,
    options: { botKey: string; format?: DuelFormat },
  ): Promise<void> {
    if (s.phase !== 'idle') throw new Error('session already used');
    s.queueFormat = options.format ?? 'bo1';
    s.botServeStarted = true;
    try {
      await s.queue.makeTicket(level, false);
      if (s.left) return;
      s.phase = 'queued';
      await startBotMatch(options.botKey);
      if (s.phase === 'queued') s.setError(duelCopy.botHasNoGames);
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** Goes back to a match after a reload. */
  async function resumeBotMatch(saved: SavedBotMatch): Promise<void> {
    if (s.phase !== 'idle') throw new Error('session already used');
    if (s.mySource !== 'capture') throw new Error('only capture matches survive a refresh');
    try {
      const banked = await s.db.getBotGame(saved.botGameId);
      if (!banked) {
        s.setError(duelCopy.bankedGameGone);
        return;
      }
      const botInputs = await gunzipInputs(banked.inputsGz);
      s.savedBot = saved;
      s.startLevel = saved.startLevel;
      s.ratedMode = saved.rated;
      s.botServeStarted = true;
      s.botMatch = { personaKey: saved.personaKey, score: saved.botScore };
      s.match = {
        matchId: saved.matchId,
        seed: saved.seed,
        startLevel: saved.startLevel,
        playerA: s.userId,
        playerB: botUserId(saved.personaKey),
        ratings: { a: saved.myGlicko, b: saved.personaGlicko },
        handles: { a: s.username, b: saved.personaName },
        tags: { a: s.myTags, b: [] },
        rated: saved.rated,
        persisted: true,
        sources: { a: 'capture', b: 'clone' },
        // After a reload it's one game, even if it started as a set.
        format: 'bo1',
        setId: saved.matchId,
      };
      s.opponent = {
        userId: s.match.playerB,
        username: saved.personaName,
        rating: Math.round(saved.personaGlicko.rating),
        tags: [],
      };
      adoptBankedOpponent(banked, botInputs);
      s.recorder = createCaptureRecorder({
        startLevel: saved.startLevel,
        capLevel: DUEL_CAP_LEVEL,
        resume: true,
      });
      s.replayRec = createReplayRecorder({ startLevel: saved.startLevel });
      const options: NesGameOptions = {
        seed: saved.seed,
        startLevel: saved.startLevel,
        capLevel: DUEL_CAP_LEVEL,
      };
      s.oppGame = s.createGame(options);
      s.readySent = true;
      s.opponentReady = true;
      s.goAt = s.now();
      s.phase = 'playing';
      s.emit();
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function startNextBotGame(): Promise<void> {
    if (!s.match || !s.botMatch || !s.botServeStarted || s.setEnded) return;
    try {
      const personaKey = s.botMatch.personaKey;
      const bankReads = {
        ...s.db,
        listBotPersonas: async () =>
          (await s.db.listBotPersonas()).filter((p) => p.key === personaKey),
      };
      const served = await serveBotMatch(bankReads, {
        rating: myNextGlickoOrSnapshot().rating,
        startLevel: s.match.startLevel,
        recentSeeds: [...s.usedSeeds, ...s.playedSeeds],
        random: s.random,
        seedFilter: s.mySource === 'capture' ? isV4SafeSeed : undefined,
      });
      if (!served) {
        // We ran out of games for this bot, so the set ends at the score so far.
        s.set.endSet('abandoned');
        s.phase = 'complete';
        s.emit();
        return;
      }
      const banked = await s.db.getBotGame(served.game.id);
      if (!banked) {
        s.set.endSet('abandoned');
        s.phase = 'complete';
        s.emit();
        return;
      }
      const botInputs = await gunzipInputs(banked.inputsGz);
      const persona = served.persona;
      const newMatchId = s.uuid();
      const myGlicko = await myCurrentDuelRating(s.db, s.userId, () => s.result.snapshots().me);
      const botGlicko: Glicko = {
        rating: persona.rating,
        deviation: persona.deviation,
        volatility: persona.volatility,
      };
      s.gameNumber += 1;
      s.usedSeeds.push(banked.seed);
      s.botMatch = { personaKey: persona.key, score: banked.score };
      s.match = {
        ...s.match,
        matchId: newMatchId,
        seed: banked.seed,
        ratings: { a: myGlicko, b: botGlicko },
      };
      s.set.resetGameState();
      if (s.match.persisted) {
        await s.set.insertMatchRow(s.match, {
          source: 'clone',
          botKey: persona.key,
          botGameId: banked.id,
          botScore: banked.score,
        });
      }
      adoptBankedOpponent(banked, botInputs);
      s.opponentReady = true;
      s.phase = 'starting';
      // A console player has to type the new seed into Gym first.
      if (s.mySource === 'capture') {
        s.readySent = false;
        s.goSent = false;
        s.goAt = null;
      } else {
        s.goSent = true;
        s.goAt = s.now() + GO_COUNTDOWN_MS;
      }
      s.emit();
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  function myNextGlickoOrSnapshot(): Glicko {
    return s.myNextGlicko ?? s.result.snapshots().me;
  }

  return { playBot, startBotMatch, startNextBotGame, resumeBotMatch };
}
