/** The table behind History and the Leaderboard. */

import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react';

import { tablesCopy } from '../copy/tables.js';
import { fadeItem, m, staggerParent } from '../motion/motion.js';

export type SortDir = 'asc' | 'desc';
/** The column clicked last comes first, and the ones before it break ties. */
export type SortKey<C extends string> = { col: C; dir: SortDir };

/** Rows shown per page before the pager walks to the next chunk. */
export const PAGE_SIZE = 20;

export function restackSort<C extends string>(
  prev: readonly SortKey<C>[],
  col: C,
  dir0: SortDir,
): SortKey<C>[] {
  if (prev[0]?.col === col) {
    return [{ col, dir: prev[0].dir === 'asc' ? 'desc' : 'asc' }, ...prev.slice(1)];
  }
  return [{ col, dir: dir0 }, ...prev.filter((s) => s.col !== col)];
}

export function compareRows<T, C extends string>(
  a: T,
  b: T,
  stack: readonly SortKey<C>[],
  fallback: readonly SortKey<C>[],
  value: (row: T, col: C) => number | string,
): number {
  const levels = stack.length ? stack : fallback;
  for (const { col, dir } of levels) {
    const va = value(a, col);
    const vb = value(b, col);
    let c: number;
    if (typeof va === 'string' || typeof vb === 'string') {
      c = String(va).localeCompare(String(vb), undefined, { sensitivity: 'base' });
    } else {
      c = va - vb;
    }
    if (c !== 0) return dir === 'asc' ? c : -c;
  }
  return 0;
}

export interface SortHeaderProps<Col extends string> {
  col: Col;
  label: string;
  className?: string;
  stack: readonly SortKey<Col>[];
  onSort: (col: Col) => void;
}

export function SortHeader<Col extends string>({
  col,
  label,
  className,
  stack,
  onSort,
}: SortHeaderProps<Col>) {
  const idx = stack.findIndex((s) => s.col === col);
  const active = idx >= 0;
  const dir = active ? stack[idx].dir : null;
  const ariaSort = !active ? 'none' : dir === 'asc' ? 'ascending' : 'descending';
  return (
    <th className={className} aria-sort={ariaSort}>
      <button
        type="button"
        className="sort-th"
        onClick={() => onSort(col)}
        aria-label={tablesCopy.sortByLabel(label)}
      >
        <span>{label}</span>
        {active ? (
          <span className="sort-ind" aria-hidden="true">
            {dir === 'asc' ? '▲' : '▼'}
            {stack.length > 1 ? <span className="sort-rank">{idx + 1}</span> : null}
          </span>
        ) : null}
      </button>
    </th>
  );
}

export interface ResetSortButtonProps {
  active: boolean;
  onReset: () => void;
}

export function ResetSortButton({ active, onReset }: ResetSortButtonProps) {
  return (
    <button
      type="button"
      className="cta-ghost cta-ghost-sm"
      data-testid="history-sort-reset"
      disabled={!active}
      title={tablesCopy.sortResetTitle}
      onClick={onReset}
    >
      {tablesCopy.sortResetButton}
    </button>
  );
}

export interface WhenCellProps {
  iso: string;
}

/** The when cell's content: time over date, shared across every record table. */
export function WhenCell({ iso }: WhenCellProps) {
  const d = new Date(iso);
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
}

export interface PagerProps {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}

/** The pager under the table: a page at a time, always newest-first. */
export function Pager({ page, pageCount, onPage }: PagerProps) {
  return (
    <div className="history-pager">
      <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)}>
        {tablesCopy.pagerPrevious}
      </button>
      <span data-testid="history-page">{tablesCopy.pageOf(page + 1, pageCount)}</span>
      <button type="button" disabled={page >= pageCount - 1} onClick={() => onPage(page + 1)}>
        {tablesCopy.pagerNext}
      </button>
    </div>
  );
}

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  /** Header and cells align together; numeric columns should be 'right'. */
  align?: 'left' | 'center' | 'right';
  numeric?: boolean;
  /** The emphasized cell (a leaderboard's rating column). */
  strong?: boolean;
  /** Hidden on a phone. */
  narrowHidden?: boolean;
  sortValue?: (row: Row) => number | string;
  defaultDir?: SortDir;
  /** A `data-testid` for this column's cell, varying by row when needed. */
  cellTestId?: (row: Row) => string | undefined;
  render: (row: Row) => ReactNode;
}

/** A row's expand/collapse control, when the whole row is the toggle. */
export interface RowToggle {
  expanded: boolean;
  label: string;
  onToggle: () => void;
}

