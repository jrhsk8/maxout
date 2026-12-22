/** The Leaderboard page. */

import { useEffect, useState } from 'react';

import type {
  BotPersonaRecord,
  DataAccess,
  DuelLeaderboardEntry,
  PlayerDuelRecord,
  PlayerTag,
  PuzzleLeaderboardEntry,
  PuzzleLeaderboardSelf,
  SoloLeaderboardEntry,
  SoloLeaderboardSelf,
} from '@trainer/data';

import { leaderboardCopy } from '../copy/leaderboard.js';
import { MODE_WORDS } from '../copy/shared.js';
import { NameLink } from '../identity/NameLink.js';
import { NameRow } from '../identity/NameRow.js';
import { DataTable, type DataTableColumn } from '../tables/DataTable.js';
import { fmt } from '../tables/format.js';
import { BotTag } from '../tags/BotTag.js';

/** The three boards; exactly one is active. */
export type LeaderboardTab = 'solo' | 'ranked' | 'puzzle';

const TAB_DEFS: readonly { tab: LeaderboardTab; label: string }[] = [
  { tab: 'solo', label: MODE_WORDS.solo },
  { tab: 'ranked', label: MODE_WORDS.ranked },
  { tab: 'puzzle', label: MODE_WORDS.puzzles },
];

export type LeaderboardDb = Pick<
  DataAccess,
  | 'getSoloLeaderboard'
  | 'getSoloRank'
  | 'getPuzzleLeaderboard'
  | 'getPuzzleLeaderboardSelf'
  | 'getUsernames'
  | 'getPlayerTags'
  | 'getPlayerProfiles'
>;

export type LeaderboardDuelDb = Pick<
  DataAccess,
  'getDuelLeaderboard' | 'getDuelSelfRank' | 'getPlayerDuelRecord' | 'listBotPersonas'
>;

export interface LeaderboardProps {
  db: LeaderboardDb;
  userId: string;
  duelDb?: LeaderboardDuelDb;
  /** Opens a human player's profile hub; absent leaves rows non-navigating. */
  onOpenProfile?: (userId: string, username: string) => void;
  /** Opens a bot's public profile at /bot/{key}; absent leaves bot rows non-navigating. */
  onOpenBot?: (key: string) => void;
  initialTab?: LeaderboardTab;
  /** Fires when the viewer switches boards, so the shell can persist it. */
  onTabChange?: (tab: LeaderboardTab) => void;
}

const UNKNOWN_USERNAME = '(unknown)';

interface Identity {
  username: string;
  tags: PlayerTag[];
  country: string | null;
}

async function resolveIdentities(
  db: Pick<LeaderboardDb, 'getUsernames' | 'getPlayerTags' | 'getPlayerProfiles'>,
  ids: readonly string[],
): Promise<Map<string, Identity>> {
  const [usernames, tags, profiles] = await Promise.all([
    db.getUsernames(ids),
    db.getPlayerTags(ids),
    db.getPlayerProfiles(ids),
  ]);
  const map = new Map<string, Identity>();
  for (const id of ids) {
    map.set(id, {
      username: usernames.get(id) ?? UNKNOWN_USERNAME,
      tags: tags.get(id) ?? [],
      country: profiles.get(id)?.country ?? null,
    });
  }
  return map;
}

