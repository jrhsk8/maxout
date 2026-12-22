/** The Ranked tab in History. */

import { useState } from 'react';

import type { DuelMatchRecord, DuelOutcome, DuelSetRecord } from '@trainer/data';

import { duelCopy, OUTCOME_LABEL } from '../copy/duel.js';
import { favoritesCopy } from '../copy/favorites.js';
import { historyCopy } from '../copy/history.js';
import { plural } from '../copy/shared.js';
import { matchShareUrl, setShareUrl } from '../duel/index.js';
import { FavoriteHeart, type FavoritesState } from '../favorites/index.js';
import { NameLink } from '../identity/NameLink.js';
import { DataTable, type DataTableColumn, PAGE_SIZE, WhenCell } from '../tables/DataTable.js';
import { fmt } from '../tables/format.js';
import { OutcomeBadge } from '../tables/OutcomeBadge.js';
import { ScoreBar } from '../tables/ScoreBar.js';
import { BotTag } from '../tags/BotTag.js';
import { PlayerBadge } from '../tags/PlayerBadge.js';
import { FacetCheck } from './History.js';
import type { RankedEntry, RankedRow } from './history-arrange.js';

type SetEntry = Extract<RankedEntry, { kind: 'set' }>;

/** Everything starts ticked. Unticking hides things. */
interface RankedFacets {
  result: Record<DuelOutcome, boolean>;
  opponent: { bot: boolean; human: boolean };
  /** This one is the other way around. Ticking it shows only favorites. */
  favoritedOnly: boolean;
}

const ALL_RANKED_FACETS: RankedFacets = {
  result: { win: true, loss: true, draw: true, pending: true, void: true, abandoned: true },
  opponent: { bot: true, human: true },
  favoritedOnly: false,
};

const OUTCOME_RANK: Record<DuelOutcome, number> = {
  win: 6,
  draw: 5,
  loss: 4,
  pending: 3,
  abandoned: 2,
  void: 1,
};

/** A game, a set, or a game inside an open set. */
type RankedTableRow =
  | { kind: 'entry'; entry: RankedEntry }
  | { kind: 'setGame'; row: RankedRow; gameNumber: number };

function leadRow(entry: RankedEntry): RankedRow | null {
  return entry.kind === 'single' ? entry.row : (entry.rows[0] ?? null);
}

/** Null for a set. */
function gameRow(r: RankedTableRow): RankedRow | null {
  return r.kind === 'setGame' ? r.row : r.entry.kind === 'single' ? r.entry.row : null;
}

function whenIso(r: RankedTableRow): string {
  if (r.kind === 'setGame') return r.row.record.match.createdAt;
  return r.entry.kind === 'single' ? r.entry.row.record.match.createdAt : r.entry.set.createdAt;
}

function OpponentCell({
  row,
  onOpenProfile,
  onOpenBot,
}: {
  row: RankedRow | null;
  onOpenProfile?: (userId: string, username: string) => void;
  onOpenBot?: (key: string) => void;
}) {
  if (!row) {
    return (
      <div className="opp-cell">
        <span className="opp-name">{historyCopy.unknownOpponent}</span>
      </div>
    );
  }
  const botKey = row.record.match.botKey;
  const onSelect = row.isBot
    ? botKey && onOpenBot
      ? () => onOpenBot(botKey)
      : null
    : onOpenProfile
      ? () => onOpenProfile(row.opponentId, row.opponentUsername)
      : null;
  return (
    <div className="opp-cell">
      {onSelect ? (
        <NameLink
          label={row.opponentUsername}
          href={row.isBot && botKey ? `/bot/${botKey}` : `/player/${row.opponentUsername}`}
          onOpen={onSelect}
        />
      ) : (
        <span className="opp-name">{row.opponentUsername}</span>
      )}
      {row.isBot ? <BotTag /> : <PlayerBadge tags={row.opponentTags} mode="top" />}
    </div>
  );
}

