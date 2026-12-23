/** Waiting for an opponent and agreeing on the game. */

import type { DuelFormat } from '@trainer/data';
import {
  DUEL_CAP_LEVEL,
  parseDuelFormat,
  PLAYED_SEED_LIMIT,
  RECENT_SEED_WINDOW,
} from '@trainer/data';
import { regionOption } from '@trainer/game';
import { myCurrentDuelRating, seedDuelRating } from '@trainer/rating';

import { duelCopy } from '../../copy/duel.js';
import { withPeerRelay } from '../duel-peer.js';
import type { QueueTicket } from '../duel-protocol.js';
import {
  buildProposal,
  pairingRole,
  pickPair,
  proposalCap,
  proposalRegion,
} from '../duel-protocol.js';
import type { DuelChannel, DuelMessage, PresencePayload } from '../duel-realtime.js';
import { isQueueTicket } from '../duel-realtime.js';
import type { DuelCore } from './core.js';
import {
  BOT_FALLBACK_MS,
  HANDSHAKE_TIMEOUT_MS,
  QUEUE_RECHECK_MS,
  STARTING_TIMEOUT_CAPTURE_MS,
  STARTING_TIMEOUT_MS,
} from './timing.js';
import type { DuelQueueOptions } from './types.js';

export function createQueue(s: DuelCore) {
  /** Looks up their rating and the seeds they've had. */
  async function makeTicket(level: number, rated: boolean): Promise<QueueTicket> {
    if (s.phase !== 'idle') throw new Error('session already used');
    s.startLevel = level;
    s.ratedMode = rated;
    const glicko = await myCurrentDuelRating(s.db, s.userId, seedDuelRating);
    // The database won't show guests their old games.
    s.playedSeeds = s.isAnonymous ? [] : await s.db.getRecentDuelSeeds(s.userId, PLAYED_SEED_LIMIT);
    s.myTicket = {
      userId: s.userId,
      handle: s.username,
      tags: s.myTags,
      glicko,
      joinedAt: s.now(),
      recentSeeds: s.playedSeeds.slice(0, RECENT_SEED_WINDOW),
      isAnonymous: s.isAnonymous,
      source: s.mySource,
      allowBots: s.allowBots,
      format: s.queueFormat,
    };
    return s.myTicket;
  }

  async function enqueue(level: number, channel: () => DuelChannel, rated: boolean): Promise<void> {
    if (s.phase !== 'idle') throw new Error('session already used');
    try {
      const ticket = await makeTicket(level, rated);

      s.queueChannelFactory = channel;
      s.queueChannel = channel();
      s.queueChannel.onSync((payloads) => void onQueueSync(payloads));
      s.queueChannel.onMessage((message) => void onQueueMessage(message));
      await s.queueChannel.track(ticket);
      s.phase = 'queued';
      // Count from now. The first update from the server can arrive before we're ready for it.
      s.lastTickets = [ticket];
      s.queueSize = 1;
      s.aloneSince = s.now();
      scheduleRecheck();
      s.emit();
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  function join(level: number, options?: DuelQueueOptions): Promise<void> {
    s.allowBots = options?.allowBots ?? true;
    s.rematchKey = options?.rematchBotKey ?? null;
    s.queueFormat = options?.format ?? 'bo1';
    return enqueue(level, () => s.realtime.joinQueue(level), true);
  }

  function joinChallenge(
    token: string,
    level: number,
    options?: { pal?: boolean; cap?: number; format?: DuelFormat; rated?: boolean },
  ): Promise<void> {
    s.allowBots = false;
    s.inviteChannel = true;
    s.palMode = options?.pal ?? false;
    s.capMode = options?.cap ?? null;
    s.queueFormat = options?.format ?? 'bo1';
    // Only a ranked rematch is rated.
    return enqueue(level, () => s.realtime.joinChallenge(token), options?.rated ?? false);
  }

  /**
   * The rating range widens and the bot timer runs even when nobody joins or leaves, so check on a
   * timer too.
   */
  function scheduleRecheck(): void {
    s.recheckTimer = s.timers.setTimeout(() => {
      s.recheckTimer = null;
      if (s.phase !== 'queued') return;
      void evaluateQueue();
      scheduleRecheck();
    }, QUEUE_RECHECK_MS);
  }

  function asTickets(payloads: PresencePayload[]): QueueTicket[] {
    return payloads.filter(isQueueTicket);
  }

  async function onQueueSync(payloads: PresencePayload[]): Promise<void> {
    if (s.phase !== 'queued') return;
    s.lastTickets = asTickets(payloads);
    s.queueSize = s.lastTickets.length;
    await evaluateQueue();
    s.emit();
  }

  async function evaluateQueue(): Promise<void> {
    if (s.phase !== 'queued' || !s.myTicket || s.startLevel === null) return;
    if (s.rematchKey && s.allowBots && !s.botServeStarted) {
      s.botServeStarted = true;
      await s.bots.startBotMatch(s.rematchKey);
      return;
    }
    const tickets = s.lastTickets;
    // They already picked each other, so ratings don't matter.
    const pairing = { ignoreBands: s.inviteChannel };
    const role = pairingRole(s.userId, tickets, s.now(), pairing);
    if (role === 'initiate' && !s.pendingProposal) {
      const pair = pickPair(tickets, s.now(), pairing)!;
      const other = pair[0].userId === s.userId ? pair[1] : pair[0];
      const proposal = buildProposal(
        s.myTicket,
        other,
        s.startLevel,
        { uuid: s.uuid, random: s.random },
        {
          rated: s.ratedMode,
          ...regionOption(s.palMode),
          ...(s.capMode !== null ? { cap: s.capMode } : {}),
        },
      );
      s.pendingProposal = proposal;
      s.handshakeTimer = s.timers.setTimeout(() => {
        s.pendingProposal = null;
        s.handshakeTimer = null;
      }, HANDSHAKE_TIMEOUT_MS);
      setOpponent(other);
      await s.queueChannel?.send({ kind: 'propose', to: other.userId, proposal });
      return;
    }

    // Only when nobody else is waiting.
    const alone = tickets.length <= 1;
    if (!alone) {
      s.aloneSince = null;
      return;
    }
    if (s.aloneSince === null) s.aloneSince = s.now();
    if (s.allowBots && !s.botServeStarted && s.now() - s.aloneSince >= BOT_FALLBACK_MS) {
      s.botServeStarted = true;
      await s.bots.startBotMatch();
    }
  }

  function setOpponent(ticket: QueueTicket): void {
    s.opponent = {
      userId: ticket.userId,
      username: ticket.handle,
      rating: Math.round(ticket.glicko.rating),
      tags: ticket.tags ?? [],
    };
  }

  async function onQueueMessage(message: DuelMessage): Promise<void> {
    try {
      if (message.kind === 'propose' && message.to === s.userId && s.phase === 'queued') {
        // An older page doesn't know about PAL. Don't pair up, or the same seed would play
        // differently for each of them.
        if (proposalRegion(message.proposal) !== (s.palMode ? 'pal' : 'ntsc')) return;
        if (proposalCap(message.proposal) !== (s.capMode ?? DUEL_CAP_LEVEL)) return;
        // Both of them opened the same link, so if the format differs something is wrong with it.
        if (!s.ratedMode && parseDuelFormat(message.proposal.format) !== s.queueFormat) return;
        // The other player picks the seed. Agree and wait for them to start.
        s.pendingProposal = null;
        s.handshakeTimer = s.clearTimer(s.handshakeTimer);
        s.match = message.proposal;
        s.set.adoptSetFromMatch();
        s.phase = 'starting';
        s.notice = null;
        const other = message.proposal.playerA;
        s.opponent = {
          userId: other,
          username: message.proposal.handles.a,
          rating: Math.round(message.proposal.ratings.a.rating),
          tags: message.proposal.tags.a,
        };
        s.handshakeTimer = s.timers.setTimeout(() => {
          if (s.phase === 'starting' && !s.matchChannel) {
            s.match = null;
            s.phase = 'queued';
            s.notice = duelCopy.handshakeDropped;
            s.emit();
          }
        }, HANDSHAKE_TIMEOUT_MS);
        await s.queueChannel?.send({
          kind: 'accept',
          to: other,
          matchId: message.proposal.matchId,
        });
      } else if (
        message.kind === 'accept' &&
        message.to === s.userId &&
        s.phase === 'queued' &&
        s.pendingProposal &&
        message.matchId === s.pendingProposal.matchId
      ) {
        // Save the match before it starts, so the results have something to belong to. Games with
        // guests aren't saved.
        s.handshakeTimer = s.clearTimer(s.handshakeTimer);
        s.match = s.pendingProposal;
        s.pendingProposal = null;
        s.set.adoptSetFromMatch();
        if (s.match.persisted) {
          if (s.setId) {
            await s.db.insertDuelSet({
              id: s.setId,
              format: s.setFormat,
              playerA: s.match.playerA,
              playerB: s.match.playerB,
            });
          }
          // The persisted match-level source reads 'console'.
          await s.set.insertMatchRow(s.match, {
            source: s.matchInvolvesCapture() ? 'console' : 'clone',
          });
        }
        await s.queueChannel?.send({
          kind: 'start',
          to: s.match.playerB,
          matchId: s.match.matchId,
        });
        await enterMatch();
      } else if (
        message.kind === 'start' &&
        message.to === s.userId &&
        s.match &&
        message.matchId === s.match.matchId &&
        s.phase === 'starting'
      ) {
        s.handshakeTimer = s.clearTimer(s.handshakeTimer);
        await enterMatch();
      }
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function enterMatch(): Promise<void> {
    if (!s.match) return;
    s.phase = 'starting';
    s.notice = null;
    s.emit();
    // Inputs go straight from browser to browser when they can. Everything else goes through
    // Supabase.
    const channel = withPeerRelay(s.realtime.joinMatch(s.match.matchId), {
      selfId: s.userId,
      peerId: s.match.playerA === s.userId ? s.match.playerB : s.match.playerA,
      initiator: s.match.playerA === s.userId,
      connector: s.peerConnector,
      onTransport: (t) => {
        s.matchTransport = t;
      },
    });
    s.matchChannel = channel;
    channel.onMessage((message) => void s.play.onMatchMessage(message));
    await s.queueChannel?.leave();
    s.queueChannel = null;
    // They agreed to play and then vanished.
    s.startingTimer = s.timers.setTimeout(
      () => {
        s.startingTimer = null;
        if (s.phase === 'starting' && !s.opponentReady) {
          void requeue(duelCopy.neverArrived);
        }
      },
      s.matchInvolvesCapture() ? STARTING_TIMEOUT_CAPTURE_MS : STARTING_TIMEOUT_MS,
    );
    s.play.maybeBeginPlay();
  }

  /** Puts them back in the queue when the other player never showed up. */
  async function requeue(reason: string): Promise<void> {
    if (!s.myTicket || !s.queueChannelFactory || s.startLevel === null) {
      s.setError(reason);
      return;
    }
    const oldChannel = s.matchChannel;
    s.matchChannel = null;
    s.matchTransport = null;
    if (oldChannel) void oldChannel.leave().catch(() => {});
    s.match = null;
    s.pendingProposal = null;
    s.handshakeTimer = s.clearTimer(s.handshakeTimer);
    s.startingTimer = s.clearTimer(s.startingTimer);
    s.opponent = null;
    s.opponentReady = false;
    s.readySent = false;
    s.readyEchoed = false;
    s.goAt = null;
    s.goSent = false;
    s.notice = reason;
    s.myTicket = { ...s.myTicket, joinedAt: s.now() };
    s.queueChannel = s.queueChannelFactory();
    s.queueChannel.onSync((payloads) => void onQueueSync(payloads));
    s.queueChannel.onMessage((msg) => void onQueueMessage(msg));
    s.phase = 'queued';
    s.lastTickets = [s.myTicket];
    s.queueSize = 1;
    s.aloneSince = s.now();
    scheduleRecheck();
    s.emit();
    await s.queueChannel.track(s.myTicket);
  }

  return { join, joinChallenge, makeTicket };
}
