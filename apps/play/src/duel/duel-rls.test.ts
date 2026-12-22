/**
 * Live RLS integration test for the duel tables: pins the ranked gate, own-row result submission,
 * claim-once usernames, and the public reads.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';

import {
  createDataAccess,
  createDuelAccess,
  type Glicko,
  UsernameAlreadySetError,
  UsernameTakenError,
} from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

const admin: SupabaseClient | null = rlsConfigured ? rlsAdminClient() : null;

const createdUserIds: string[] = [];
const createdMatchIds: string[] = [];
const createdSetIds: string[] = [];
const createdAdminEmails: string[] = [];

afterAll(async () => {
  if (!admin) return;
  for (const id of createdMatchIds) {
    await admin.from('duel_matches').delete().eq('id', id);
  }
  for (const id of createdSetIds) {
    await admin.from('duel_sets').delete().eq('id', id);
  }
  for (const email of createdAdminEmails) {
    await admin.from('admin_emails').delete().eq('email', email);
  }
  for (const id of createdUserIds) {
    await admin.from('duel_ratings').delete().eq('user_id', id);
    await admin.from('user_handles').delete().eq('user_id', id);
    await admin.from('player_tags').delete().eq('user_id', id);
    await admin.from('user_ratings').delete().eq('user_id', id);
    await admin.auth.admin.deleteUser(id);
  }
});

async function makeAdminUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `duel-admin-${Date.now()}-${createdUserIds.length}@example.test`;
  const password = 'Test-pw-123456';
  const created = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user!.id;
  createdUserIds.push(userId);
  const inserted = await admin!.from('admin_emails').insert({ email, note: 'duel-rls test' });
  if (inserted.error) throw new Error(inserted.error.message);
  createdAdminEmails.push(email);

  const client = rlsAnonClient();
  const signin = await client.auth.signInWithPassword({ email, password });
  if (signin.error) throw new Error(signin.error.message);
  return { client, userId };
}

async function makeSignedInUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `duel-${Date.now()}-${createdUserIds.length}@example.test`;
  const password = 'Test-pw-123456';
  const created = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user!.id;
  createdUserIds.push(userId);

  const client = rlsAnonClient();
  const signin = await client.auth.signInWithPassword({ email, password });
  if (signin.error) throw new Error(signin.error.message);
  return { client, userId };
}

async function makeAnonymousUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const client = rlsAnonClient();
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw new Error(error.message);
  createdUserIds.push(data.user!.id);
  return { client, userId: data.user!.id };
}

const seedGlicko: Glicko = { rating: 1500, deviation: 350, volatility: 0.06 };

const matchFor = (id: string, playerA: string, playerB: string) => ({
  id,
  seed: 'CAFE01',
  startLevel: 18,
  playerA,
  playerB,
  ratings: { a: seedGlicko, b: seedGlicko },
});

describe.skipIf(!rlsConfigured)('Duel tables RLS (live Supabase)', () => {
  it('gates username claims to linked accounts and enforces claim-once uniqueness', async () => {
    const linked = await makeSignedInUser();
    const username = `rls-${Date.now().toString(36)}`;

    const claimed = await createDuelAccess(linked.client).claimUsername(linked.userId, username);
    expect(claimed.username).toBe(username);

    const linkedDuel = createDuelAccess(linked.client);
    await expect(
      linkedDuel.claimUsername(linked.userId, username.toUpperCase()),
    ).resolves.toMatchObject({
      username,
    });
    await expect(linkedDuel.claimUsername(linked.userId, `${username}x`)).rejects.toThrow(
      UsernameAlreadySetError,
    );

    const rival = await makeSignedInUser();
    await expect(
      createDuelAccess(rival.client).claimUsername(rival.userId, username.toUpperCase()),
    ).rejects.toThrow(UsernameTakenError);

    const anon = await makeAnonymousUser();
    const anonDuel = createDuelAccess(anon.client);
    const config = await anonDuel.getDuelConfig();
    const anonClaim = anonDuel.claimUsername(anon.userId, `anon-${Date.now().toString(36)}`);
    if (config.allowGuestRanked) {
      await expect(anonClaim).resolves.toMatchObject({ userId: anon.userId });
    } else {
      await expect(anonClaim).rejects.toThrow(/claimUsername failed/);
    }

    const read = await createDuelAccess(rival.client).getUsernames([linked.userId]);
    expect(read.get(linked.userId)).toBe(username);
  });

  it('lets a participant create a match, each side submit only its own result, and anyone read both', async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    const duelA = createDuelAccess(a.client);
    const duelB = createDuelAccess(b.client);
    const matchId = crypto.randomUUID();
    createdMatchIds.push(matchId);

    await duelA.insertDuelMatch(matchFor(matchId, a.userId, b.userId));

    const outsider = await makeSignedInUser();
    await expect(
      createDuelAccess(outsider.client).insertDuelMatch(
        matchFor(crypto.randomUUID(), a.userId, b.userId),
      ),
    ).rejects.toThrow(/insertDuelMatch failed/);

    // Each side inserts its OWN result; a write claiming the other's row fails.
    const result = {
      matchId,
      inputs: 'AAAA',
      score: 1000,
      lines: 4,
      level: 19,
      endReason: 'topout' as const,
    };
    await duelA.insertDuelResult({ ...result, userId: a.userId });
    await expect(duelA.insertDuelResult({ ...result, userId: b.userId })).rejects.toThrow(
      /insertDuelResult failed/,
    );
    await duelB.insertDuelResult({ ...result, userId: b.userId, score: 900 });

    await duelA.updateDuelResult(matchId, a.userId, { verifiedOpponent: true });
    // The database ignores this and doesn't give an error.
    await duelA.updateDuelResult(matchId, b.userId, { verifiedOpponent: true });

    const record = await duelB.getDuelMatch(matchId);
    const rowA = record?.results.find((r) => r.userId === a.userId);
    const rowB = record?.results.find((r) => r.userId === b.userId);
    expect(rowA?.verifiedOpponent).toBe(true);
    expect(rowB?.verifiedOpponent).toBe(false);
    // The log round-trips through the compressed column: stored as inputs_gz, decompressed on read,
    // so replays keep working.
    expect(rowA?.inputs).toBe('AAAA');

    const publicRead = await createDuelAccess(outsider.client).getDuelMatch(matchId);
    expect(publicRead?.results).toHaveLength(2);
    expect(publicRead?.results.map((r) => r.score).sort((x, y) => x - y)).toEqual([900, 1000]);
  });

  it('lets a participant open a Bo3 set, both sides bump it, outsiders read but cannot write', async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    const duelA = createDuelAccess(a.client);
    const duelB = createDuelAccess(b.client);
    const setId = crypto.randomUUID();
    createdSetIds.push(setId);

    await duelA.insertDuelSet({ id: setId, format: 'bo3', playerA: a.userId, playerB: b.userId });

    const outsider = await makeSignedInUser();
    await expect(
      createDuelAccess(outsider.client).insertDuelSet({
        id: crypto.randomUUID(),
        format: 'bo3',
        playerA: a.userId,
        playerB: b.userId,
      }),
    ).rejects.toThrow(/insertDuelSet failed/);

    await duelA.updateDuelSet(setId, { aWins: 1 });
    await duelB.updateDuelSet(setId, { aWins: 1, bWins: 1 });

    // The database ignores this and doesn't give an error.
    await createDuelAccess(outsider.client).updateDuelSet(setId, { aWins: 99 });

    const g1 = crypto.randomUUID();
    const g2 = crypto.randomUUID();
    createdMatchIds.push(g1, g2);
    await duelA.insertDuelMatch({ ...matchFor(g1, a.userId, b.userId), setId, gameNumber: 1 });
    await duelA.insertDuelMatch({ ...matchFor(g2, a.userId, b.userId), setId, gameNumber: 2 });

    const record = await createDuelAccess(outsider.client).getDuelSet(setId);
    expect(record?.set.format).toBe('bo3');
    expect(record?.set.aWins).toBe(1);
    expect(record?.set.bWins).toBe(1); // outsider's 99 was dropped
    expect(record?.games.map((g) => g.match.gameNumber)).toEqual([2, 1]); // newest first

    const historyA = await duelA.getUserDuelSets(a.userId);
    expect(historyA.some((s) => s.set.id === setId)).toBe(true);
  });

  it('refuses every direct duel rating write; only the capped RPC moves a rating', async () => {
    const a = await makeSignedInUser();
    const duelA = createDuelAccess(a.client);

    // A direct write to the caller's OWN row is refused outright.
    const direct = await a.client
      .from('duel_ratings')
      .insert({ user_id: a.userId, rating: 3000, deviation: 50, volatility: 0.06, games: 1 });
    expect(direct.error).not.toBeNull();
    expect(await duelA.getDuelRating(a.userId)).toBeNull();

    // The RPC path still works, but one game moves a rating 160 at most.
    const b = await makeSignedInUser();
    const matchId = crypto.randomUUID();
    createdMatchIds.push(matchId);
    await duelA.insertDuelMatch(matchFor(matchId, a.userId, b.userId));
    await duelA.insertDuelResult({
      matchId,
      userId: a.userId,
      inputs: 'AAAA',
      score: 1000,
      lines: 4,
      level: 19,
      endReason: 'topout',
    });
    const forged: Glicko = { rating: 3000, deviation: 350, volatility: 0.06 };
    await expect(duelA.applyDuelRating(matchId, a.userId, forged)).resolves.toBe(true);
    expect((await duelA.getDuelRating(a.userId))?.rating).toBe(1660);

    const reset = await a.client
      .from('duel_results')
      .update({ rating_after: null })
      .eq('match_id', matchId)
      .eq('user_id', a.userId);
    expect(reset.error).not.toBeNull();
    await expect(duelA.applyDuelRating(matchId, a.userId, forged)).resolves.toBe(false);
    expect((await duelA.getDuelRating(a.userId))?.rating).toBe(1660);
  });

  it('rejects an offensive username at the DB (Layer 1), bypassing the client mirror', async () => {
    const user = await makeSignedInUser();

    const banned = await user.client
      .from('user_handles')
      .insert({ user_id: user.userId, handle: 'sh1t-lord' });
    expect(banned.error).not.toBeNull();
    expect(banned.error?.message.toLowerCase()).not.toContain('shit');

    const clean = `ok-${Date.now().toString(36)}`;
    const ok = await user.client
      .from('user_handles')
      .insert({ user_id: user.userId, handle: clean });
    expect(ok.error).toBeNull();
    expect(await createDuelAccess(user.client).getUsername(user.userId)).toMatchObject({
      username: clean,
    });
  });

  it('lets an admin delete any username (Layer 3); a non-admin delete is a silent no-op', async () => {
    const owner = await makeSignedInUser();
    const ownerDuel = createDuelAccess(owner.client);
    const username = `zap-${Date.now().toString(36)}`;
    await ownerDuel.claimUsername(owner.userId, username);

    // A rating stands in for the match history that must survive a username wipe.
    await admin!.from('duel_ratings').insert({
      user_id: owner.userId,
      rating: 1700,
      deviation: 300,
      volatility: 0.06,
      games: 3,
    });

    // A non-admin cannot delete someone else's username.
    const rival = await makeSignedInUser();
    await createDuelAccess(rival.client).deleteUsername(owner.userId);
    expect(await ownerDuel.getUsername(owner.userId)).toMatchObject({ username });

    // An allowlisted admin session deletes it; the public read now returns null.
    const adminUser = await makeAdminUser();
    await createDuelAccess(adminUser.client).deleteUsername(owner.userId);
    expect(await ownerDuel.getUsername(owner.userId)).toBeNull();

    const reclaimed = `zap2-${Date.now().toString(36)}`;
    await expect(ownerDuel.claimUsername(owner.userId, reclaimed)).resolves.toMatchObject({
      username: reclaimed,
    });
    expect((await ownerDuel.getDuelRating(owner.userId))?.rating).toBe(1700);
  });

  it('grants player badges admin-only, readable by everyone; a non-admin grant is refused', async () => {
    const target = await makeSignedInUser();
    const targetDuel = createDuelAccess(target.client);

    await expect(targetDuel.grantTag(target.userId, 'developer')).rejects.toThrow(
      /row-level security/,
    );
    expect((await targetDuel.getPlayerTags([target.userId])).get(target.userId)).toBeUndefined();

    const adminUser = await makeAdminUser();
    const adminDuel = createDuelAccess(adminUser.client);
    await adminDuel.grantTag(target.userId, 'developer');
    await adminDuel.grantTag(target.userId, 'ctwc-winner');

    const anon = createDuelAccess(rlsAnonClient());
    const read = await anon.getPlayerTags([target.userId]);
    expect(new Set(read.get(target.userId))).toEqual(new Set(['developer', 'ctwc-winner']));

    await adminDuel.revokeTag(target.userId, 'developer');
    expect(new Set((await anon.getPlayerTags([target.userId])).get(target.userId))).toEqual(
      new Set(['ctwc-winner']),
    );
  });

  it("reads another player's public profile aggregates past own-row RLS", async () => {
    const target = await makeSignedInUser();
    const seeded = await admin!
      .from('user_ratings')
      .insert({ user_id: target.userId, rating: 1650, deviation: 90, volatility: 0.06 });
    expect(seeded.error).toBeNull();

    const anon = createDataAccess(rlsAnonClient());
    const stats = await anon.getPlayerProfileStats(target.userId);
    expect(stats.puzzleRating).toBe(1650);
    expect(stats.rank).not.toBeNull();
    expect(stats.rank!.total).toBeGreaterThanOrEqual(1);
    expect(stats.ratedCount).toBe(0);
    expect(stats.solo.best).toBeNull();

    expect(await anon.getUserRating(target.userId)).toBeNull();
  });
});