/** The Share button: copies the match's replay link. */
function shareButton(id: string) {
  return (
    <button
      type="button"
      className="cta-ghost cta-ghost-sm"
      aria-label={historyCopy.shareLabel}
      // If copying fails, they can still click the row and use its address.
      onClick={() => void navigator.clipboard?.writeText(matchShareUrl(id)).catch(() => {})}
    >
      {historyCopy.share}
    </button>
  );
}

function rankedRowActions(
  row: RankedRow,
  opening: string | null,
  onAnalyze: (record: DuelMatchRecord) => void | Promise<void>,
  onReplay: (record: DuelMatchRecord) => void,
) {
  if (row.mineIsCapture) {
    return (
      <span className="row-inline">
        <button
          type="button"
          aria-label={historyCopy.analyzeMyGameLabel}
          className="cta-ghost cta-ghost-sm"
          disabled={opening === row.record.match.id}
          onClick={() => void onAnalyze(row.record)}
        >
          {opening === row.record.match.id ? historyCopy.opening : historyCopy.analyze}
        </button>
        {shareButton(row.record.match.id)}
      </span>
    );
  }
  if (row.replayable) {
    return (
      <span className="row-inline">
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          onClick={() => onReplay(row.record)}
        >
          {historyCopy.replay}
        </button>
        {shareButton(row.record.match.id)}
      </span>
    );
  }
  if (row.outcome === 'pending') {
    return <span className="faint">{historyCopy.awaitingResult}</span>;
  }
  return <span className="row-inline">{shareButton(row.record.match.id)}</span>;
}

/** Analyze opens the first game. Replay plays the whole set. */
function setRowActions(
  entry: SetEntry,
  opening: string | null,
  onAnalyze: (record: DuelMatchRecord) => void | Promise<void>,
  onReplaySet: (setRecord: DuelSetRecord) => void,
) {
  const setLead = entry.rows.find((r) => r.replayable) ?? null;
  if (!setLead) return null;
  return (
    <span className="row-inline">
      {setLead.mineIsCapture ? (
        <button
          type="button"
          aria-label={historyCopy.analyzeMyGameLabel}
          className="cta-ghost cta-ghost-sm"
          disabled={opening === setLead.record.match.id}
          onClick={(e) => {
            e.stopPropagation();
            void onAnalyze(setLead.record);
          }}
        >
          {opening === setLead.record.match.id ? historyCopy.opening : historyCopy.analyze}
        </button>
      ) : (
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          onClick={(e) => {
            e.stopPropagation();
            onReplaySet({ set: entry.set, games: entry.rows.map((r) => r.record) });
          }}
        >
          {historyCopy.replay}
        </button>
      )}
      <button
        type="button"
        className="cta-ghost cta-ghost-sm"
        aria-label={historyCopy.shareLabel}
        onClick={(e) => {
          e.stopPropagation();
          void navigator.clipboard?.writeText(setShareUrl(entry.set.id)).catch(() => {});
        }}
      >
        {historyCopy.share}
      </button>
    </span>
  );
}

