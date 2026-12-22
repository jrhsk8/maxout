/** Empty stand-ins for tests that show a match. */

import type { DuelChannel, DuelRealtime, DuelViewDb } from '../duel/index.js';

export function fakeDuelViewDb(overrides: Partial<DuelViewDb> = {}): DuelViewDb {
  return {
    async getDuelConfig() {
      return { allowGuestRanked: false };
    },
    async getUsername() {
      return null;
    },
    async claimUsername(userId, username) {
      return { userId, username, createdAt: '2026-07-03T00:00:00Z' };
    },
    async getUsernames() {
      return new Map();
    },
    async getPlayerTags() {
      return new Map();
    },
    async getPlayerProfiles() {
      return new Map();
    },
    async grantTag() {},
    async revokeTag() {},
    async isAdmin() {
      return false;
    },
    async getPlayerGrants() {
      return { isPro: false, admin: false, adminEligible: true, ownerAdmin: false };
    },
    async setComp() {},
    async setAdmin() {},
    async getPlayerProfileStats() {
      return {
        puzzleRating: null,
        rank: null,
        ratedCount: 0,
        solved: 0,
        accuracy: [],
        puzzleTrend: [],
        solo: {
          best: null,
          reachedLevel: null,
          maxouts: 0,
          rollovers: 0,
          startLevel: null,
          games: 0,
          lines: 0,
        },
        pbTrend: [],
        pal: { best: null, bestLines: 0, games: 0 },
      };
    },
    async getDuelRating() {
      return null;
    },
    async getPlayerDuelRecord() {
      return { wins: 0, losses: 0, pending: 0 };
    },
    async applyDuelRating() {
      return true;
    },
    async insertDuelMatch() {},
    async getDuelMatch() {
      return null;
    },
    async insertDuelResult() {},
    async updateDuelResult() {},
    async getUserDuelMatches() {
      return [];
    },
    async getUserDuelSets() {
      return [];
    },
    async getRecentDuelSeeds() {
      return [];
    },
    async getDuelLeaderboard() {
      return [];
    },
    async getDuelSelfRank() {
      return null;
    },
    async listBotPersonas() {
      return [];
    },
    async listBotGameMeta() {
      return [];
    },
    async getBotGame() {
      return null;
    },
    async insertDuelSet() {},
    async updateDuelSet() {},
    async getDuelSet() {
      return null;
    },
    ...overrides,
  };
}

export function inertDuelRealtime(): DuelRealtime {
  const channel: DuelChannel = {
    async track() {},
    onSync() {},
    async send() {},
    onMessage() {},
    async leave() {},
  };
  return {
    joinQueue: () => channel,
    joinMatch: () => channel,
    joinChallenge: () => channel,
    joinLive: () => channel,
    joinSite: () => channel,
  };
}
