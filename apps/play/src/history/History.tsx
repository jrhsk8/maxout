/** The History page. */

import { lazy, useEffect, useMemo, useState } from 'react';

import { COLS, decodeBoard, decodeColors, type PuzzleTag, ROWS } from '@trainer/core';
import {
  type AttemptHistoryEntry,
  type DataAccess,
  type DuelMatchRecord,
  type DuelRating,
  type DuelSet,
  type DuelSetRecord,
  type NewFavorite,
  type PlayerDuelRecord,
  type PlayerProfileStats,
  type Puzzle,
  type SoloGameRecord,
  type SoloLinesBest,
} from '@trainer/data';
import type { NesRegion } from '@trainer/game';

import type { CoachReport, TrendsGameEntry } from '../coaching/index.js';
import { historyCopy } from '../copy/history.js';
import { proCopy } from '../copy/pro.js';
import { MODE_WORDS } from '../copy/shared.js';
import { type FavoritesDb, useFavorites } from '../favorites/index.js';
import { Feedback } from '../feedback/index.js';
import { saveCoachNote } from '../home/coach-notes.js';
import { CountUp, listItem, m, staggerParent } from '../motion/motion.js';
import { ProGate } from '../pro/index.js';
import { topPercentile } from '../profile/profile-stats.js';
import { type AnalysisTarget, duelAnalysisTarget, soloAnalysisTarget } from './analysis-target.js';
import {
  arrangeRankedEntries,
  historyReaches29,
  pbSetterIds,
  type RankedRow,
  toRankedRow,
} from './history-arrange.js';
import { PuzzleTab } from './PuzzleTab.js';
import { RankedTab } from './RankedTab.js';

// Loaded only when they're opened.
const AnalysisView = lazy(() =>
  import('../analysis/AnalysisView.js').then((m) => ({ default: m.AnalysisView })),
);
const TrendsReport = lazy(() =>
  import('../coaching/TrendsReport.js').then((m) => ({ default: m.TrendsReport })),
);
const DuelReplay = lazy(() =>
  import('../duel/DuelReplay.js').then((m) => ({ default: m.DuelReplay })),
);
const DuelSetReplay = lazy(() =>
  import('../duel/DuelSetReplay.js').then((m) => ({ default: m.DuelSetReplay })),
);
import { SoloTab } from './SoloTab.js';
import { puzzleRatingDeltas } from './timeline.js';

export type HistoryMode = 'puzzle' | 'solo' | 'ranked';

const MODE_DEFS: readonly { mode: HistoryMode; label: string }[] = [
  { mode: 'solo', label: MODE_WORDS.solo },
  { mode: 'ranked', label: MODE_WORDS.ranked },
  { mode: 'puzzle', label: MODE_WORDS.puzzles },
];

export type HistoryDb = Pick<DataAccess, 'getUserAttemptHistory' | 'getPuzzle'> &
  Partial<Pick<DataAccess, 'getPlayerProfileStats' | 'getSoloLinesBest'>>;

export type HistorySoloDb = Pick<DataAccess, 'getUserSoloGames'> &
  Partial<Pick<DataAccess, 'getSoloGameLog' | 'insertSoloGame' | 'deleteSoloGames'>>;

export type HistoryDuelDb = Pick<
  DataAccess,
  | 'getUserDuelMatches'
  | 'getUserDuelSets'
  | 'getUsernames'
  | 'getPlayerTags'
  | 'listBotPersonas'
  | 'getBotGame'
  | 'getDuelRating'
  | 'getPlayerDuelRecord'
>;

export interface HistoryProps {
  db: HistoryDb;
  userId: string;
  soloDb?: HistorySoloDb;
  duelDb?: HistoryDuelDb;
  /** Missing when they aren't signed in. Hides favorites. */
  favoritesDb?: FavoritesDb;
  /** Opens a human ranked opponent's profile hub; absent leaves names unlinked. */
  onOpenProfile?: (userId: string, username: string) => void;
  onOpenBot?: (key: string) => void;
  initialMode?: HistoryMode;
  /** Fires when the player switches mode, so the shell can persist it. */
  onModeChange?: (mode: HistoryMode) => void;
  onPracticeSeed?: (seed: string, startLevel: number, region?: NesRegion) => void;
  /** Opens Drill pre-filtered to a coaching habit's mapped tag family. */
  onFocusTags?: (tags: PuzzleTag[]) => void;
  isPro?: boolean;
  onSeePro?: () => void;
  foreign?: boolean;
}

