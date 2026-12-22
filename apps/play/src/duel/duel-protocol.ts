/** How two players find each other, agree on a seed, and what they send. */

import type { DuelFormat, DuelFormatChoice, Glicko, PlayerTag } from '@trainer/data';
import { agreedFormat, DUEL_CAP_LEVEL, formatsCompatible, isDuelFormat } from '@trainer/data';
import { randomV4SafeSeed, regionOption } from '@trainer/game';

import type { CaptureEvent, DuelSource } from './capture-duel.js';

/** A ticket's queue-time format choice, defaulting to Bo1. */
function ticketFormat(t: { format?: DuelFormatChoice }): DuelFormatChoice {
  return t.format ?? 'bo1';
}

/**
 * What each queued player tracks into the queue channel's presence. Other browsers read this, and
 * some are on an older version of the site, so a field here can't be renamed. `handle` is the
 * username.
 */
export interface QueueTicket {
  userId: string;
  handle: string;
  /** The player's conferred identity badges, so the opponent can show them. */
  tags?: PlayerTag[];
  /** 1500 if they've never played. */
  glicko: Glicko;
  /** Queue-join time (ms epoch), which is the pairing order. */
  joinedAt: number;
  /** The player's recent duel seeds, so the assigned seed avoids both windows. */
  recentSeeds: string[];
  isAnonymous?: boolean;
  source?: DuelSource;
  allowBots?: boolean;
  /** Best-of-N format choice: a concrete format or 'any' (pairs with either). */
  format?: DuelFormatChoice;
}

export interface MatchProposal {
  matchId: string;
  seed: string;
  startLevel: number;
  playerA: string;
  playerB: string;
  ratings: { a: Glicko; b: Glicko };
  handles: { a: string; b: string };
  /** Each side's conferred identity badges, for the opponent's nameplate. */
  tags: { a: PlayerTag[]; b: PlayerTag[] };
  rated: boolean;
  format: DuelFormat;
  setId: string;
  /** False when a guest is playing. The database won't save games for them. */
  persisted: boolean;
  /** How each side plays: capture sides stream OCR events, not inputs. */
  sources: { a: DuelSource; b: DuelSource };
  /** Only set to 'pal', and only in friendlies. */
  region?: 'ntsc' | 'pal';
  /** Friendlies can stop at a level. */
  cap?: number;
}

/** Old pages don't send it, and those are always NTSC. */
export function proposalRegion(p: { region?: 'ntsc' | 'pal' }): 'ntsc' | 'pal' {
  return p.region ?? 'ntsc';
}

export function proposalCap(p: { cap?: number }): number {
  return p.cap ?? DUEL_CAP_LEVEL;
}

// --- What anonymous-ness means for a duel ---

export function guestBlockedFromRanked(
  user: { isAnonymous: boolean },
  config: { allowGuestRanked: boolean },
): boolean {
  return user.isAnonymous && !config.allowGuestRanked;
}

/** Are this match's rows recorded? */
export function duelPersisted(a: { isAnonymous?: boolean }, b: { isAnonymous?: boolean }): boolean {
  return !a.isAnonymous && !b.isAnonymous;
}

export type QueueMessage =
  | { kind: 'propose'; to: string; proposal: MatchProposal }
  | { kind: 'accept'; to: string; matchId: string }
  | { kind: 'start'; to: string; matchId: string };

export type MatchMessage =
  | { kind: 'ready'; from: string; glicko?: Glicko }
  /** Both sides start when the clock reaches `at`. */
  | { kind: 'go'; from: string; at: number }
  /** Starts the next game of a set. */
  | {
      kind: 'next-game';
      from: string;
      matchId: string;
      seed: string;
      gameNumber: number;
      ratings: { a: Glicko; b: Glicko };
    }
  /** What the two browsers send each other to connect directly. */
  | { kind: 'rtc-signal'; from: string; to: string; payload: unknown }
  /** A chunk of controller bytes for the opponent's live view. */
  | { kind: 'frames'; from: string; start: number; bytes: string }
  /** A capture side's state snapshots. */
  | { kind: 'capture-events'; from: string; start: number; events: CaptureEvent[] }
  /**
   * The whole game so far. Someone who just started watching needs it, and it fixes anything that
   * got lost.
   */
  | { kind: 'sync'; from: string; inputs: string }
  /** The game ended. Has the whole replay, so the other side can check it. */
  | {
      kind: 'finished';
      from: string;
      score: number;
      lines: number;
      level: number;
      endReason: 'topout' | 'capped';
      /** Clone side sends a base64 input log. */
      inputs: string;
      /** Missing on old pages. */
      source?: DuelSource;
    }
  /** The sender verified the receiver's log AND its `verified_opponent` flag write confirmed. */
  | { kind: 'verified'; from: string }
  | { kind: 'abandoned'; from: string }
  | { kind: 'rematch'; from: string };

