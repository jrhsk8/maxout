/** A bot's ranked games. */

import { useMemo } from 'react';

import { botProfileCopy } from '../copy/bot.js';
import { notFoundCopy } from '../copy/nav.js';
import { NameLink } from '../identity/NameLink.js';
import { GuardPage } from '../nav/GuardPage.js';
import { DataTable, type DataTableColumn, PAGE_SIZE, WhenCell } from '../tables/DataTable.js';
import { fmt } from '../tables/format.js';
import { OutcomeBadge } from '../tables/OutcomeBadge.js';
import { ScoreBar } from '../tables/ScoreBar.js';
import { BotTag } from '../tags/BotTag.js';
import {
  type BotPairingRow,
  buildBotPairingRows,
  pairingRowMyScore,
  pairingRowOpponentScore,
  pairingRowOutcome,
} from './bot-pairing.js';
import type { BotProfileDb } from './BotProfile.js';
import { useBotCorpus } from './useBotCorpus.js';

export interface BotRankedHistoryProps {
  db: BotProfileDb;
  botKey: string;
  /** Opens a paired opponent's own bot page; absent leaves its name unlinked. */
  onOpenBot?: (key: string) => void;
  /** Opens a human ranked opponent's public profile; absent leaves names unlinked. */
  onOpenPlayer?: (username: string) => void;
  /** Returns to the bot's profile page. */
  onBack: () => void;
  onHome: () => void;
}

export function BotRankedHistory({
  db,
  botKey,
  onOpenBot,
  onOpenPlayer,
  onBack,
  onHome,
}: BotRankedHistoryProps) {
  const { persona, games, matches, usernames, pairings } = useBotCorpus(db, botKey);
  const rows = useMemo(
    () => (pairings === null ? null : buildBotPairingRows(games, matches, usernames, pairings)),
    [games, matches, usernames, pairings],
  );

  if (persona === undefined) {
    return (
      <section data-testid="view-bot-ranked" aria-label={botProfileCopy.rankedRegionLabel}>
        <p>{botProfileCopy.loading}</p>
      </section>
    );
  }
  if (persona === null) {
    return <GuardPage copy={notFoundCopy} onHome={onHome} testId="view-bot-not-found" />;
  }

  const columns: DataTableColumn<BotPairingRow>[] = [
    {
      key: 'when',
      header: botProfileCopy.colWhen,
      sortValue: (r) => Date.parse(r.createdAt),
      render: (r) => <WhenCell iso={r.createdAt} />,
    },
    {
      key: 'opponent',
      header: botProfileCopy.colOpponent,
      sortValue: (r) =>
        (r.kind === 'banked' ? r.pairing.opponent.name : r.opponentUsername).toLowerCase(),
      defaultDir: 'asc',
      render: (r) =>
        r.kind === 'banked' ? (
          <div className="opp-cell">
            {onOpenBot ? (
              <NameLink
                label={r.pairing.opponent.name}
                href={`/bot/${r.pairing.opponent.key}`}
                onOpen={() => onOpenBot(r.pairing.opponent.key)}
              />
            ) : (
              <span className="opp-name">{r.pairing.opponent.name}</span>
            )}
            <BotTag />
          </div>
        ) : (
          <div className="opp-cell">
            {onOpenPlayer && r.opponentUsername !== botProfileCopy.unknownOpponent ? (
              <NameLink
                label={r.opponentUsername}
                href={`/player/${r.opponentUsername}`}
                onOpen={() => onOpenPlayer(r.opponentUsername)}
              />
            ) : (
              <span className="opp-name">{r.opponentUsername}</span>
            )}
          </div>
        ),
    },
    {
      key: 'level',
      header: botProfileCopy.colLevel,
      align: 'center',
      numeric: true,
      sortValue: (r) => (r.kind === 'banked' ? r.game.startLevel : r.record.match.startLevel),
      render: (r) => (r.kind === 'banked' ? r.game.startLevel : r.record.match.startLevel),
    },
    {
      key: 'score',
      header: botProfileCopy.colScorePair,
      sortValue: (r) => pairingRowMyScore(r) ?? -1,
      render: (r) => {
        const mine = pairingRowMyScore(r);
        const theirs = pairingRowOpponentScore(r);
        const won = pairingRowOutcome(r) === 'win';
        return (
          <div className="score-cell">
            <div className="score-line">
              <span
                className={
                  won ? 'score-you is-win' : mine != null ? 'score-you' : 'score-you is-missing'
                }
              >
                {mine != null ? fmt(mine) : '-'}
              </span>
              <span className="score-vs">{botProfileCopy.vsWord}</span>
              <span className="score-them">{theirs != null ? fmt(theirs) : '-'}</span>
            </div>
            <ScoreBar mine={mine} theirs={theirs} won={won} />
          </div>
        );
      },
    },
    {
      key: 'result',
      header: botProfileCopy.colResult,
      align: 'center',
      sortValue: (r) =>
        pairingRowOutcome(r) === 'win' ? 2 : pairingRowOutcome(r) === 'draw' ? 1 : 0,
      cellTestId: () => 'bot-ranked-result',
      render: (r) => <OutcomeBadge outcome={pairingRowOutcome(r)} />,
    },
  ];

  return (
    <section data-testid="view-bot-ranked" aria-label={botProfileCopy.rankedRegionLabel}>
      <div className="history-review-bar">
        <button type="button" data-testid="bot-ranked-back" onClick={onBack}>
          {botProfileCopy.backToProfile}
        </button>
      </div>
      <h2 data-testid="bot-ranked-title">
        {persona.name} <BotTag /> · {botProfileCopy.rankedTitle}
      </h2>
      {rows === null ? (
        <p>{botProfileCopy.loading}</p>
      ) : rows.length === 0 ? (
        <p data-testid="bot-ranked-empty">{botProfileCopy.rankedEmpty}</p>
      ) : (
        <div className="panel-hard">
          <DataTable
            columns={columns}
            rows={rows}
            defaultSort={[{ col: 'when', dir: 'desc' }]}
            rowKey={(r) => (r.kind === 'banked' ? `banked-${r.id}` : r.id)}
            rowTestId={() => 'bot-ranked-row'}
            pageSize={PAGE_SIZE}
            testId="bot-ranked-table"
          />
        </div>
      )}
    </section>
  );
}