function ModeSelector({
  mode,
  counts,
  onSelect,
}: {
  mode: HistoryMode;
  counts: Record<HistoryMode, number>;
  onSelect: (mode: HistoryMode) => void;
}) {
  return (
    <div
      className="mode-seg"
      role="tablist"
      aria-label={historyCopy.modeSelectorLabel}
      data-testid="history-mode-seg"
    >
      {MODE_DEFS.map(({ mode: m2, label }) => {
        const active = mode === m2;
        return (
          <button
            key={m2}
            type="button"
            role="tab"
            aria-selected={active}
            className={`mode-seg-btn mode-${m2}${active ? ' is-active' : ''}`}
            onClick={() => onSelect(m2)}
          >
            {active ? <span className="mode-dot" aria-hidden="true" /> : null}
            <span className="mode-seg-label">{label}</span>
            <span className="mode-seg-count">{counts[m2]}</span>
          </button>
        );
      })}
    </div>
  );
}

interface StatBoxData {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'good' | 'bad';
}

const stripCount = (n: number) => Math.round(n).toLocaleString('en-US');

function StatStrip({ boxes }: { boxes: StatBoxData[] }) {
  return (
    <m.div
      className="statbox-row history-strip"
      data-testid="history-strip"
      variants={staggerParent}
      initial="hidden"
      animate="visible"
    >
      {boxes.map((b) => (
        <m.div className="statbox" key={b.label} variants={listItem}>
          <div className="statbox-label">{b.label}</div>
          <div className={['statbox-value', b.tone ? `is-${b.tone}` : ''].join(' ').trim()}>
            {typeof b.value === 'number' ? (
              <CountUp value={b.value} format={stripCount} />
            ) : (
              b.value
            )}
          </div>
          {b.sub ? <div className="statbox-sub">{b.sub}</div> : null}
        </m.div>
      ))}
    </m.div>
  );
}