// These come straight from other people's browsers, so check everything.

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isGlicko(v: unknown): v is Glicko {
  return (
    isRecord(v) &&
    typeof v.rating === 'number' &&
    typeof v.deviation === 'number' &&
    typeof v.volatility === 'number'
  );
}

function isRatingsPair(v: unknown): v is { a: Glicko; b: Glicko } {
  return isRecord(v) && isGlicko(v.a) && isGlicko(v.b);
}

function isMatchProposal(v: unknown): v is MatchProposal {
  return (
    isRecord(v) &&
    typeof v.matchId === 'string' &&
    typeof v.seed === 'string' &&
    typeof v.startLevel === 'number' &&
    typeof v.playerA === 'string' &&
    typeof v.playerB === 'string' &&
    isRatingsPair(v.ratings) &&
    isRecord(v.handles) &&
    typeof (v.handles as Record<string, unknown>).a === 'string' &&
    typeof (v.handles as Record<string, unknown>).b === 'string' &&
    isRecord(v.tags) &&
    typeof v.rated === 'boolean' &&
    isDuelFormat(v.format) &&
    typeof v.setId === 'string' &&
    typeof v.persisted === 'boolean' &&
    isRecord(v.sources) &&
    (v.region === undefined || v.region === 'ntsc' || v.region === 'pal') &&
    (v.cap === undefined ||
      (typeof v.cap === 'number' && Number.isInteger(v.cap) && v.cap >= 1 && v.cap <= 49))
  );
}

export function isDuelMessage(value: unknown): value is QueueMessage | MatchMessage {
  if (!isRecord(value)) return false;
  const m = value;
  switch (m.kind) {
    case 'propose':
      return typeof m.to === 'string' && isMatchProposal(m.proposal);
    case 'accept':
    case 'start':
      return typeof m.to === 'string' && typeof m.matchId === 'string';
    case 'ready':
      return typeof m.from === 'string' && (m.glicko === undefined || isGlicko(m.glicko));
    case 'go':
      return typeof m.from === 'string' && typeof m.at === 'number';
    case 'next-game':
      return (
        typeof m.from === 'string' &&
        typeof m.matchId === 'string' &&
        typeof m.seed === 'string' &&
        typeof m.gameNumber === 'number' &&
        isRatingsPair(m.ratings)
      );
    case 'rtc-signal':
      return typeof m.from === 'string' && typeof m.to === 'string';
    case 'frames':
      return (
        typeof m.from === 'string' && typeof m.start === 'number' && typeof m.bytes === 'string'
      );
    case 'capture-events':
      return typeof m.from === 'string' && typeof m.start === 'number' && Array.isArray(m.events);
    case 'sync':
      return typeof m.from === 'string' && typeof m.inputs === 'string';
    case 'finished':
      return (
        typeof m.from === 'string' &&
        typeof m.score === 'number' &&
        typeof m.lines === 'number' &&
        typeof m.level === 'number' &&
        (m.endReason === 'topout' || m.endReason === 'capped') &&
        typeof m.inputs === 'string'
      );
    case 'verified':
    case 'abandoned':
    case 'rematch':
      return typeof m.from === 'string';
    default:
      return false;
  }
}

export interface LiveSide {
  /** The player's account id, so a watcher can follow them across matches. */
  userId: string;
  handle: string;
  /** The player's duel (ranked) rating, for the feature-match sort. */
  rating: number;
  isBot?: boolean;
}

export interface LiveMatchEntry {
  matchId: string;
  startLevel: number;
  rated: boolean;
  /** Both players, in the match's A-then-B order. */
  sides: [LiveSide, LiveSide];
}

export const DUEL_BAND_START = 200;
/** How fast each player's band half-width grows while they wait. */
export const DUEL_BAND_WIDEN_PER_SEC = 40;

