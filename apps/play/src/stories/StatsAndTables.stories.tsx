/** Stats, tables and activity. */

import type { Meta, StoryObj } from '@storybook/react-vite';

import { NameLink } from '../identity/NameLink';
import { ActivityFeedRow } from '../profile/ActivityFeedRow';
import { DataTable, type DataTableColumn } from '../tables/DataTable';
import { BotTag } from '../tags/BotTag';

const meta: Meta = {
  title: 'Design system/Stats and tables',
};
export default meta;
type Story = StoryObj;

export const StatTiles: Story = {
  name: 'Stat tiles',
  render: () => (
    <div className="statbox-row">
      <div className="statbox">
        <div className="statbox-label">Rating</div>
        <div className="statbox-value">1482</div>
      </div>
      <div className="statbox">
        <div className="statbox-label">Accuracy</div>
        <div className="statbox-value">86%</div>
      </div>
      <div className="statbox">
        <div className="statbox-label">Streak</div>
        <div className="statbox-value">12</div>
      </div>
    </div>
  ),
};

export const HistoryStrip: Story = {
  name: 'History strip',
  render: () => (
    <div className="statbox-row history-strip" style={{ maxWidth: 560 }}>
      <div className="statbox">
        <div className="statbox-label">Games</div>
        <div className="statbox-value">214</div>
      </div>
      <div className="statbox">
        <div className="statbox-label">Score PB</div>
        <div className="statbox-value">583,765</div>
        <div className="statbox-sub">reached L24</div>
      </div>
      <div className="statbox">
        <div className="statbox-label">Lines PB</div>
        <div className="statbox-value">268</div>
      </div>
      <div className="statbox">
        <div className="statbox-label">Win rate</div>
        <div className="statbox-value is-good">60%</div>
        <div className="statbox-sub">6 rated</div>
      </div>
    </div>
  ),
};

export const Bars: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 12, maxWidth: 320 }}>
      <div className="margin-bar">
        <div className="margin-fill" style={{ width: '72%', background: 'var(--good)' }} />
      </div>
      <div className="margin-bar">
        <div className="margin-fill" style={{ width: '38%', background: 'var(--bad)' }} />
      </div>
      <div className="margin-bar">
        <div className="margin-fill" style={{ width: '55%', background: 'var(--accent)' }} />
      </div>
      <div className="margin-bar">
        <div className="margin-fill is-win" style={{ width: '64%' }} />
        <div className="margin-rest" />
      </div>
      <div className="margin-bar">
        <div className="margin-fill" style={{ width: '30%' }} />
        <div className="margin-pending" />
      </div>
    </div>
  ),
};

export const ActivityFeed: Story = {
  name: 'Activity feed row',
  render: () => (
    <div className="panel-hard is-rounded" style={{ maxWidth: 380 }}>
      <div className="profile-panel-head">
        <h2 className="profile-panel-title">Recent games</h2>
      </div>
      <ul className="profile-activity">
        <ActivityFeedRow
          kind="duel"
          title="Won"
          meta={
            <>
              vs <NameLink label="Overclock" onOpen={() => {}} />
            </>
          }
          right={<span className="profile-delta">612,480</span>}
        />
        <ActivityFeedRow
          kind="solo"
          title="Solo game"
          meta="147 lines, reached level 24"
          right={<span className="profile-delta">581,220</span>}
        />
        <ActivityFeedRow
          kind="puzzle"
          title="Solved"
          meta="Puzzle #1424"
          right={<span className="profile-delta">+12</span>}
        />
      </ul>
    </div>
  ),
};

interface FakeBoardRow {
  rank: number;
  username: string;
  bot: boolean;
  you: boolean;
  rating: number;
  games: number | null;
  wl: string | null;
}

const FAKE_BOARD: FakeBoardRow[] = [
  {
    rank: 1,
    username: 'm19t_master',
    bot: false,
    you: false,
    rating: 1892,
    games: 214,
    wl: '158-56',
  },
  { rank: 2, username: 'Overclock', bot: true, you: false, rating: 1855, games: null, wl: null },
  { rank: 3, username: 'stackwell', bot: false, you: false, rating: 1745, games: 98, wl: '61-37' },
  {
    rank: 4,
    username: 'tuckdrought',
    bot: false,
    you: false,
    rating: 1610,
    games: 57,
    wl: '29-28',
  },
  { rank: 5, username: 'Aster', bot: true, you: false, rating: 1584, games: null, wl: null },
  { rank: 6, username: 'burnrows', bot: false, you: false, rating: 1502, games: 41, wl: '18-23' },
];