/** Everything starts ticked. Unticking hides things. */
export function FacetCheck({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <label className="facet-check">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
}

export function History({
  db,
  userId,
  soloDb,
  duelDb,
  favoritesDb,
  onOpenProfile,
  onOpenBot,
  initialMode = 'solo',
  onModeChange,
  onPracticeSeed,
  onFocusTags,
  isPro = false,
  onSeePro,
  foreign = false,
}: HistoryProps) {
  const [mode, setMode] = useState<HistoryMode>(initialMode);
  const favorites = useFavorites(favoritesDb, userId);

  const [attempts, setAttempts] = useState<AttemptHistoryEntry[] | null>(null);
  const [soloGames, setSoloGames] = useState<SoloGameRecord[]>([]);
  const [rankedRows, setRankedRows] = useState<RankedRow[] | null>(duelDb ? null : []);
  const [duelSets, setDuelSets] = useState<DuelSet[]>([]);
  const [openSets, setOpenSets] = useState<ReadonlySet<string>>(new Set());
  const [stats, setStats] = useState<{
    profile: PlayerProfileStats | null;
    linesBest: SoloLinesBest | null;
    duelRecord: PlayerDuelRecord | null;
    duelRating: DuelRating | null;
  }>({ profile: null, linesBest: null, duelRecord: null, duelRating: null });
  const [error, setError] = useState<string | null>(null);

  const [review, setReview] = useState<{ puzzle: Puzzle; attempt: AttemptHistoryEntry } | null>(
    null,
  );
  const [opening, setOpening] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisTarget | null>(null);
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [analysisFavorite, setAnalysisFavorite] = useState<NewFavorite | null>(null);
  const [replay, setReplay] = useState<DuelMatchRecord | null>(null);
  const [theaterSet, setTheaterSet] = useState<DuelSetRecord | null>(null);

  const [compareMode, setCompareMode] = useState(false);
  const [selectedSoloIds, setSelectedSoloIds] = useState<ReadonlySet<string>>(new Set());
  const [resolvingTrends, setResolvingTrends] = useState(false);
  const [compareNote, setCompareNote] = useState<string | null>(null);
  const [trendsGames, setTrendsGames] = useState<TrendsGameEntry[] | null>(null);
  const [gameReportCache, setGameReportCache] = useState<ReadonlyMap<string, CoachReport>>(
    new Map(),
  );

  // One failing doesn't stop the others from showing.
  useEffect(() => {
    let active = true;
    void (async () => {
      const [history, solo, profile, linesBest, duelRecord, duelRating] = await Promise.all([
        db.getUserAttemptHistory(userId).catch((e) => {
          if (active) setError(e instanceof Error ? e.message : historyCopy.loadFailed);
          return [] as AttemptHistoryEntry[];
        }),
        soloDb ? soloDb.getUserSoloGames(userId).catch(() => []) : Promise.resolve([]),
        db.getPlayerProfileStats
          ? db.getPlayerProfileStats(userId).catch(() => null)
          : Promise.resolve(null),
        db.getSoloLinesBest ? db.getSoloLinesBest(userId).catch(() => null) : Promise.resolve(null),
        duelDb ? duelDb.getPlayerDuelRecord(userId).catch(() => null) : Promise.resolve(null),
        duelDb ? duelDb.getDuelRating(userId).catch(() => null) : Promise.resolve(null),
      ]);
      if (!active) return;
      setAttempts(history);
      setSoloGames(solo);
      setStats({ profile, linesBest, duelRecord, duelRating });
    })();
    return () => {
      active = false;
    };
  }, [db, userId, soloDb, duelDb]);

  useEffect(() => {
    if (!duelDb) return;
    let active = true;
    void (async () => {
      try {
        const [records, setRecords] = await Promise.all([
          duelDb.getUserDuelMatches(userId),
          duelDb.getUserDuelSets(userId).catch(() => []),
        ]);
        const oppIds = [
          ...new Set(
            records
              .filter((r) => r.match.botKey === null)
              .map((r) => (r.match.playerA === userId ? r.match.playerB : r.match.playerA)),
          ),
        ];
        const [usernames, tags] = await Promise.all([
          duelDb.getUsernames(oppIds),
          duelDb.getPlayerTags(oppIds),
        ]);
        const botNames = records.some((r) => r.match.botKey !== null)
          ? new Map((await duelDb.listBotPersonas()).map((p) => [p.key, p.name]))
          : new Map<string, string>();
        if (!active) return;
        setRankedRows(
          records.map((record) => toRankedRow(record, userId, usernames, tags, botNames)),
        );
        setDuelSets(setRecords.map((r) => r.set));
      } catch {
        if (active) setRankedRows([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [duelDb, userId]);

  const puzzleDeltas = useMemo(() => puzzleRatingDeltas(attempts ?? []), [attempts]);
  const pbSetters = useMemo(() => pbSetterIds(soloGames), [soloGames]);
  // The coaching report only talks about 29 if they've gotten there.
  const reaches29 = useMemo(
    () => historyReaches29(soloGames, rankedRows ?? [], userId),
    [soloGames, rankedRows, userId],
  );
  const rankedEntries = useMemo(
    () => arrangeRankedEntries(rankedRows ?? [], duelSets, userId),
    [rankedRows, duelSets, userId],
  );

  const counts: Record<HistoryMode, number> = {
    puzzle: attempts?.length ?? 0,
    solo: soloGames.length,
    ranked: rankedEntries.length,
  };

  const selectMode = (next: HistoryMode) => {
    if (next === mode) return;
    setMode(next);
    onModeChange?.(next);
  };

  // So a game saved from a video shows up without a reload.
  const refreshSoloGames = async () => {
    if (!soloDb) return;
    try {
      setSoloGames(await soloDb.getUserSoloGames(userId));
    } catch {
      // The game is saved. It'll show up the next time this loads.
    }
  };

  const deleteSoloGames = async (ids: string[]) => {
    const del = soloDb?.deleteSoloGames;
    if (!del) return;
    await del.call(soloDb, userId, ids);
    const [games, profile, linesBest] = await Promise.all([
      soloDb.getUserSoloGames(userId).catch(() => soloGames.filter((g) => !ids.includes(g.id))),
      db.getPlayerProfileStats
        ? db.getPlayerProfileStats(userId).catch(() => stats.profile)
        : Promise.resolve(stats.profile),
      db.getSoloLinesBest
        ? db.getSoloLinesBest(userId).catch(() => stats.linesBest)
        : Promise.resolve(stats.linesBest),
    ]);
    setSoloGames(games);
    setStats((prev) => ({ ...prev, profile, linesBest }));
    // Don't leave a deleted game picked.
    setSelectedSoloIds((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
  };

  const openReview = async (attempt: AttemptHistoryEntry) => {
    setOpening(attempt.id);
    try {
      const puzzle = await db.getPuzzle(attempt.puzzleId);
      if (puzzle) setReview({ puzzle, attempt });
    } catch {
      // Leave the list alone. They can try again.
    } finally {
      setOpening(null);
    }
  };

  const toggleCompare = () => {
    setCompareMode((v) => !v);
    setSelectedSoloIds(new Set());
    setCompareNote(null);
  };

  const toggleSelected = (id: string) => {
    setSelectedSoloIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Oldest first, because the report compares earlier games to later ones.
  const runTrends = async () => {
    const getLog = soloDb?.getSoloGameLog;
    if (!getLog) return;
    setResolvingTrends(true);
    setCompareNote(null);
    try {
      const picked = soloGames.filter((g) => selectedSoloIds.has(g.id));
      const ordered = [...picked].sort(
        (a, b) => new Date(a.playedAt).getTime() - new Date(b.playedAt).getTime(),
      );
      const entries: TrendsGameEntry[] = [];
      for (const g of ordered) {
        try {
          const result = await soloAnalysisTarget((id) => getLog.call(soloDb, id), g);
          if ('note' in result) continue;
          const t = result.target;
          entries.push({
            id: g.id,
            label: t.label,
            input: {
              label: t.label,
              options: t.options,
              inputs: t.inputs,
              placements: t.placements,
              replay: t.replay,
            },
          });
        } catch {
          // Dropped from the run; see the count check below.
        }
      }
      if (entries.length < 2) {
        setCompareNote(historyCopy.compareResolveFailed);
        return;
      }
      setTrendsGames(entries);
    } finally {
      setResolvingTrends(false);
    }
  };

  const analyzeSolo = async (game: SoloGameRecord) => {
    const getLog = soloDb?.getSoloGameLog;
    if (!getLog) return;
    setOpening(game.id);
    setAnalysisNote(null);
    try {
      const result = await soloAnalysisTarget((id) => getLog.call(soloDb, id), game);
      if ('note' in result) setAnalysisNote(result.note);
      else {
        setAnalysis(result.target);
        setAnalysisFavorite({ soloGameId: game.id });
      }
    } catch (e) {
      setAnalysisNote(e instanceof Error ? e.message : historyCopy.recordingLoadFailed);
    } finally {
      setOpening(null);
    }
  };

  const analyzeDuel = async (record: DuelMatchRecord) => {
    setOpening(record.match.id);
    setAnalysisNote(null);
    try {
      const target = await duelAnalysisTarget(record, userId);
      if (!target) {
        setAnalysisNote(historyCopy.noAnalyzableReplay);
        return;
      }
      setAnalysis(target);
      setAnalysisFavorite({ duelMatchId: record.match.id });
    } catch (e) {
      setAnalysisNote(e instanceof Error ? e.message : historyCopy.replayLoadFailed);
    } finally {
      setOpening(null);
    }
  };

  const toggleSet = (setId: string) => {
    setOpenSets((prev) => {
      const next = new Set(prev);
      if (next.has(setId)) next.delete(setId);
      else next.add(setId);
      return next;
    });
  };

  // --- Full-screen sub-views (review / analyze / replay / trends) ---

  if (trendsGames) {
    const closeTrends = () => {
      setTrendsGames(null);
      setCompareMode(false);
      setSelectedSoloIds(new Set());
    };
    return (
      <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
        {isPro ? (
          <TrendsReport
            games={trendsGames}
            cachedReports={gameReportCache}
            onReportBuilt={(id, built) =>
              setGameReportCache((prev) => {
                const next = new Map(prev);
                next.set(id, built);
                return next;
              })
            }
            onFocusTags={onFocusTags}
            historyReaches29={reaches29}
            onClose={closeTrends}
          />
        ) : (
          <>
            <div className="history-review-bar">
              <button type="button" onClick={closeTrends}>
                {historyCopy.backToHistory}
              </button>
            </div>
            {onSeePro ? (
              <ProGate
                heading={proCopy.trendsGateHeading}
                body={proCopy.trendsGateBody}
                onSeePro={onSeePro}
              />
            ) : null}
          </>
        )}
      </section>
    );
  }

  if (analysis) {
    return (
      <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
        <AnalysisView
          label={analysis.label}
          options={analysis.options}
          inputs={analysis.inputs}
          placements={analysis.placements}
          startLevel={analysis.startLevel}
          replay={analysis.replay}
          pal={analysis.pal}
          onPracticeSeed={onPracticeSeed}
          onFocusTags={onFocusTags}
          isPro={isPro}
          historyReaches29={reaches29}
          onSeePro={onSeePro}
          onCoachRead={(rec, piece) => {
            if (analysisFavorite && 'soloGameId' in analysisFavorite) {
              saveCoachNote(localStorage, userId, analysisFavorite.soloGameId, { rec, piece });
            }
          }}
          onClose={() => {
            setAnalysis(null);
            setAnalysisFavorite(null);
          }}
          favorite={
            favoritesDb && analysisFavorite
              ? {
                  favorited: favorites.isFavorited(analysisFavorite),
                  onToggle: () => favorites.toggle(analysisFavorite),
                  capNote: favorites.capNote,
                }
              : undefined
          }
        />
      </section>
    );
  }

  if (replay && duelDb) {
    return (
      <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
        <DuelReplay record={replay} meId={userId} db={duelDb} onClose={() => setReplay(null)} />
      </section>
    );
  }

  if (theaterSet && duelDb) {
    return (
      <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
        <DuelSetReplay
          setRecord={theaterSet}
          meId={userId}
          db={duelDb}
          onClose={() => setTheaterSet(null)}
        />
      </section>
    );
  }

  if (review) {
    const { puzzle, attempt } = review;
    return (
      <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
        <div className="history-review-bar">
          <button type="button" onClick={() => setReview(null)}>
            {historyCopy.backToHistory}
          </button>
          <span className="history-review-result">
            {attempt.solved ? historyCopy.solved : historyCopy.failed}
          </span>
        </div>
        <Feedback
          board0={decodeBoard(puzzle.board)}
          piece1={puzzle.piece1}
          piece2={puzzle.piece2}
          baseColors={
            puzzle.colors && puzzle.colors.length === ROWS * COLS
              ? decodeColors(puzzle.colors)
              : undefined
          }
          combos={puzzle.combos}
          userLine={attempt.userLine}
        />
      </section>
    );
  }

  // --- The mode's strip and the active tab ---

  const strip = buildStrip(mode, stats);
  const baseLoading = attempts === null;

  return (
    <section data-testid="view-history" aria-label={historyCopy.regionLabel}>
      {/* The top bar already says where you are. */}
      {error ? <p role="alert">{historyCopy.loadError(error)}</p> : null}
      {analysisNote ? <p role="alert">{analysisNote}</p> : null}
      {favorites.capNote ? <p role="alert">{favorites.capNote}</p> : null}

      <div className="panel-hard is-rounded page-card">
        <ModeSelector mode={mode} counts={counts} onSelect={selectMode} />

        <StatStrip boxes={strip} />

        {mode === 'puzzle' ? (
          <PuzzleTab
            attempts={attempts}
            puzzleDeltas={puzzleDeltas}
            loading={baseLoading}
            opening={opening}
            onReview={foreign ? undefined : openReview}
            compareNote={compareNote}
          />
        ) : mode === 'solo' ? (
          <SoloTab
            soloGames={soloGames}
            pbSetters={pbSetters}
            userId={userId}
            soloDb={soloDb}
            loading={baseLoading}
            opening={opening}
            onAnalyze={analyzeSolo}
            onVideoAnalyzed={setAnalysis}
            onVideoSaved={() => void refreshSoloGames()}
            compareMode={compareMode}
            onToggleCompare={toggleCompare}
            selectedSoloIds={selectedSoloIds}
            onToggleSelected={toggleSelected}
            resolvingTrends={resolvingTrends}
            onRunTrends={() => void runTrends()}
            compareNote={compareNote}
            favorites={favoritesDb ? favorites : undefined}
            onDeleteGames={soloDb?.deleteSoloGames ? deleteSoloGames : undefined}
            foreign={foreign}
          />
        ) : (
          <RankedTab
            rankedEntries={rankedEntries}
            loading={baseLoading || rankedRows === null}
            onOpenProfile={onOpenProfile}
            onOpenBot={onOpenBot}
            opening={opening}
            onAnalyze={analyzeDuel}
            onReplay={setReplay}
            onReplaySet={setTheaterSet}
            openSets={openSets}
            onToggleSet={toggleSet}
            compareNote={compareNote}
            favorites={favoritesDb ? favorites : undefined}
          />
        )}
      </div>
      {/* Only for free players, and only where there are replays. */}
      {!isPro && !foreign && mode !== 'puzzle' ? (
        <p className="faint">{proCopy.retentionNote}</p>
      ) : null}
    </section>
  );
}

function buildStrip(
  mode: HistoryMode,
  stats: {
    profile: PlayerProfileStats | null;
    linesBest: SoloLinesBest | null;
    duelRecord: PlayerDuelRecord | null;
    duelRating: DuelRating | null;
  },
): StatBoxData[] {
  if (mode === 'puzzle') {
    const p = stats.profile;
    const attemptsN = p?.ratedCount ?? 0;
    const solved = p?.solved ?? 0;
    const rate = attemptsN > 0 ? `${Math.round((solved / attemptsN) * 100)}%` : '-';
    const topPct = topPercentile(p?.rank);
    return [
      { label: historyCopy.stripSolved, value: solved, tone: 'good' },
      { label: historyCopy.stripAttempts, value: attemptsN },
      { label: historyCopy.stripSolveRate, value: rate },
      {
        label: historyCopy.stripRating,
        value: p?.puzzleRating != null ? Math.round(p.puzzleRating) : '-',
        sub: topPct !== null ? historyCopy.stripTopPercent(topPct) : undefined,
      },
    ];
  }
  if (mode === 'solo') {
    const s = stats.profile?.solo;
    const lb = stats.linesBest;
    return [
      { label: historyCopy.stripGames, value: s?.games ?? 0 },
      { label: historyCopy.stripScorePb, value: s?.best != null ? s.best : '-', tone: 'good' },
      {
        label: historyCopy.stripLinesPb,
        value: lb ? lb.lines : '-',
        sub: lb ? historyCopy.stripReachedLevel(lb.level) : undefined,
      },
    ];
  }
  const rec = stats.duelRecord;
  const wins = rec?.wins ?? 0;
  const losses = rec?.losses ?? 0;
  const decided = wins + losses;
  const dr = stats.duelRating;
  return [
    { label: historyCopy.stripWins, value: wins, tone: 'good' },
    { label: historyCopy.stripLosses, value: losses, tone: 'bad' },
    {
      label: historyCopy.stripWinRate,
      value: decided > 0 ? `${Math.round((wins / decided) * 100)}%` : '-',
    },
    {
      label: historyCopy.stripRankedRating,
      value: dr ? Math.round(dr.rating) : '-',
      sub: dr ? historyCopy.stripRatedCount(dr.games) : historyCopy.stripUnrated,
    },
  ];
}