export interface DataTableProps<Row> {
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  /** Leave it out to keep the order the rows came in. */
  defaultSort?: readonly SortKey<string>[];
  rowKey: (row: Row) => string;
  /** Marks the viewer's own row for the accent wash. */
  isOwnRow?: (row: Row) => boolean;
  /** Rows per page; omit for no paging. */
  pageSize?: number;
  rowClass?: (row: Row) => string | undefined;
  rowTestId?: (row: Row) => string | undefined;
  rowToggle?: (row: Row) => RowToggle | null;
  /** Shown under the row, like the games in a set. They don't sort or count toward the page. */
  childRows?: (row: Row) => readonly Row[] | null;
  /** Your own row, when you're too far down to be on the board. */
  pinned?: { row: Row; testId?: string } | null;
  /** When this changes, go back to page 1. */
  pageResetKey?: unknown;
  bar?: ReactNode;
  /** Shown instead of the table, for loading or empty. */
  placeholder?: ReactNode;
  testId?: string;
}

const alignClass = (col: Pick<DataTableColumn<unknown>, 'align'>) =>
  col.align === 'right' ? 'cell-right' : col.align === 'center' ? 'cell-center' : '';

const headerClass = (col: Pick<DataTableColumn<unknown>, 'align' | 'narrowHidden'>) =>
  [alignClass(col), col.narrowHidden ? 'cell-narrow-hidden' : ''].filter(Boolean).join(' ') ||
  undefined;

function GapRow({ colSpan }: { colSpan: number }) {
  return (
    <tr aria-hidden="true">
      <td colSpan={colSpan} className="cell-center faint">
        ···
      </td>
    </tr>
  );
}

export function DataTable<Row>({
  columns,
  rows,
  defaultSort,
  rowKey,
  isOwnRow,
  pageSize,
  rowClass,
  rowTestId,
  rowToggle,
  childRows,
  pinned,
  pageResetKey,
  bar,
  placeholder,
  testId,
}: DataTableProps<Row>) {
  const [stack, setStack] = useState<readonly SortKey<string>[]>([]);
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [pageResetKey]);

  const sortable = columns.filter((c) => c.sortValue);
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const fallback = defaultSort ?? [];
  const sorted =
    stack.length || fallback.length
      ? [...rows].sort((a, b) =>
          compareRows(a, b, stack, fallback, (row, col) => byKey.get(col)?.sortValue?.(row) ?? 0),
        )
      : rows;
  const pageCount = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const clampedPage = Math.min(page, pageCount - 1);
  const slice = pageSize
    ? sorted.slice(clampedPage * pageSize, (clampedPage + 1) * pageSize)
    : sorted;

  const onSort = (col: string) => {
    setStack((prev) => restackSort(prev, col, byKey.get(col)?.defaultDir ?? 'desc'));
    setPage(0);
  };

  const cells = (row: Row) =>
    columns.map((col) => (
      <td
        key={col.key}
        data-testid={col.cellTestId?.(row)}
        className={
          [
            alignClass(col),
            col.numeric ? 'cell-num' : '',
            col.strong ? 'cell-strong' : '',
            col.narrowHidden ? 'cell-narrow-hidden' : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        {col.render(row)}
      </td>
    ));

  const renderRow = (row: Row): ReactNode[] => {
    const toggle = rowToggle?.(row) ?? null;
    const self = (
      <m.tr
        key={rowKey(row)}
        data-me={isOwnRow?.(row) || undefined}
        data-testid={rowTestId?.(row)}
        className={rowClass?.(row)}
        variants={fadeItem}
        {...(toggle
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-expanded': toggle.expanded,
              'aria-label': toggle.label,
              onClick: toggle.onToggle,
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle.onToggle();
                }
              },
            }
          : {})}
      >
        {cells(row)}
      </m.tr>
    );
    const nested = childRows?.(row);
    return nested?.length ? [self, ...nested.map((child) => renderRow(child))].flat() : [self];
  };

  if (placeholder) {
    return (
      <div>
        {bar ? <div className="record-table-bar">{bar}</div> : null}
        {placeholder}
      </div>
    );
  }

  return (
    <div data-testid={testId}>
      {sortable.length > 0 || bar ? (
        <div className="record-table-bar">
          {bar}
          {sortable.length > 0 ? (
            <ResetSortButton
              active={stack.length > 0}
              onReset={() => {
                setStack([]);
                setPage(0);
              }}
            />
          ) : null}
        </div>
      ) : null}
      <table className="record-table">
        <thead>
          <tr>
            {columns.map((col) =>
              col.sortValue ? (
                <SortHeader
                  key={col.key}
                  col={col.key}
                  label={col.header}
                  className={headerClass(col)}
                  stack={stack}
                  onSort={onSort}
                />
              ) : (
                <th key={col.key} className={headerClass(col)}>
                  {col.header}
                </th>
              ),
            )}
          </tr>
        </thead>
        <m.tbody variants={staggerParent} initial="hidden" animate="visible">
          {slice.flatMap((row) => renderRow(row))}
          {pinned ? (
            <>
              <GapRow colSpan={columns.length} />
              <tr data-me data-testid={pinned.testId}>
                {cells(pinned.row)}
              </tr>
            </>
          ) : null}
        </m.tbody>
      </table>
      {pageCount > 1 ? <Pager page={clampedPage} pageCount={pageCount} onPage={setPage} /> : null}
    </div>
  );
}
