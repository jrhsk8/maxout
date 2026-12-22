/** A bot's profile. */

import { deterministicAvatar, resolveAvatar } from '@trainer/core';
import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import { botProfileCopy, OUTCOME_LABEL } from '../copy/bot.js';
import { notFoundCopy } from '../copy/nav.js';
import { BlockAvatar } from '../identity/BlockAvatar.js';
import { CountryFlag } from '../identity/CountryFlag.js';
import { NameLink } from '../identity/NameLink.js';
import { GuardPage } from '../nav/GuardPage.js';
import { fmt } from '../tables/format.js';
import { BotTag } from '../tags/BotTag.js';
import { ActivityFeedRow } from './ActivityFeedRow.js';
import {
  type BotPairingRow,
  buildBotPairingRows,
  pairingRowMyScore,
  pairingRowOutcome,
} from './bot-pairing.js';
import { StatCard } from './Profile.js';
import { useBotCorpus } from './useBotCorpus.js';

export interface BotProfileDb {
  getBotPersona(key: string): Promise<BotPersonaRecord | null>;
  listBotPersonas(): Promise<BotPersonaRecord[]>;
  listBotGamesForPersona(key: string, limit?: number): Promise<BotGameMeta[]>;
  /** An opponent's banked games at one start level: the pairing read. */
  listBotGameMeta(personaKey: string, startLevel: number): Promise<BotGameMeta[]>;
  getBotDuelMatches(key: string, limit?: number): Promise<DuelMatchRecord[]>;
  getUsernames(userIds: readonly string[]): Promise<Map<string, string>>;
}

export interface BotProfileProps {
  db: BotProfileDb;
  botKey: string;
  /** Opens a paired opponent's own bot page; absent leaves its name unlinked. */
  onOpenBot?: (key: string) => void;
  onShowMore?: () => void;
  onHome: () => void;
}

/** Only against other bots. Ties share a rank. */
export function botRank(
  personas: readonly BotPersonaRecord[],
  key: string,
): { rank: number; total: number } | null {
  if (!personas.some((p) => p.key === key)) return null;
  const sorted = [...personas].sort((a, b) => b.rating - a.rating);
  let rank = 1;
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i].rating < sorted[i - 1].rating) rank = i + 1;
    if (sorted[i].key === key) return { rank, total: sorted.length };
  }
  return null;
}

function bestScore(
  games: readonly BotGameMeta[],
  matches: readonly DuelMatchRecord[],
): number | null {
  const corpusBest = games.reduce((max, g) => Math.max(max, g.score), 0);
  const matchBest = matches.reduce((max, m) => Math.max(max, m.match.botScore ?? 0), 0);
  const best = Math.max(corpusBest, matchBest);
  return games.length + matches.length > 0 ? best : null;
}

const FEED_FIRST = 8;

function FeedItem({ row, onOpenBot }: { row: BotPairingRow; onOpenBot?: (key: string) => void }) {
  if (row.kind === 'banked') {
    const { opponent } = row.pairing;
    return (
      <ActivityFeedRow
        kind="duel"
        testId="bot-feed-row-banked"
        title={OUTCOME_LABEL[pairingRowOutcome(row)]}
        meta={
          <>
            {botProfileCopy.vsWord}{' '}
            {onOpenBot ? (
              <NameLink
                label={opponent.name}
                href={`/bot/${opponent.key}`}
                onOpen={() => onOpenBot(opponent.key)}
              />
            ) : (
              opponent.name
            )}
          </>
        }
        right={<span className="profile-delta">{fmt(row.game.score)}</span>}
      />
    );
  }
  const botScore = pairingRowMyScore(row);
  return (
    <ActivityFeedRow
      kind="duel"
      testId="bot-feed-row-match"
      title={OUTCOME_LABEL[pairingRowOutcome(row)]}
      meta={botProfileCopy.matchMeta(row.opponentUsername)}
      right={botScore != null ? <span className="profile-delta">{fmt(botScore)}</span> : undefined}
    />
  );
}