function RankedFacetBar({
  facets,
  onChange,
  favorites,
}: {
  facets: RankedFacets;
  onChange: (next: RankedFacets) => void;
  favorites?: FavoritesState;
}) {
  const setResult = (key: DuelOutcome) =>
    onChange({ ...facets, result: { ...facets.result, [key]: !facets.result[key] } });
  const setOpponent = (key: keyof RankedFacets['opponent']) =>
    onChange({ ...facets, opponent: { ...facets.opponent, [key]: !facets.opponent[key] } });
  return (
    <div className="facets-row" data-testid="ranked-facets">
      <fieldset className="facet-group">
        <legend>{historyCopy.facetResultLegend}</legend>
        <FacetCheck
          checked={facets.result.win}
          onChange={() => setResult('win')}
          label={OUTCOME_LABEL.win}
        />
        <FacetCheck
          checked={facets.result.loss}
          onChange={() => setResult('loss')}
          label={OUTCOME_LABEL.loss}
        />
        <FacetCheck
          checked={facets.result.draw}
          onChange={() => setResult('draw')}
          label={OUTCOME_LABEL.draw}
        />
        <FacetCheck
          checked={facets.result.pending}
          onChange={() => setResult('pending')}
          label={OUTCOME_LABEL.pending}
        />
        <FacetCheck
          checked={facets.result.void}
          onChange={() => setResult('void')}
          label={OUTCOME_LABEL.void}
        />
        <FacetCheck
          checked={facets.result.abandoned}
          onChange={() => setResult('abandoned')}
          label={OUTCOME_LABEL.abandoned}
        />
      </fieldset>
      <fieldset className="facet-group">
        <legend>{historyCopy.facetOpponentLegend}</legend>
        <FacetCheck
          checked={facets.opponent.bot}
          onChange={() => setOpponent('bot')}
          label={historyCopy.facetOpponentBotLabel}
        />
        <FacetCheck
          checked={facets.opponent.human}
          onChange={() => setOpponent('human')}
          label={historyCopy.facetOpponentHumanLabel}
        />
      </fieldset>
      {favorites ? (
        <fieldset className="facet-group">
          <legend>{favoritesCopy.facetLegend}</legend>
          <FacetCheck
            checked={facets.favoritedOnly}
            onChange={() => onChange({ ...facets, favoritedOnly: !facets.favoritedOnly })}
            label={favoritesCopy.facetLabel}
          />
          {/* Free-tier running count; not shown anywhere else. */}
          <span className="favorites-count" data-testid="favorites-count">
            {favoritesCopy.count(favorites.count)}
          </span>
        </fieldset>
      ) : null}
    </div>
  );
}

export interface RankedTabProps {
  rankedEntries: RankedEntry[];
  loading: boolean;
  onOpenProfile?: (userId: string, username: string) => void;
  onOpenBot?: (key: string) => void;
  opening: string | null;
  onAnalyze: (record: DuelMatchRecord) => void | Promise<void>;
  onReplay: (record: DuelMatchRecord) => void;
  onReplaySet: (setRecord: DuelSetRecord) => void;
  openSets: ReadonlySet<string>;
  onToggleSet: (setId: string) => void;
  compareNote: string | null;
  favorites?: FavoritesState;
}