export function bandWidth(waitedMs: number): number {
  return DUEL_BAND_START + (DUEL_BAND_WIDEN_PER_SEC * Math.max(0, waitedMs)) / 1000;
}

/** Both players' widened bands cover the rating gap between them. */
function inBand(a: QueueTicket, b: QueueTicket, nowMs: number): boolean {
  const gap = Math.abs(a.glicko.rating - b.glicko.rating);
  return gap <= Math.min(bandWidth(nowMs - a.joinedAt), bandWidth(nowMs - b.joinedAt));
}

/** Friends already picked each other, so their ratings don't matter. */
export interface PairingOptions {
  ignoreBands?: boolean;
}

/** Their ratings have to be close enough and they have to want the same format. */
function pairable(a: QueueTicket, b: QueueTicket, nowMs: number, options: PairingOptions): boolean {
  return (
    (options.ignoreBands === true || inBand(a, b, nowMs)) &&
    formatsCompatible(ticketFormat(a), ticketFormat(b))
  );
}

/** Null when nobody is close enough yet. */
export function pickPair(
  tickets: readonly QueueTicket[],
  nowMs: number,
  options: PairingOptions = {},
): [QueueTicket, QueueTicket] | null {
  if (tickets.length < 2) return null;
  const sorted = [...tickets].sort(
    (a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId),
  );
  for (let i = 0; i < sorted.length - 1; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      // Two tabs with the same account can't play each other.
      if (sorted[i].userId === sorted[j].userId) continue;
      if (pairable(sorted[i], sorted[j], nowMs, options)) return [sorted[i], sorted[j]];
    }
  }
  return null;
}

export function pairingRole(
  selfId: string,
  tickets: readonly QueueTicket[],
  nowMs: number,
  options: PairingOptions = {},
): 'initiate' | 'await' | 'idle' {
  const pair = pickPair(tickets, nowMs, options);
  if (!pair) return 'idle';
  const [a, b] = pair;
  if (a.userId !== selfId && b.userId !== selfId) return 'idle';
  const initiator = a.userId < b.userId ? a : b;
  return initiator.userId === selfId ? 'initiate' : 'await';
}

/** Pick a fresh 6-hex-digit Gym seed avoiding both players' recent-seed windows. */
export function pickSeed(avoid: ReadonlySet<string>, random: () => number): string {
  let seed = '';
  for (let tries = 0; tries < 32; tries++) {
    seed = randomV4SafeSeed(random);
    if (!avoid.has(seed)) return seed;
  }
  return seed;
}

export function buildProposal(
  self: QueueTicket,
  opponent: QueueTicket,
  startLevel: number,
  ids: { uuid: () => string; random: () => number },
  opts: { rated?: boolean; region?: 'ntsc' | 'pal'; cap?: number } = {},
): MatchProposal {
  const avoid = new Set([...self.recentSeeds, ...opponent.recentSeeds]);
  return {
    matchId: ids.uuid(),
    seed: pickSeed(avoid, ids.random),
    startLevel,
    playerA: self.userId,
    playerB: opponent.userId,
    ratings: { a: self.glicko, b: opponent.glicko },
    handles: { a: self.handle, b: opponent.handle },
    tags: { a: self.tags ?? [], b: opponent.tags ?? [] },
    rated: opts.rated ?? true,
    // The database won't save games for guests.
    persisted: duelPersisted(self, opponent),
    sources: { a: self.source ?? 'clone', b: opponent.source ?? 'clone' },
    // The agreed format: the non-'any' side wins, two 'any' default to Bo1.
    format: agreedFormat(ticketFormat(self), ticketFormat(opponent)),
    setId: ids.uuid(),
    // Leave it out for NTSC, because old pages don't know about it.
    ...regionOption(opts.region === 'pal'),
    // Same here. Only sent when there's a limit.
    ...(opts.cap !== undefined && opts.cap !== DUEL_CAP_LEVEL ? { cap: opts.cap } : {}),
  };
}

/** The winner's userId by final score, or null on a draw. */
export function duelWinner(
  a: { userId: string; score: number },
  b: { userId: string; score: number },
): string | null {
  if (a.score > b.score) return a.userId;
  if (b.score > a.score) return b.userId;
  return null;
}