function useBoardLoad<Row, Self>({
  active,
  onStart,
  fetchRows,
  fetchSelf,
  onLoaded,
  setRows,
  setError,
  deps,
}: {
  active: boolean;
  onStart?: () => void;
  fetchRows: () => Promise<Row[]>;
  fetchSelf: () => Promise<Self | null>;
  onLoaded: (rows: Row[], self: Self | null, isAlive: () => boolean) => Promise<void> | void;
  setRows: (rows: Row[]) => void;
  setError: (message: string | null) => void;
  deps: readonly unknown[];
}) {
  useEffect(() => {
    if (!active) return;
    let alive = true;
    onStart?.();
    setError(null);
    void (async () => {
      try {
        const [rows, self] = await Promise.all([fetchRows(), fetchSelf()]);
        if (!alive) return;
        await onLoaded(rows, self, () => alive);
      } catch (e) {
        if (alive) {
          setError(e instanceof Error ? e.message : String(e));
          setRows([]);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps is the caller's own list, one per tab
  }, deps);
}

function TabSelector({
  tab,
  onSelect,
}: {
  tab: LeaderboardTab;
  onSelect: (tab: LeaderboardTab) => void;
}) {
  return (
    <div
      className="mode-seg"
      role="tablist"
      aria-label={leaderboardCopy.tabSelectorLabel}
      data-testid="leaderboard-tab-seg"
    >
      {TAB_DEFS.map(({ tab: t, label }) => {
        const active = tab === t;
        return (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={active}
            className={`mode-seg-btn mode-${t}${active ? ' is-active' : ''}`}
            onClick={() => onSelect(t)}
          >
            {active ? <span className="mode-dot" aria-hidden="true" /> : null}
            <span className="mode-seg-label">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

function PlayerCell({
  userId,
  identity,
  isMe,
  onSelect,
}: {
  userId: string;
  identity: Identity | undefined;
  isMe: boolean;
  onSelect?: (userId: string, username: string) => void;
}) {
  const username = identity?.username ?? UNKNOWN_USERNAME;
  return (
    <NameRow
      country={identity?.country ?? null}
      tags={identity?.tags ?? []}
      username={
        onSelect ? (
          <NameLink
            label={username}
            // If we couldn't find their name, there's no page to link to.
            href={identity ? `/player/${username}` : undefined}
            onOpen={() => onSelect(userId, username)}
          />
        ) : (
          <span className="opp-name">{username}</span>
        )
      }
    >
      {isMe ? <span className="chip-tag">{leaderboardCopy.youChip}</span> : null}
    </NameRow>
  );
}

function BotCell({
  botKey,
  name,
  onSelect,
}: {
  botKey: string;
  name: string;
  onSelect?: (key: string) => void;
}) {
  return (
    <span className="name-row">
      {onSelect ? (
        <NameLink label={name} href={`/bot/${botKey}`} onOpen={() => onSelect(botKey)} />
      ) : (
        <span className="opp-name">{name}</span>
      )}
      <BotTag />
    </span>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

interface SoloBoardRow {
  userId: string;
  rank: number;
  best: number;
  maxouts: number;
  rollovers: number;
  lines: number;
  games: number;
}

interface PuzzleBoardRow {
  userId: string;
  rank: number;
  rating: number;
  solved: number;
  accuracy: number;
}

type RankedDisplayRow =
  | { kind: 'human'; rank: number; entry: DuelLeaderboardEntry }
  | { kind: 'bot'; rank: number; persona: BotPersonaRecord }
  | {
      kind: 'self';
      rank: number;
      rating: number;
      games: number;
      record: PlayerDuelRecord | null;
      identity: Identity | undefined;
    };

interface RankedSelfRank {
  rank: number;
  total: number;
  rating: number;
  games: number;
}

function rankedRowRating(row: RankedDisplayRow): number {
  return row.kind === 'human' ? row.entry.rating : row.kind === 'bot' ? row.persona.rating : 0;
}

/** Merges humans and (when shown) bots into one rating-ordered top 50. */
function combineRankedRows(
  entries: DuelLeaderboardEntry[],
  bots: BotPersonaRecord[] | null,
  showBots: boolean,
  limit = 50,
): RankedDisplayRow[] {
  const humans: RankedDisplayRow[] = entries.map((entry) => ({ kind: 'human', rank: 0, entry }));
  const combined =
    !showBots || !bots
      ? humans
      : [
          ...humans,
          ...bots.map((persona): RankedDisplayRow => ({ kind: 'bot', rank: 0, persona })),
        ].sort((a, b) => rankedRowRating(b) - rankedRowRating(a));
  return combined.slice(0, limit).map((row, i) => ({ ...row, rank: i + 1 }));
}

export function Leaderboard({
  db,
  userId,
  duelDb,
  onOpenProfile,
  onOpenBot,
  initialTab = 'solo',
  onTabChange,
}: LeaderboardProps) {
  const [tab, setTab] = useState<LeaderboardTab>(initialTab);
  const [error, setError] = useState<string | null>(null);

  // --- Solo ---
  const [l39Only, setL39Only] = useState(false);
  const [soloRows, setSoloRows] = useState<SoloLeaderboardEntry[] | null>(null);
  const [soloSelf, setSoloSelf] = useState<SoloLeaderboardSelf | null>(null);
  const [soloIdentity, setSoloIdentity] = useState<Map<string, Identity>>(new Map());

  useBoardLoad<SoloLeaderboardEntry, SoloLeaderboardSelf>({
    active: tab === 'solo',
    onStart: () => setSoloRows(null),
    fetchRows: () => db.getSoloLeaderboard(50, l39Only),
    fetchSelf: () => db.getSoloRank(userId, l39Only),
    onLoaded: async (rows, self, isAlive) => {
      const ids = [...new Set([...rows.map((r) => r.userId), ...(self ? [self.userId] : [])])];
      const identity = await resolveIdentities(db, ids);
      if (!isAlive()) return;
      setSoloRows(rows);
      setSoloSelf(self);
      setSoloIdentity(identity);
    },
    setRows: setSoloRows,
    setError,
    deps: [tab, l39Only, db, userId],
  });

  // --- Ranked ---
  const [showBots, setShowBots] = useState(false);
  const [rankedRows, setRankedRows] = useState<DuelLeaderboardEntry[] | null>(duelDb ? null : []);
  const [rankedSelf, setRankedSelf] = useState<RankedSelfRank | null>(null);
  const [rankedSelfRecord, setRankedSelfRecord] = useState<PlayerDuelRecord | null>(null);
  const [rankedSelfIdentity, setRankedSelfIdentity] = useState<Identity | undefined>(undefined);
  const [bots, setBots] = useState<BotPersonaRecord[] | null>(null);

  useBoardLoad<DuelLeaderboardEntry, RankedSelfRank>({
    active: tab === 'ranked' && !!duelDb && rankedRows === null,
    fetchRows: () => duelDb!.getDuelLeaderboard(50),
    fetchSelf: () => duelDb!.getDuelSelfRank(userId),
    onLoaded: async (rows, self, isAlive) => {
      setRankedRows(rows);
      setRankedSelf(self);
      // Only needed if they aren't in the top 50.
      if (self && !rows.some((r) => r.userId === userId)) {
        const [record, identity] = await Promise.all([
          duelDb!.getPlayerDuelRecord(userId),
          resolveIdentities(db, [userId]),
        ]);
        if (!isAlive()) return;
        setRankedSelfRecord(record);
        setRankedSelfIdentity(identity.get(userId));
      }
    },
    setRows: setRankedRows,
    setError,
    deps: [tab, duelDb, db, userId, rankedRows],
  });

  useEffect(() => {
    if (!showBots || !duelDb || bots !== null) return;
    let alive = true;
    setError(null);
    void duelDb
      .listBotPersonas()
      .then((list) => {
        if (alive) setBots(list);
      })
      .catch((e) => {
        // Stays null if it failed, so trying again works.
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [showBots, duelDb, bots]);

  // --- Puzzles ---
  const [puzzleRows, setPuzzleRows] = useState<PuzzleLeaderboardEntry[] | null>(null);
  const [puzzleSelf, setPuzzleSelf] = useState<PuzzleLeaderboardSelf | null>(null);
  const [puzzleIdentity, setPuzzleIdentity] = useState<Map<string, Identity>>(new Map());

  useBoardLoad<PuzzleLeaderboardEntry, PuzzleLeaderboardSelf>({
    active: tab === 'puzzle' && puzzleRows === null,
    fetchRows: () => db.getPuzzleLeaderboard(50),
    fetchSelf: () => db.getPuzzleLeaderboardSelf(userId),
    onLoaded: async (rows, self, isAlive) => {
      const ids = [...new Set([...rows.map((r) => r.userId), ...(self ? [self.userId] : [])])];
      const identity = await resolveIdentities(db, ids);
      if (!isAlive()) return;
      setPuzzleRows(rows);
      setPuzzleSelf(self);
      setPuzzleIdentity(identity);
    },
    setRows: setPuzzleRows,
    setError,
    deps: [tab, db, userId, puzzleRows],
  });

  const selectTab = (next: LeaderboardTab) => {
    if (next === tab) return;
    setTab(next);
    onTabChange?.(next);
  };

  const playerColumn = <R extends { userId: string }>(
    identityOf: (userId: string) => Identity | undefined,
  ): DataTableColumn<R> => ({
    key: 'player',
    header: leaderboardCopy.colPlayer,
    sortValue: (r) => identityOf(r.userId)?.username ?? '',
    defaultDir: 'asc',
    render: (r) => (
      <PlayerCell
        userId={r.userId}
        identity={identityOf(r.userId)}
        isMe={r.userId === userId}
        onSelect={onOpenProfile}
      />
    ),
  });

  const soloColumns: DataTableColumn<SoloBoardRow>[] = [
    {
      key: 'rank',
      header: leaderboardCopy.colRank,
      align: 'center',
      numeric: true,
      sortValue: (r) => r.rank,
      defaultDir: 'asc',
      render: (r) => r.rank,
    },
    playerColumn<SoloBoardRow>((id) => soloIdentity.get(id)),
    {
      key: 'best',
      header: leaderboardCopy.colBestScore,
      align: 'right',
      numeric: true,
      strong: true,
      sortValue: (r) => r.best,
      render: (r) => fmt(r.best),
    },
    {
      key: 'maxouts',
      header: leaderboardCopy.colMaxouts,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.maxouts,
      render: (r) => r.maxouts,
    },
    {
      key: 'rollovers',
      header: leaderboardCopy.colRollovers,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.rollovers,
      render: (r) => r.rollovers,
    },
    {
      key: 'lines',
      header: leaderboardCopy.colLines,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.lines,
      render: (r) => fmt(r.lines),
    },
    {
      key: 'games',
      header: leaderboardCopy.colGamesPlayed,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.games,
      render: (r) => r.games,
    },
  ];

  const botDash = (
    <span className="rating-move is-empty" title={leaderboardCopy.botStatsTitle}>
      -
    </span>
  );

  const rankedColumns: DataTableColumn<RankedDisplayRow>[] = [
    {
      key: 'rank',
      header: leaderboardCopy.colRank,
      align: 'center',
      numeric: true,
      sortValue: (r) => r.rank,
      defaultDir: 'asc',
      render: (r) => r.rank,
    },
    {
      key: 'player',
      header: leaderboardCopy.colPlayer,
      sortValue: (r) =>
        r.kind === 'human'
          ? r.entry.username
          : r.kind === 'bot'
            ? r.persona.name
            : (r.identity?.username ?? ''),
      defaultDir: 'asc',
      render: (r) =>
        r.kind === 'human' ? (
          <PlayerCell
            userId={r.entry.userId}
            identity={{ username: r.entry.username, tags: r.entry.tags, country: r.entry.country }}
            isMe={r.entry.userId === userId}
            onSelect={onOpenProfile}
          />
        ) : r.kind === 'bot' ? (
          <BotCell botKey={r.persona.key} name={r.persona.name} onSelect={onOpenBot} />
        ) : (
          <PlayerCell userId={userId} identity={r.identity} isMe onSelect={onOpenProfile} />
        ),
    },
    {
      key: 'rating',
      header: leaderboardCopy.colRating,
      align: 'right',
      numeric: true,
      strong: true,
      sortValue: rankedRowRating,
      render: (r) =>
        Math.round(
          r.kind === 'human' ? r.entry.rating : r.kind === 'bot' ? r.persona.rating : r.rating,
        ),
    },
    {
      key: 'games',
      header: leaderboardCopy.colGames,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      // Bots don't have a number of games, so they go last.
      sortValue: (r) => (r.kind === 'human' ? r.entry.games : r.kind === 'self' ? r.games : -1),
      render: (r) => (r.kind === 'human' ? r.entry.games : r.kind === 'self' ? r.games : botDash),
    },
    {
      key: 'wl',
      header: leaderboardCopy.colWinLoss,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) =>
        r.kind === 'human' ? r.entry.wins : r.kind === 'self' ? (r.record?.wins ?? -1) : -1,
      render: (r) =>
        r.kind === 'human'
          ? `${r.entry.wins}-${r.entry.losses}`
          : r.kind === 'self'
            ? r.record
              ? `${r.record.wins}-${r.record.losses}`
              : '-'
            : botDash,
    },
  ];

  const puzzleColumns: DataTableColumn<PuzzleBoardRow>[] = [
    {
      key: 'rank',
      header: leaderboardCopy.colRank,
      align: 'center',
      numeric: true,
      sortValue: (r) => r.rank,
      defaultDir: 'asc',
      render: (r) => r.rank,
    },
    playerColumn<PuzzleBoardRow>((id) => puzzleIdentity.get(id)),
    {
      key: 'rating',
      header: leaderboardCopy.colPuzzleRating,
      align: 'right',
      numeric: true,
      strong: true,
      sortValue: (r) => r.rating,
      render: (r) => Math.round(r.rating),
    },
    {
      key: 'solved',
      header: leaderboardCopy.colSolved,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.solved,
      render: (r) => r.solved,
    },
    {
      key: 'accuracy',
      header: leaderboardCopy.colAccuracy,
      align: 'right',
      numeric: true,
      narrowHidden: true,
      sortValue: (r) => r.accuracy,
      render: (r) => pct(r.accuracy),
    },
  ];

  const soloFacets = (
    <div className="leaderboard-facets">
      <label className="facet-check" data-testid="leaderboard-l39-facet">
        <input type="checkbox" checked={l39Only} onChange={() => setL39Only((v) => !v)} />
        <span>{leaderboardCopy.l39FacetLabel}</span>
      </label>
    </div>
  );
  const rankedFacets = (
    <div className="leaderboard-facets">
      <label className="facet-check" data-testid="leaderboard-bots-toggle">
        <input type="checkbox" checked={showBots} onChange={(e) => setShowBots(e.target.checked)} />
        <span>{leaderboardCopy.showBotsLabel}</span>
      </label>
    </div>
  );

  return (
    <section data-testid="view-leaderboard" aria-label={leaderboardCopy.regionLabel}>
      {/* The top bar already says where you are. */}
      {error ? <p role="alert">{leaderboardCopy.loadError(error)}</p> : null}

      <div className="panel-hard is-rounded page-card">
        <TabSelector tab={tab} onSelect={selectTab} />

        {tab === 'solo' ? (
          <>
            <DataTable
              bar={soloFacets}
              placeholder={
                soloRows === null ? (
                  <p>{leaderboardCopy.loading}</p>
                ) : soloRows.length === 0 && !soloSelf ? (
                  <>
                    <p data-testid="leaderboard-empty">{leaderboardCopy.soloEmpty}</p>
                    <p className="muted">{leaderboardCopy.soloUnrankedNudge}</p>
                  </>
                ) : null
              }
              columns={soloColumns}
              rows={soloRows ?? []}
              rowKey={(r) => r.userId}
              isOwnRow={(r) => r.userId === userId}
              pinned={
                soloSelf && !(soloRows ?? []).some((r) => r.userId === userId)
                  ? { row: soloSelf, testId: 'leaderboard-self-row' }
                  : null
              }
              testId="leaderboard-table-solo"
            />
            {soloRows && soloRows.length > 0 && !soloSelf ? (
              <p className="muted">{leaderboardCopy.soloUnrankedNudge}</p>
            ) : null}
          </>
        ) : tab === 'ranked' ? (
          <>
            <DataTable
              bar={rankedFacets}
              placeholder={
                rankedRows === null ? (
                  <p>{leaderboardCopy.loading}</p>
                ) : rankedRows.length === 0 && !showBots ? (
                  <>
                    <p data-testid="leaderboard-empty">{leaderboardCopy.rankedEmpty}</p>
                    {!rankedSelf ? (
                      <p className="muted">{leaderboardCopy.rankedUnrankedNudge}</p>
                    ) : null}
                  </>
                ) : null
              }
              columns={rankedColumns}
              rows={combineRankedRows(rankedRows ?? [], bots, showBots)}
              rowKey={(r) =>
                r.kind === 'human'
                  ? r.entry.userId
                  : r.kind === 'bot'
                    ? `bot:${r.persona.key}`
                    : 'self'
              }
              isOwnRow={(r) => r.kind === 'human' && r.entry.userId === userId}
              pinned={
                rankedSelf && !(rankedRows ?? []).some((r) => r.userId === userId)
                  ? {
                      row: {
                        kind: 'self',
                        rank: rankedSelf.rank,
                        rating: rankedSelf.rating,
                        games: rankedSelf.games,
                        record: rankedSelfRecord,
                        identity: rankedSelfIdentity,
                      },
                      testId: 'leaderboard-self-row',
                    }
                  : null
              }
              testId="leaderboard-table-ranked"
            />
          </>
        ) : (
          <>
            <DataTable
              placeholder={
                puzzleRows === null ? (
                  <p>{leaderboardCopy.loading}</p>
                ) : puzzleRows.length === 0 && !puzzleSelf ? (
                  <>
                    <p data-testid="leaderboard-empty">{leaderboardCopy.puzzleEmpty}</p>
                    <p className="muted">{leaderboardCopy.puzzleUnrankedNudge}</p>
                  </>
                ) : null
              }
              columns={puzzleColumns}
              rows={puzzleRows ?? []}
              rowKey={(r) => r.userId}
              isOwnRow={(r) => r.userId === userId}
              pinned={
                puzzleSelf && !(puzzleRows ?? []).some((r) => r.userId === userId)
                  ? { row: puzzleSelf, testId: 'leaderboard-self-row' }
                  : null
              }
              testId="leaderboard-table-puzzle"
            />
            {puzzleRows && puzzleRows.length > 0 && !puzzleSelf ? (
              <p className="muted">{leaderboardCopy.puzzleUnrankedNudge}</p>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