export function RankedTab({
  rankedEntries,
  loading,
  onOpenProfile,
  onOpenBot,
  opening,
  onAnalyze,
  onReplay,
  onReplaySet,
  openSets,
  onToggleSet,
  compareNote,
  favorites,
}: RankedTabProps) {
  const [facets, setFacets] = useState<RankedFacets>(ALL_RANKED_FACETS);

  const visible: RankedTableRow[] = rankedEntries
    .filter((e) => {
      // The set's result, and the opponent from its first game.
      const outcome = e.kind === 'single' ? e.row.outcome : e.outcome;
      if (!facets.result[outcome]) return false;
      const isBot = e.kind === 'single' ? e.row.isBot : (e.rows[0]?.isBot ?? false);
      if (isBot ? !facets.opponent.bot : !facets.opponent.human) return false;
      if (favorites && facets.favoritedOnly) {
        // A set shows if any of its games is a favorite.
        const rows = e.kind === 'single' ? [e.row] : e.rows;
        if (!rows.some((r) => favorites.isFavorited({ duelMatchId: r.record.match.id }))) {
          return false;
        }
      }
      return true;
    })
    .map((entry) => ({ kind: 'entry', entry }));

  const columns: DataTableColumn<RankedTableRow>[] = [
    ...(favorites
      ? [
          {
            key: 'favorite',
            header: '',
            align: 'center' as const,
            // On a phone, keep when, who, the score, the result and the buttons.
            narrowHidden: true,
            render: (r: RankedTableRow) => {
              // One heart per game; a set header names no single game.
              const row = gameRow(r);
              return row ? (
                <FavoriteHeart
                  favorited={favorites.isFavorited({ duelMatchId: row.record.match.id })}
                  onToggle={() => favorites.toggle({ duelMatchId: row.record.match.id })}
                />
              ) : null;
            },
          },
        ]
      : []),
    {
      key: 'when',
      header: historyCopy.colWhen,
      sortValue: (r) => new Date(whenIso(r)).getTime(),
      render: (r) => <WhenCell iso={whenIso(r)} />,
    },
    {
      key: 'opponent',
      header: historyCopy.colOpponent,
      sortValue: (r) =>
        (r.kind === 'entry' ? (leadRow(r.entry)?.opponentUsername ?? '') : '').toLowerCase(),
      defaultDir: 'asc',
      render: (r) =>
        r.kind === 'setGame' ? (
          <div className="opp-cell">
            <span className="opp-name faint">{historyCopy.gameNumber(r.gameNumber)}</span>
          </div>
        ) : (
          <OpponentCell
            row={leadRow(r.entry)}
            onOpenProfile={onOpenProfile}
            onOpenBot={onOpenBot}
          />
        ),
    },
    {
      key: 'format',
      header: historyCopy.colFormat,
      narrowHidden: true,
      render: (r) => {
        if (r.kind === 'setGame') return null;
        if (r.entry.kind === 'set')
          return <span className="fmt fmt-set">{historyCopy.formatSet}</span>;
        // PAL matches are always casual, so one label is enough.
        if (r.entry.row.record.match.region === 'pal')
          return <span className="category-chip chip-pal">{historyCopy.gameTypePal}</span>;
        return r.entry.row.record.match.rated ? (
          <span className="fmt fmt-game">{historyCopy.formatGame}</span>
        ) : (
          <span className="fmt fmt-casual">{historyCopy.formatCasual}</span>
        );
      },
    },
    {
      key: 'level',
      header: historyCopy.colLevel,
      align: 'center',
      narrowHidden: true,
      numeric: true,
      sortValue: (r) => (r.kind === 'entry' ? (leadRow(r.entry)?.record.match.startLevel ?? 0) : 0),
      render: (r) =>
        r.kind === 'setGame'
          ? r.row.record.match.startLevel
          : (leadRow(r.entry)?.record.match.startLevel ?? '-'),
    },
    {
      key: 'score',
      header: historyCopy.colScorePair,
      // A set sorts by games won.
      sortValue: (r) =>
        r.kind === 'entry'
          ? r.entry.kind === 'single'
            ? (r.entry.row.myScore ?? -1)
            : r.entry.myWins
          : 0,
      render: (r) => {
        if (r.kind === 'entry' && r.entry.kind === 'set') {
          const railClass =
            r.entry.outcome === 'win' ? ' is-win' : r.entry.outcome === 'loss' ? ' is-loss' : '';
          return (
            <div className="score-cell">
              <span className={`set-score${railClass}`} data-testid="history-set-score">
                {r.entry.myWins} - {r.entry.oppWins}
              </span>
              <div className="games-hint">{plural(r.entry.rows.length, 'game')}</div>
            </div>
          );
        }
        const row = gameRow(r);
        if (!row) return null;
        const hasScore = row.myScore != null;
        return (
          <div className="score-cell">
            <div className="score-line">
              <span
                className={
                  row.outcome === 'win'
                    ? 'score-you is-win'
                    : hasScore
                      ? 'score-you'
                      : 'score-you is-missing'
                }
              >
                {hasScore ? fmt(row.myScore!) : '-'}
              </span>
              <span className="score-vs">{historyCopy.scoreVs}</span>
              <span className="score-them">
                {row.opponentScore != null ? fmt(row.opponentScore) : '-'}
              </span>
            </div>
            <ScoreBar mine={row.myScore} theirs={row.opponentScore} won={row.outcome === 'win'} />
          </div>
        );
      },
    },
    {
      key: 'result',
      header: historyCopy.colResult,
      align: 'center',
      sortValue: (r) =>
        OUTCOME_RANK[
          r.kind === 'setGame'
            ? r.row.outcome
            : r.entry.kind === 'single'
              ? r.entry.row.outcome
              : r.entry.outcome
        ],
      cellTestId: () => 'history-result',
      render: (r) => {
        const outcome =
          r.kind === 'setGame'
            ? r.row.outcome
            : r.entry.kind === 'single'
              ? r.entry.row.outcome
              : r.entry.outcome;
        return <OutcomeBadge outcome={outcome} voidTitle={duelCopy.voidTitle} />;
      },
    },
    {
      key: 'rating',
      header: historyCopy.colRating,
      align: 'right',
      // Only finished games have a rating. The rest go to the bottom.
      sortValue: (r) =>
        r.kind === 'entry' && r.entry.kind === 'single'
          ? (r.entry.row.rating?.after ?? Number.NEGATIVE_INFINITY)
          : Number.NEGATIVE_INFINITY,
      cellTestId: (r) =>
        r.kind === 'entry' && r.entry.kind === 'set' ? 'history-set-rating' : 'history-rating',
      render: (r) => {
        if (r.kind === 'entry' && r.entry.kind === 'set') {
          return r.entry.netRating ? (
            <>
              <span className="rating-move">
                {Math.round(r.entry.netRating.before)} → {Math.round(r.entry.netRating.after)}
              </span>
              <div
                className={r.entry.netRating.delta >= 0 ? 'rating-delta up' : 'rating-delta down'}
              >
                {historyCopy.netRatingDelta(r.entry.netRating.delta)}
              </div>
            </>
          ) : (
            <span className="rating-move is-empty">-</span>
          );
        }
        const row = gameRow(r);
        if (!row) return null;
        if (!row.record.match.rated) {
          return <span className="rating-move is-empty">{historyCopy.ratingUnrated}</span>;
        }
        return row.rating ? (
          <span className="rating-move">
            {Math.round(row.rating.before)} → {Math.round(row.rating.after)}
          </span>
        ) : (
          <span className="rating-move is-empty">-</span>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => {
        if (r.kind === 'entry' && r.entry.kind === 'set') {
          return setRowActions(r.entry, opening, onAnalyze, onReplaySet);
        }
        const row = gameRow(r);
        return row ? rankedRowActions(row, opening, onAnalyze, onReplay) : null;
      },
    },
  ];

  return (
    <>
      {compareNote ? <p role="alert">{compareNote}</p> : null}

      <DataTable
        bar={<RankedFacetBar facets={facets} onChange={setFacets} favorites={favorites} />}
        placeholder={
          loading ? (
            <p>{historyCopy.loading}</p>
          ) : visible.length === 0 ? (
            <p data-testid="history-empty">{historyCopy.empty}</p>
          ) : null
        }
        columns={columns}
        rows={visible}
        defaultSort={[{ col: 'when', dir: 'desc' }]}
        rowKey={(r) =>
          r.kind === 'setGame'
            ? r.row.record.match.id
            : r.entry.kind === 'single'
              ? r.entry.row.record.match.id
              : r.entry.set.id
        }
        rowTestId={(r) =>
          r.kind === 'setGame'
            ? 'history-set-game'
            : r.entry.kind === 'set'
              ? 'history-set-row'
              : 'history-row'
        }
        rowClass={(r) => {
          if (r.kind === 'setGame') return 'set-game-row';
          if (r.entry.kind !== 'set') return undefined;
          const railClass =
            r.entry.outcome === 'win' ? ' is-win' : r.entry.outcome === 'loss' ? ' is-loss' : '';
          return `set-row${railClass}`;
        }}
        rowToggle={(r) => {
          if (r.kind !== 'entry' || r.entry.kind !== 'set') return null;
          const id = r.entry.set.id;
          const open = openSets.has(id);
          return {
            expanded: open,
            label: open ? historyCopy.collapseSetLabel : historyCopy.expandSetLabel,
            onToggle: () => onToggleSet(id),
          };
        }}
        childRows={(r) => {
          if (r.kind !== 'entry' || r.entry.kind !== 'set') return null;
          if (!openSets.has(r.entry.set.id)) return null;
          return r.entry.rows.map(
            (row): RankedTableRow => ({
              kind: 'setGame',
              row,
              gameNumber: row.record.match.gameNumber ?? 1,
            }),
          );
        }}
        pageSize={PAGE_SIZE}
        pageResetKey={facets}
        testId="history-table-ranked"
      />
    </>
  );
}
