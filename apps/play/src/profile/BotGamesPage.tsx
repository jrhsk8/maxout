/** Every match a bot has played. */

import { botProfileCopy } from '../copy/bot.js';
import { notFoundCopy } from '../copy/nav.js';
import { NameLink } from '../identity/NameLink.js';
import { GuardPage } from '../nav/GuardPage.js';
import { DataTable, type DataTableColumn, PAGE_SIZE, WhenCell } from '../tables/DataTable.js';
import { fmt } from '../tables/format.js';
import { OutcomeBadge } from '../tables/OutcomeBadge.js';
import { ScoreBar } from '../tables/ScoreBar.js';
import { BotTag } from '../tags/BotTag.js';
import type { BotProfileDb } from './BotProfile.js';
import { type BotGame, useBotGames } from './useBotGames.js';

export interface BotGamesPageProps {
  db: BotProfileDb;
  botKey: string;
  onOpenGame: (matchId: string) => void;
  onOpenPlayer: (username: string) => void;
  onBack: () => void;
  onHome: () => void;
}

export function BotGamesPage({
  db,
  botKey,
  onOpenGame,
  onOpenPlayer,
  onBack,
  onHome,
}: BotGamesPageProps) {
  const { bot, games } = useBotGames(db, botKey);

  if (bot === undefined) {
    return (
      <section data-testid="view-bot-games" aria-label={botProfileCopy.gamesRegionLabel}>
        <p>{botProfileCopy.loading}</p>
      </section>
    );
  }
  if (bot === null) {
    return <GuardPage copy={notFoundCopy} onHome={onHome} testId="view-bot-not-found" />;
  }

  const columns: DataTableColumn<BotGame>[] = [
    {
      key: 'when',
      header: botProfileCopy.colWhen,
      sortValue: (g) => Date.parse(g.createdAt),
      render: (g) => <WhenCell iso={g.createdAt} />,
    },
    {
      key: 'opponent',
      header: botProfileCopy.colOpponent,
      sortValue: (g) => (g.opponent ?? '').toLowerCase(),
      defaultDir: 'asc',
      render: (g) => (
        <div className="opp-cell">
          {g.opponent !== null ? (
            <NameLink
              label={g.opponent}
              href={`/player/${g.opponent}`}
              onOpen={() => onOpenPlayer(g.opponent!)}
            />
          ) : (
            <span className="opp-name">{botProfileCopy.unknownOpponent}</span>
          )}
          {g.rated ? null : <span className="chip-tag">{botProfileCopy.unrated}</span>}
        </div>
      ),
    },
    {
      key: 'level',
      header: botProfileCopy.colLevel,
      align: 'center',
      numeric: true,
      sortValue: (g) => g.startLevel,
      render: (g) => g.startLevel,
    },
    {
      key: 'score',
      header: botProfileCopy.colScorePair,
      sortValue: (g) => g.score,
      render: (g) => {
        const won = g.outcome === 'win';
        return (
          <div className="score-cell">
            <div className="score-line">
              <span className={won ? 'score-you is-win' : 'score-you'}>{fmt(g.score)}</span>
              <span className="score-vs">{botProfileCopy.vsWord}</span>
              <span className="score-them">{fmt(g.opponentScore)}</span>
            </div>
            <ScoreBar mine={g.score} theirs={g.opponentScore} won={won} />
          </div>
        );
      },
    },
    {
      key: 'result',
      header: botProfileCopy.colResult,
      align: 'center',
      sortValue: (g) => (g.outcome === 'win' ? 2 : g.outcome === 'draw' ? 1 : 0),
      cellTestId: () => 'bot-games-result',
      render: (g) => <OutcomeBadge outcome={g.outcome} />,
    },
    {
      key: 'replay',
      header: '',
      render: (g) => (
        <button type="button" className="cta-ghost cta-ghost-sm" onClick={() => onOpenGame(g.id)}>
          {botProfileCopy.replay}
        </button>
      ),
    },
  ];

  return (
    <section data-testid="view-bot-games" aria-label={botProfileCopy.gamesRegionLabel}>
      <div className="history-review-bar">
        <button type="button" data-testid="bot-games-back" onClick={onBack}>
          {botProfileCopy.backToProfile}
        </button>
      </div>
      <h2 data-testid="bot-games-title">
        {bot.name} <BotTag /> · {botProfileCopy.gamesTitle}
      </h2>
      {games === null ? (
        <p>{botProfileCopy.loading}</p>
      ) : games.length === 0 ? (
        <p data-testid="bot-games-empty">{botProfileCopy.feedEmpty}</p>
      ) : (
        <div className="panel-hard">
          <DataTable
            columns={columns}
            rows={games}
            defaultSort={[{ col: 'when', dir: 'desc' }]}
            rowKey={(g) => g.id}
            rowTestId={() => 'bot-games-row'}
            pageSize={PAGE_SIZE}
            testId="bot-games-table"
          />
        </div>
      )}
    </section>
  );
}
