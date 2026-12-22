/** The Filters button for solo games. */

import { useEffect, useRef, useState } from 'react';

import { favoritesCopy } from '../copy/favorites.js';
import { historyCopy } from '../copy/history.js';
import {
  ALL_SOLO_FILTERS,
  narrowedFilterCount,
  SOLO_KINDS,
  SOLO_RECORDINGS,
  SOLO_SOURCES,
  type SoloFilters,
  type SoloKind,
  type SoloRecording,
  type SoloSource,
  toggleFilterKey,
} from './solo-filters.js';

const SOURCE_LABELS: Record<SoloSource, string> = {
  console: historyCopy.filterConsole,
  video: historyCopy.filterVideo,
  clone: historyCopy.filterInApp,
};

const KIND_LABELS: Record<SoloKind, string> = {
  atype: historyCopy.facetATypeLabel,
  pal: historyCopy.gameTypePal,
  practice: historyCopy.facetPracticeLabel,
};

const RECORDING_LABELS: Record<SoloRecording, string> = {
  recorded: historyCopy.facetRecordedLabel,
  not: historyCopy.facetNotRecordedLabel,
};

function FilterCheck({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label className="filter-check">
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span>{label}</span>
    </label>
  );
}

export interface SoloFiltersButtonProps {
  filters: SoloFilters;
  onChange: (next: SoloFilters) => void;
  levels: readonly number[];
  hasFavorites?: boolean;
  /** This is the only place on the site it shows. */
  favoritesNote?: string;
}

export function SoloFiltersButton({
  filters,
  onChange,
  levels,
  hasFavorites = false,
  favoritesNote,
}: SoloFiltersButtonProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const narrowed = narrowedFilterCount(filters, levels);

  return (
    <div className="solo-filters" ref={rootRef}>
      <button
        type="button"
        className={narrowed > 0 ? 'cta-ghost cta-ghost-sm is-filtered' : 'cta-ghost cta-ghost-sm'}
        aria-expanded={open}
        aria-label={historyCopy.filtersButtonLabel(narrowed)}
        data-testid="solo-filters-button"
        onClick={() => setOpen((o) => !o)}
      >
        {historyCopy.filtersButton}
        {/* Always the same width, so the button never changes size. */}
        <span className="filters-count" aria-hidden="true">
          {narrowed > 0 ? narrowed : ''}
        </span>
      </button>
      {open ? (
        <div className="solo-filters-panel" data-testid="solo-filters-panel">
          <div className="solo-filters-cols">
            <div className="solo-filters-col">
              <h4>{historyCopy.facetSourceLegend}</h4>
              {SOLO_SOURCES.map((k) => (
                <FilterCheck
                  key={k}
                  label={SOURCE_LABELS[k]}
                  checked={filters.sources.has(k)}
                  onToggle={() =>
                    onChange({ ...filters, sources: toggleFilterKey(filters.sources, k) })
                  }
                />
              ))}
              <h4>{historyCopy.facetRecordingLegend}</h4>
              {SOLO_RECORDINGS.map((k) => (
                <FilterCheck
                  key={k}
                  label={RECORDING_LABELS[k]}
                  checked={filters.recordings.has(k)}
                  onToggle={() =>
                    onChange({ ...filters, recordings: toggleFilterKey(filters.recordings, k) })
                  }
                />
              ))}
            </div>
            <div className="solo-filters-col">
              <h4>{historyCopy.facetTypeLegend}</h4>
              {SOLO_KINDS.map((k) => (
                <FilterCheck
                  key={k}
                  label={KIND_LABELS[k]}
                  checked={filters.kinds.has(k)}
                  onToggle={() =>
                    onChange({ ...filters, kinds: toggleFilterKey(filters.kinds, k) })
                  }
                />
              ))}
              {hasFavorites ? (
                <>
                  <h4>{favoritesCopy.facetLegend}</h4>
                  <FilterCheck
                    label={favoritesCopy.facetLabel}
                    checked={filters.favoritedOnly}
                    onToggle={() => onChange({ ...filters, favoritedOnly: !filters.favoritedOnly })}
                  />
                  {favoritesNote ? (
                    <span className="favorites-count" data-testid="favorites-count">
                      {favoritesNote}
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="solo-filters-col">
              <h4>{historyCopy.facetStartLegend}</h4>
              {/* This list can get long, so it scrolls by itself. */}
              <div className="solo-filters-scroll">
                {levels.map((lv) => (
                  <FilterCheck
                    key={lv}
                    label={historyCopy.facetStartLevel(lv)}
                    checked={!filters.excludedStarts.has(lv)}
                    onToggle={() =>
                      onChange({
                        ...filters,
                        excludedStarts: toggleFilterKey(filters.excludedStarts, lv),
                      })
                    }
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="solo-filters-foot">
            <button
              type="button"
              className="cta-ghost cta-ghost-sm"
              disabled={narrowed === 0}
              onClick={() => onChange(ALL_SOLO_FILTERS)}
            >
              {historyCopy.filtersClear}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
