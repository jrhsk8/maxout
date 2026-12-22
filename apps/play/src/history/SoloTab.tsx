/** The Solo tab in History. */

import { useState } from 'react';

import type { SoloGameRecord } from '@trainer/data';

import { favoritesCopy } from '../copy/favorites.js';
import { historyCopy } from '../copy/history.js';
import { videoAnalyzeCopy } from '../copy/video-analyze.js';
import { FavoriteHeart, type FavoritesState } from '../favorites/index.js';
import { DataTable, type DataTableColumn, PAGE_SIZE, WhenCell } from '../tables/DataTable.js';
import { fmt } from '../tables/format.js';
import { CategoryChip } from '../tags/CategoryChip.js';
import type { AnalysisTarget } from './analysis-target.js';
import { DeleteGamesDialog } from './DeleteGamesDialog.js';
import { gameShareUrl } from './game-share.js';
import type { HistorySoloDb } from './History.js';
import {
  ALL_SOLO_FILTERS,
  filterSoloGames,
  type SoloFilters,
  soloStartLevels,
} from './solo-filters.js';
import { SoloFiltersButton } from './SoloFiltersButton.js';
import { gameTypeChipLabel } from './timeline.js';
import { VideoAnalyzePanel } from './VideoAnalyzePanel.js';

/** Games played on the site don't get a label. */
const SOURCE_CHIP_HUE: Record<Exclude<SoloGameRecord['source'], 'clone'>, string> = {
  console: 'chip-source-console',
  video: 'chip-source-video',
};

/** A solo game's kind for the Type facet and the Type sort. */
function soloTypeLabel(g: SoloGameRecord): string {
  return gameTypeChipLabel(g.gameType) ?? historyCopy.gameTypeAType;
}

function RecordingChip({ kind }: { kind: SoloGameRecord['recording'] }) {
  if (kind === 'replay') {
    return (
      <span
        className="faint"
        data-testid="history-recording"
        title={historyCopy.recordingReplayTitle}
      >
        {historyCopy.recordingReplay}
      </span>
    );
  }
  const [cls, label, title] =
    kind === 'stub'
      ? (['recording-stub', historyCopy.recordingStub, historyCopy.recordingStubTitle] as const)
      : (['recording-none', historyCopy.recordingNone, historyCopy.recordingNoneTitle] as const);
  return (
    <CategoryChip hue={cls} testId="history-recording" title={title}>
      {label}
    </CategoryChip>
  );
}

export interface SoloTabProps {
  soloGames: SoloGameRecord[];
  pbSetters: ReadonlySet<string>;
  userId: string;
  soloDb?: HistorySoloDb;
  loading: boolean;
  opening: string | null;
  onAnalyze: (game: SoloGameRecord) => void | Promise<void>;
  onVideoAnalyzed: (target: AnalysisTarget) => void;
  /** Refreshes the loaded solo list after a video game saves. */
  onVideoSaved: () => void;
  compareMode: boolean;
  onToggleCompare: () => void;
  selectedSoloIds: ReadonlySet<string>;
  onToggleSelected: (id: string) => void;
  resolvingTrends: boolean;
  onRunTrends: () => void;
  compareNote: string | null;
  favorites?: FavoritesState;
  /** Missing on other people's pages. Hides Select games. */
  onDeleteGames?: (ids: string[]) => Promise<void>;
  /** Someone else's page. You can watch their games but not add, compare or delete. */
  foreign?: boolean;
}