const BOARD_COLUMNS: DataTableColumn<FakeBoardRow>[] = [
  { key: 'rank', header: '#', align: 'center', numeric: true, render: (r) => r.rank },
  {
    key: 'player',
    header: 'Player',
    render: (r) => (
      <div className="opp-cell">
        <NameLink label={r.username} onOpen={() => {}} />
        {r.bot ? <BotTag /> : null}
        {r.you ? <span className="chip-tag">You</span> : null}
      </div>
    ),
  },
  {
    key: 'rating',
    header: 'Ranked rating',
    align: 'right',
    numeric: true,
    strong: true,
    sortValue: (r) => r.rating,
    render: (r) => r.rating.toLocaleString(),
  },
  {
    key: 'games',
    header: 'Games',
    align: 'right',
    numeric: true,
    sortValue: (r) => r.games ?? -1,
    render: (r) => r.games ?? '-',
  },
  { key: 'wl', header: 'W-L', align: 'right', numeric: true, render: (r) => r.wl ?? '-' },
];

interface FakeRankedRow {
  id: string;
  at: string;
  opponent: string;
  bot: boolean;
  format: 'game' | 'set';
  level: number;
  you: number;
  opp: number;
  result: 'win' | 'loss';
  before: number;
  after: number;
}

const FAKE_RANKED: FakeRankedRow[] = [
  {
    id: 'r1',
    at: '2026-07-16T21:12:00Z',
    opponent: 'm19t_master',
    bot: false,
    format: 'set',
    level: 18,
    you: 1102880,
    opp: 940110,
    result: 'win',
    before: 1449,
    after: 1460,
  },
  {
    id: 'r2',
    at: '2026-07-16T20:41:00Z',
    opponent: 'Aster',
    bot: true,
    format: 'game',
    level: 18,
    you: 654000,
    opp: 998320,
    result: 'loss',
    before: 1455,
    after: 1449,
  },
  {
    id: 'r3',
    at: '2026-07-15T23:05:00Z',
    opponent: 'tuckdrought',
    bot: false,
    format: 'game',
    level: 19,
    you: 891240,
    opp: 720100,
    result: 'win',
    before: 1441,
    after: 1455,
  },
  {
    id: 'r4',
    at: '2026-07-15T22:30:00Z',
    opponent: 'burnrows',
    bot: false,
    format: 'game',
    level: 18,
    you: 512360,
    opp: 640880,
    result: 'loss',
    before: 1452,
    after: 1441,
  },
  {
    id: 'r5',
    at: '2026-07-14T19:58:00Z',
    opponent: 'Overclock',
    bot: true,
    format: 'set',
    level: 18,
    you: 972400,
    opp: 1013500,
    result: 'loss',
    before: 1463,
    after: 1452,
  },
];

const RANKED_COLUMNS: DataTableColumn<FakeRankedRow>[] = [
  {
    key: 'when',
    header: 'Time',
    sortValue: (r) => r.at,
    defaultDir: 'desc',
    render: (r) => {
      const d = new Date(r.at);
      return (
        <>
          <div className="when-time">
            {d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
          </div>
          <div className="when-date">
            {d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        </>
      );
    },
  },
  {
    key: 'opponent',
    header: 'Opponent',
    sortValue: (r) => r.opponent.toLowerCase(),
    defaultDir: 'asc',
    render: (r) => (
      <div className="opp-cell">
        <NameLink label={r.opponent} onOpen={() => {}} />
        {r.bot ? <BotTag /> : null}
      </div>
    ),
  },
  {
    key: 'format',
    header: 'Format',
    render: (r) => (
      <span className={`fmt fmt-${r.format}`}>{r.format === 'set' ? 'Set' : 'Game'}</span>
    ),
  },
  { key: 'level', header: 'Level', align: 'center', numeric: true, render: (r) => r.level },
  {
    key: 'score',
    header: 'Score · you vs opponent',
    align: 'right',
    numeric: true,
    sortValue: (r) => r.you,
    render: (r) => `${r.you.toLocaleString()} vs ${r.opp.toLocaleString()}`,
  },
  {
    key: 'result',
    header: 'Result',
    align: 'center',
    render: (r) => (
      <span className={`badge badge-${r.result}`}>{r.result === 'win' ? 'Win' : 'Loss'}</span>
    ),
  },
  {
    key: 'rating',
    header: 'Rating',
    align: 'right',
    numeric: true,
    sortValue: (r) => r.after,
    render: (r) => (
      <span className="rating-move">
        {r.before} → {r.after}
      </span>
    ),
  },
];

export const RecordTable: Story = {
  name: 'Record table (DataTable)',
  render: () => (
    <div style={{ display: 'grid', gap: 28 }}>
      <div className="panel-hard" style={{ maxWidth: 640 }}>
        <div className="panel-section-head">Leaderboard shape</div>
        <DataTable
          columns={BOARD_COLUMNS}
          rows={FAKE_BOARD}
          rowKey={(r) => String(r.rank)}
          isOwnRow={(r) => r.you}
          pinned={{
            row: {
              rank: 47,
              username: 'you_the_viewer',
              bot: false,
              you: true,
              rating: 1214,
              games: 18,
              wl: '6-12',
            },
          }}
        />
      </div>
      <div className="panel-hard" style={{ maxWidth: 900 }}>
        <div className="panel-section-head">Ranked history shape</div>
        <DataTable columns={RANKED_COLUMNS} rows={FAKE_RANKED} rowKey={(r) => r.id} pageSize={4} />
      </div>
    </div>
  ),
};