export function BotProfile({ db, botKey, onOpenBot, onShowMore, onHome }: BotProfileProps) {
  // Null until it's all worked out, so half-finished rows don't show.
  const { persona, roster, games, matches, usernames, pairings } = useBotCorpus(db, botKey);

  if (persona === undefined) {
    return (
      <section data-testid="view-bot-profile" aria-label={botProfileCopy.regionLabel}>
        <p>{botProfileCopy.loading}</p>
      </section>
    );
  }
  if (persona === null) {
    return <GuardPage copy={notFoundCopy} onHome={onHome} testId="view-bot-not-found" />;
  }

  const rank = botRank(roster, botKey);
  const resolvedAvatar =
    persona.avatarPiece != null
      ? resolveAvatar(
          {
            piece: persona.avatarPiece,
            rotation: persona.avatarRotation,
            level: persona.avatarLevel,
            glitchLevel: null,
          },
          persona.key,
          false,
        )
      : deterministicAvatar(persona.key);
  const feed = pairings === null ? null : buildBotPairingRows(games, matches, usernames, pairings);
  const best = bestScore(games, matches);

  return (
    <section
      data-testid="view-bot-profile"
      aria-label={botProfileCopy.regionLabel}
      className="profile"
    >
      <div className="profile-grid">
        <div className="profile-main">
          <header className="profile-identity">
            <BlockAvatar avatar={resolvedAvatar} size={62} framed label={persona.name} />
            <div className="profile-identity-text">
              <h2 className="profile-name" data-testid="bot-profile-name">
                <CountryFlag code={persona.country} large />
                {persona.name}
              </h2>
              <BotTag />
            </div>
            {rank ? (
              <div className="profile-rank" data-testid="bot-profile-rank">
                <span className="profile-rank-badge">
                  {botProfileCopy.rankOfTotal(rank.rank, rank.total)}
                </span>
              </div>
            ) : null}
          </header>

          <div className="profile-cards">
            <StatCard
              label={botProfileCopy.ratingLabel}
              value={Math.round(persona.rating)}
              delta={null}
              hint={botProfileCopy.ratingHint}
              series={[]}
              tone="good"
              testId="bot-profile-rating"
            />
            <StatCard
              label={botProfileCopy.bestScoreLabel}
              value={best}
              delta={null}
              hint={best === null ? botProfileCopy.noBestYet : botProfileCopy.bestScoreHint}
              series={[]}
              tone="accent"
              testId="bot-profile-best"
            />
            <StatCard
              label={botProfileCopy.gamesLabel}
              value={games.length + matches.length}
              delta={null}
              hint={botProfileCopy.gamesHint(games.length, matches.length)}
              series={[]}
              tone="blue"
              testId="bot-profile-games"
            />
          </div>
        </div>

        <aside className="profile-rail">
          <div className="panel-hard is-rounded" data-testid="bot-profile-feed">
            <div className="profile-panel-head">
              <h2 className="profile-panel-title">{botProfileCopy.feedTitle}</h2>
            </div>
            {feed === null ? (
              <p className="profile-empty">{botProfileCopy.loading}</p>
            ) : feed.length === 0 ? (
              <p className="profile-empty" data-testid="bot-feed-empty">
                {botProfileCopy.feedEmpty}
              </p>
            ) : (
              <>
                <ul className="profile-activity" data-testid="bot-feed">
                  {feed.slice(0, FEED_FIRST).map((row) => (
                    <FeedItem key={`${row.kind}-${row.id}`} row={row} onOpenBot={onOpenBot} />
                  ))}
                </ul>
                {feed.length > FEED_FIRST && onShowMore ? (
                  <button
                    type="button"
                    className="profile-link"
                    data-testid="bot-feed-show-more"
                    onClick={onShowMore}
                  >
                    {botProfileCopy.showMore}
                  </button>
                ) : null}
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