export function SoloTab({
  soloGames,
  pbSetters,
  userId,
  soloDb,
  loading,
  opening,
  onAnalyze,
  onVideoAnalyzed,
  onVideoSaved,
  compareMode,
  onToggleCompare,
  selectedSoloIds,
  onToggleSelected,
  resolvingTrends,
  onRunTrends,
  compareNote,
  favorites,
  onDeleteGames,
  foreign = false,
}: SoloTabProps) {
  const [filters, setFilters] = useState<SoloFilters>(ALL_SOLO_FILTERS);
  const [videoPanelOpen, setVideoPanelOpen] = useState(false);
  // Checkboxes only show after pressing Select games, so nobody deletes by accident.
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteNote, setDeleteNote] = useState<string | null>(null);

  // Only games with a full recording.
  const soloAnalyzable = (g: SoloGameRecord) =>
    Boolean(soloDb?.getSoloGameLog) && g.recording === 'replay';

  const levels = soloStartLevels(soloGames);
  const visible = filterSoloGames(
    soloGames,
    filters,
    favorites ? (g) => favorites.isFavorited({ soloGameId: g.id }) : undefined,
  );

  // Only delete games they can see. Changing the filter can hide some they'd ticked.
  const pickedGames = visible.filter((g) => picked.has(g.id));

  const leaveSelectMode = () => {
    setSelectMode(false);
    setPicked(new Set());
    setConfirming(false);
  };

  const togglePicked = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirmDelete = async () => {
    if (!onDeleteGames || pickedGames.length === 0) return;
    setDeleting(true);
    setDeleteNote(null);
    try {
      await onDeleteGames(pickedGames.map((g) => g.id));
      leaveSelectMode();
    } catch {
      // Say that nothing was deleted.
      setConfirming(false);
      setDeleteNote(historyCopy.deleteFailed);
    } finally {
      setDeleting(false);
    }
  };

  // Hide a column when every game would say the same thing.
  const quiet = new Set<string>();
  if (soloGames.every((g) => g.source === 'clone' && !g.testGame)) quiet.add('source');
  if (soloGames.every((g) => soloTypeLabel(g) === historyCopy.gameTypeAType)) quiet.add('type');
  if (soloGames.every((g) => g.recording === 'replay')) quiet.add('recording');

  const columns: DataTableColumn<SoloGameRecord>[] = [
    ...(selectMode
      ? [
          {
            key: 'select',
            header: '',
            align: 'center' as const,
            render: (g: SoloGameRecord) => (
              <input
                type="checkbox"
                aria-label={historyCopy.selectCheckboxLabel}
                data-testid="history-select-checkbox"
                checked={picked.has(g.id)}
                onChange={() => togglePicked(g.id)}
              />
            ),
          },
        ]
      : []),
    ...(favorites
      ? [
          {
            key: 'favorite',
            header: '',
            align: 'center' as const,
            // On a phone, keep when, score and lines.
            narrowHidden: true,
            render: (g: SoloGameRecord) => (
              <FavoriteHeart
                favorited={favorites.isFavorited({ soloGameId: g.id })}
                onToggle={() => favorites.toggle({ soloGameId: g.id })}
              />
            ),
          },
        ]
      : []),
    {
      key: 'when',
      header: historyCopy.colWhen,
      sortValue: (g) => new Date(g.playedAt).getTime(),
      render: (g) => <WhenCell iso={g.playedAt} />,
    },
    {
      key: 'score',
      header: historyCopy.colScore,
      sortValue: (g) => g.score,
      cellTestId: () => 'history-result',
      render: (g) => {
        const isPB = pbSetters.has(g.id);
        return (
          <>
            <span className={isPB ? 'score-you is-win' : 'score-you'}>{fmt(g.score)}</span>
            {isPB ? <span className="badge badge-win pb-badge">{historyCopy.newPb}</span> : null}
          </>
        );
      },
    },
    {
      key: 'start',
      header: historyCopy.colStart,
      align: 'center',
      numeric: true,
      narrowHidden: true,
      sortValue: (g) => g.startLevel,
      render: (g) => g.startLevel,
    },
    {
      key: 'lines',
      header: historyCopy.colLines,
      align: 'center',
      numeric: true,
      sortValue: (g) => g.lines,
      render: (g) => g.lines,
    },
    {
      key: 'source',
      header: historyCopy.colSource,
      narrowHidden: true,
      sortValue: (g) => (g.testGame ? 'test' : g.source),
      defaultDir: 'asc',
      cellTestId: () => 'history-source',
      render: (g) =>
        g.testGame ? (
          <CategoryChip hue="chip-test">{historyCopy.testChip}</CategoryChip>
        ) : g.source === 'clone' ? (
          <span className="faint">{historyCopy.sourceInApp}</span>
        ) : (
          <CategoryChip hue={SOURCE_CHIP_HUE[g.source]}>
            {g.source === 'console' ? historyCopy.sourceConsole : historyCopy.sourceVideo}
          </CategoryChip>
        ),
    },
    {
      key: 'type',
      header: historyCopy.colType,
      narrowHidden: true,
      sortValue: (g) => soloTypeLabel(g),
      defaultDir: 'asc',
      cellTestId: () => 'history-type',
      render: (g) => {
        const typeLabel = gameTypeChipLabel(g.gameType);
        return typeLabel ? (
          <CategoryChip hue={g.gameType === 'pal' ? 'chip-pal' : 'chip-type'}>
            {typeLabel}
          </CategoryChip>
        ) : (
          <span className="faint">{historyCopy.gameTypeAType}</span>
        );
      },
    },
    {
      key: 'recording',
      header: historyCopy.colRecording,
      narrowHidden: true,
      sortValue: (g) => (g.recording === 'replay' ? 2 : g.recording === 'stub' ? 1 : 0),
      render: (g) => <RecordingChip kind={g.recording} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      // Phone-fit: the analyze/compare action drops at 720.
      narrowHidden: true,
      render: (g) =>
        compareMode ? (
          soloAnalyzable(g) ? (
            <input
              type="checkbox"
              aria-label={historyCopy.compareCheckboxLabel}
              data-testid="history-compare-checkbox"
              checked={selectedSoloIds.has(g.id)}
              onChange={() => onToggleSelected(g.id)}
            />
          ) : null
        ) : soloAnalyzable(g) ? (
          <span className="row-inline">
            <button
              type="button"
              aria-label={historyCopy.analyzeGameLabel}
              className="cta-ghost cta-ghost-sm"
              disabled={opening === g.id}
              onClick={() => void onAnalyze(g)}
            >
              {opening === g.id ? historyCopy.opening : historyCopy.analyze}
            </button>
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              aria-label={historyCopy.shareLabel}
              onClick={() =>
                void navigator.clipboard?.writeText(gameShareUrl(g.id)).catch(() => {})
              }
            >
              {historyCopy.share}
            </button>
          </span>
        ) : null,
    },
  ];

  const bar = (
    <div className="solo-bar" data-testid="solo-facets">
      <SoloFiltersButton
        filters={filters}
        onChange={setFilters}
        levels={levels}
        hasFavorites={Boolean(favorites)}
        favoritesNote={favorites ? favoritesCopy.count(favorites.count) : undefined}
      />
      {/* Same height for all three, so the table doesn't move. */}
      <div className="solo-bar-actions">
        {compareMode ? (
          <>
            <span className="muted" data-testid="history-compare-count">
              {historyCopy.compareCount(selectedSoloIds.size)}
            </span>
            <button
              type="button"
              className="cta-primary cta-ghost-sm"
              disabled={selectedSoloIds.size < 2 || resolvingTrends}
              onClick={onRunTrends}
            >
              {resolvingTrends ? historyCopy.opening : historyCopy.compareRunButton}
            </button>
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              data-testid="history-compare-toggle"
              onClick={onToggleCompare}
            >
              {historyCopy.compareCancelButton}
            </button>
          </>
        ) : selectMode ? (
          <>
            <span className="muted" data-testid="history-select-count">
              {pickedGames.length === 0
                ? historyCopy.selectHint
                : historyCopy.selectCount(pickedGames.length)}
            </span>
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              onClick={() => setPicked(new Set(visible.map((g) => g.id)))}
            >
              {historyCopy.selectAllShown}
            </button>
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              disabled={pickedGames.length === 0}
              onClick={() => setPicked(new Set())}
            >
              {historyCopy.selectClear}
            </button>
            <button
              type="button"
              className="danger-button"
              data-testid="history-delete-button"
              disabled={pickedGames.length === 0}
              onClick={() => setConfirming(true)}
            >
              {historyCopy.deleteButton}
            </button>
            <button type="button" className="cta-ghost cta-ghost-sm" onClick={leaveSelectMode}>
              {historyCopy.selectCancelButton}
            </button>
          </>
        ) : (
          <>
            {foreign ? null : (
              <>
                <button
                  type="button"
                  className="cta-ghost cta-ghost-sm"
                  onClick={() => setVideoPanelOpen((open) => !open)}
                >
                  {videoAnalyzeCopy.openButton}
                </button>
                <button
                  type="button"
                  className="cta-ghost cta-ghost-sm"
                  data-testid="history-compare-toggle"
                  onClick={onToggleCompare}
                >
                  {historyCopy.compareGamesButton}
                </button>
              </>
            )}
            {onDeleteGames ? (
              <button
                type="button"
                className="cta-ghost cta-ghost-sm"
                data-testid="history-select-toggle"
                onClick={() => {
                  setDeleteNote(null);
                  setSelectMode(true);
                }}
              >
                {historyCopy.selectGamesButton}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {compareNote ? <p role="alert">{compareNote}</p> : null}
      {deleteNote ? <p role="alert">{deleteNote}</p> : null}

      {confirming ? (
        <DeleteGamesDialog
          games={pickedGames}
          busy={deleting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}

      {videoPanelOpen ? (
        <VideoAnalyzePanel
          userId={userId}
          insertSoloGame={soloDb?.insertSoloGame}
          onAnalyze={(target) => {
            setVideoPanelOpen(false);
            onVideoAnalyzed(target);
          }}
          onSaved={onVideoSaved}
          onClose={() => setVideoPanelOpen(false)}
        />
      ) : null}

      <DataTable
        bar={bar}
        placeholder={
          loading ? (
            <p>{historyCopy.loading}</p>
          ) : visible.length === 0 ? (
            <p data-testid="history-empty">{historyCopy.empty}</p>
          ) : null
        }
        columns={columns.filter((c) => !quiet.has(c.key))}
        rows={visible}
        defaultSort={[{ col: 'when', dir: 'desc' }]}
        rowKey={(g) => g.id}
        rowTestId={() => 'history-row'}
        pageSize={PAGE_SIZE}
        pageResetKey={filters}
        testId="history-table-solo"
      />
    </>
  );
}
