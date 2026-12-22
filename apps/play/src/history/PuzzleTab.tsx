/** The Puzzles tab in History. */

import { useState } from 'react';

import type { AttemptHistoryEntry } from '@trainer/data';

import { historyCopy } from '../copy/history.js';
import { formatPuzzleRatingDelta } from '../copy/shared.js';
import { DataTable, type DataTableColumn, PAGE_SIZE, WhenCell } from '../tables/DataTable.js';
import { PerTypeStats } from '../tags/PerTypeStats.js';
import { perTypeStats } from '../tags/tag-stats.js';
import { TagChips } from '../tags/TagChips.js';
import { FacetCheck } from './History.js';

export interface PuzzleTabProps {
  attempts: AttemptHistoryEntry[] | null;
  puzzleDeltas: ReadonlyMap<string, number | null>;
  loading: boolean;
  opening: string | null;
  /** Missing for other players, because we never show their moves. */
  onReview?: (attempt: AttemptHistoryEntry) => void | Promise<void>;
  compareNote: string | null;
}

export function PuzzleTab({
  attempts,
  puzzleDeltas,
  loading,
  opening,
  onReview,
  compareNote,
}: PuzzleTabProps) {
  const [showSolved, setShowSolved] = useState(true);
  const [showFailed, setShowFailed] = useState(true);

  const visible = (attempts ?? []).filter((a) => (a.solved ? showSolved : showFailed));

  const columns: DataTableColumn<AttemptHistoryEntry>[] = [
    {
      key: 'when',
      header: historyCopy.colWhen,
      sortValue: (a) => new Date(a.createdAt).getTime(),
      render: (a) => <WhenCell iso={a.createdAt} />,
    },
    {
      key: 'puzzle',
      header: historyCopy.colPuzzle,
      sortValue: (a) => a.number ?? 0,
      render: (a) => (
        <div className="pz-cell">
          <span className="pz-num">#{a.number ?? '?'}</span>
          <TagChips tags={a.tags} />
        </div>
      ),
    },
    {
      key: 'difficulty',
      header: historyCopy.colDifficulty,
      align: 'center',
      numeric: true,
      sortValue: (a) => a.difficulty ?? -1,
      render: (a) => (a.difficulty !== null ? Math.round(a.difficulty) : '-'),
    },
    {
      key: 'result',
      header: historyCopy.colResult,
      align: 'center',
      sortValue: (a) => (a.solved ? 1 : 0),
      cellTestId: () => 'history-result',
      render: (a) => (
        <span className={a.solved ? 'badge badge-win' : 'badge badge-loss'}>
          {a.solved ? historyCopy.solved : historyCopy.failed}
        </span>
      ),
    },
    {
      key: 'rating',
      header: historyCopy.colRating,
      align: 'right',
      sortValue: (a) => puzzleDeltas.get(a.id) ?? 0,
      cellTestId: () => 'history-delta',
      render: (a) => {
        const delta = puzzleDeltas.get(a.id) ?? null;
        return delta !== null ? (
          <span className={delta >= 0 ? 'delta-up' : 'delta-down'}>
            {formatPuzzleRatingDelta(delta)}
          </span>
        ) : (
          <span className="rating-move is-empty">-</span>
        );
      },
    },
    ...(onReview
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right' as const,
            render: (a: AttemptHistoryEntry) => (
              <button
                type="button"
                aria-label={historyCopy.reviewAttemptLabel}
                className="cta-ghost cta-ghost-sm"
                disabled={a.difficulty === null || opening === a.id}
                title={a.difficulty === null ? historyCopy.puzzleGone : undefined}
                onClick={() => void onReview(a)}
              >
                {opening === a.id ? historyCopy.opening : historyCopy.review}
              </button>
            ),
          },
        ]
      : []),
  ];

  const facetBar = (
    <div className="facets-row" data-testid="puzzle-facets">
      <fieldset className="facet-group">
        <legend>{historyCopy.facetResultLegend}</legend>
        <FacetCheck
          checked={showSolved}
          onChange={() => setShowSolved((v) => !v)}
          label={historyCopy.filterSolved}
        />
        <FacetCheck
          checked={showFailed}
          onChange={() => setShowFailed((v) => !v)}
          label={historyCopy.filterFailed}
        />
      </fieldset>
    </div>
  );

  return (
    <>
      <PerTypeStats stats={perTypeStats(attempts ?? [])} compact collapsible />

      {compareNote ? <p role="alert">{compareNote}</p> : null}

      <DataTable
        bar={facetBar}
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
        rowKey={(a) => a.id}
        rowTestId={() => 'history-row'}
        pageSize={PAGE_SIZE}
        pageResetKey={`${showSolved}|${showFailed}`}
        testId="history-table-puzzle"
      />
    </>
  );
}
