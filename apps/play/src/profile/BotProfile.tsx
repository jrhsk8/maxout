/** A bot's profile. */

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import { botProfileCopy } from '../copy/bot.js';
import { notFoundCopy } from '../copy/nav.js';
import { BlockAvatar } from '../identity/BlockAvatar.js';
import { botAvatar } from '../identity/bot-avatar.js';
import { CountryFlag } from '../identity/CountryFlag.js';
import { GuardPage } from '../nav/GuardPage.js';
import { fmt } from '../tables/format.js';
import { BotTag } from '../tags/BotTag.js';
import { ActivityFeedRow } from './ActivityFeedRow.js';
import { StatCard } from './Profile.js';
import { useBotGames } from './useBotGames.js';

export interface BotProfileDb {
  getBotPersona(key: string): Promise<BotPersonaRecord | null>;
  listBotPersonas(): Promise<BotPersonaRecord[]>;
  listBotGamesForPersona(key: string, limit?: number): Promise<BotGameMeta[]>;
  getBotDuelMatches(key: string, limit?: number): Promise<DuelMatchRecord[]>;
  getUsernames(userIds: readonly string[]): Promise<Map<string, string>>;
}

export interface BotProfileProps {
  db: BotProfileDb;
  botKey: string;
  onOpenGame: (matchId: string) => void;
  onSeeAll: () => void;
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

const FEED_FIRST = 8;

export function BotProfile({ db, botKey, onOpenGame, onSeeAll, onHome }: BotProfileProps) {
  const { bot, roster, best, games } = useBotGames(db, botKey);

  if (bot === undefined) {
    return (
      <section data-testid="view-bot-profile" aria-label={botProfileCopy.regionLabel}>
        <p>{botProfileCopy.loading}</p>
      </section>
    );
  }
  if (bot === null) {
    return <GuardPage copy={notFoundCopy} onHome={onHome} testId="view-bot-not-found" />;
  }

  const rank = botRank(roster, botKey);
  const won = games?.filter((g) => g.outcome === 'win').length ?? 0;
  const lost = games?.filter((g) => g.outcome === 'loss').length ?? 0;

  return (
    <section
      data-testid="view-bot-profile"
      aria-label={botProfileCopy.regionLabel}
      className="profile"
    >
      <div className="profile-grid">
        <div className="profile-main">
          <header className="profile-identity">
            <BlockAvatar avatar={botAvatar(bot)} size={62} framed label={bot.name} />
            <div className="profile-identity-text">
              <h2 className="profile-name" data-testid="bot-profile-name">
                <CountryFlag code={bot.country} large />
                {bot.name}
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
              value={Math.round(bot.rating)}
              delta={null}
              hint=""
              series={[]}
              tone="good"
              testId="bot-profile-rating"
            />
            <StatCard
              label={botProfileCopy.bestScoreLabel}
              value={best}
              delta={null}
              hint=""
              series={[]}
              tone="accent"
              testId="bot-profile-best"
            />
            <StatCard
              label={botProfileCopy.gamesLabel}
              value={games?.length ?? null}
              delta={null}
              hint={games && games.length > 0 ? botProfileCopy.recordHint(won, lost) : ''}
              series={[]}
              tone="blue"
              testId="bot-profile-games"
            />
          </div>
        </div>

        <aside className="profile-rail">
          <div className="panel" data-testid="bot-profile-feed">
            <div className="profile-panel-head">
              <h2 className="profile-panel-title">{botProfileCopy.feedTitle}</h2>
              {games && games.length > FEED_FIRST ? (
                <button
                  type="button"
                  className="profile-link"
                  data-testid="bot-feed-see-all"
                  onClick={onSeeAll}
                >
                  {botProfileCopy.seeAll}
                </button>
              ) : null}
            </div>
            {games === null ? (
              <p className="profile-empty">{botProfileCopy.loading}</p>
            ) : games.length === 0 ? (
              <p className="profile-empty" data-testid="bot-feed-empty">
                {botProfileCopy.feedEmpty}
              </p>
            ) : (
              <ul className="profile-activity" data-testid="bot-feed">
                {games.slice(0, FEED_FIRST).map((game) => (
                  <ActivityFeedRow
                    key={game.id}
                    kind="duel"
                    testId="bot-feed-row"
                    title={botProfileCopy.gameTitle(
                      game.outcome,
                      game.opponent ?? botProfileCopy.unknownOpponent,
                    )}
                    meta={botProfileCopy.gameMeta(
                      fmt(game.score),
                      fmt(game.opponentScore),
                      game.startLevel,
                    )}
                    right={<span className="profile-activity-watch">{botProfileCopy.replay}</span>}
                    link={{ href: `/match/${game.id}`, onOpen: () => onOpenGame(game.id) }}
                  />
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
