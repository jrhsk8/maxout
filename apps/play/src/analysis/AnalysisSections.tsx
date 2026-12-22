/** The verdict, the top 5 moves and the playback buttons in Analysis. */

import type { RefObject } from 'react';

import { analysisCopy } from '../copy/analysis.js';
import type { FactorBreakdown, MoveRating, RateRefusal, TopMove } from './engine.js';
import type { ExtractedPlacement } from './extract.js';
import type { ReplaySource } from './replay-source.js';
import { severityFor, severityMeterFill } from './severity.js';
import { type PlacementCell, placementCells, placementWhere } from './top-moves.js';
import { lossReasons, REST_FACTOR } from './why.js';

/**
 * Null is the piece at the top. A number is one of the top 5. 'yours' is what you played, and
 * 'replay' is what the capture card saw.
 */
export type BoardSelection = number | 'yours' | 'replay' | null;

export interface VerdictHeadlineSectionProps {
  /** The engine only knows NTSC. */
  palGame: boolean;
  engineError: string | null;
  engineLoaded: boolean;
  verdict: MoveRating | null;
  unrated: RateRefusal | null;
  /** The best move's score parts, which the loss is explained against. */
  bestBreakdown: FactorBreakdown | undefined;
  loss: number | null;
  /** You top out whatever comes next. */
  doomed: boolean;
  /** The engine couldn't rate the move itself, so we compared the boards instead. */
  maneuverValued: boolean;
}

export function VerdictHeadlineSection({
  palGame,
  engineError,
  engineLoaded,
  verdict,
  unrated,
  bestBreakdown,
  loss,
  doomed,
  maneuverValued,
}: VerdictHeadlineSectionProps) {
  if (palGame) return <p className="muted">{analysisCopy.palVerdictNote}</p>;
  if (engineError) {
    return (
      <p role="alert">
        {analysisCopy.engineErrorPrefix}
        {engineError}
      </p>
    );
  }
  if (!engineLoaded) return <p>{analysisCopy.loadingEngineLabel}</p>;
  if (verdict === null) {
    return (
      <p>
        {unrated === 'played-move-unreachable'
          ? analysisCopy.unreachableMoveLabel
          : unrated === 'position-over'
            ? analysisCopy.unratedLabel
            : unrated === 'engine-error'
              ? analysisCopy.rateFailedLabel
              : analysisCopy.ratingLabel}
      </p>
    );
  }
  const sev = severityFor(loss ?? 0);
  const reasons = doomed || maneuverValued ? [] : lossReasons(verdict, bestBreakdown);
  return (
    <>
      <div className="verdict-headline">
        <span
          className="severity-chip"
          data-testid="severity-chip"
          style={{ color: sev.tone, borderColor: sev.tone }}
        >
          {sev.label}
        </span>
        <span className="verdict-loss">
          {doomed
            ? analysisCopy.doomedLabel
            : sev.key === 'clean'
              ? analysisCopy.engineApprovedLabel
              : analysisCopy.lossPts(Math.round(loss ?? 0))}
        </span>
      </div>
      <div className="margin-bar verdict-meter" aria-hidden="true">
        <div
          className="margin-fill"
          style={{
            width: `${severityMeterFill(loss ?? 0) * 100}%`,
            background: sev.tone,
          }}
        />
      </div>
      {doomed ? (
        <p className="muted verdict-raw">{analysisCopy.doomedNote}</p>
      ) : reasons.length > 0 ? (
        <ul className="loss-reasons" aria-label={analysisCopy.lossReasonsAria}>
          {reasons.map(({ factor, pts }) => (
            <li key={factor} data-testid="loss-reason">
              <span>
                {factor === REST_FACTOR
                  ? analysisCopy.lossReasonRest(pts > 0)
                  : (analysisCopy.lossReason[factor] ?? factor)}
              </span>
              <span className="loss-reason-pts">{analysisCopy.signedPts(pts)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted verdict-raw">
          {analysisCopy.yourValuePrefix}
          {verdict.playerValue.toFixed(1)}
          {analysisCopy.bestValueSep}
          {verdict.bestValue.toFixed(1)}
        </p>
      )}
      {maneuverValued && <p className="muted verdict-raw">{analysisCopy.maneuverValuedNote}</p>}
    </>
  );
}

export interface TopMovesListSectionProps {
  placement: ExtractedPlacement;
  /** The engine's ranked placements for the piece, best-first, at most 5. */
  topMoves: TopMove[];
  selection: BoardSelection;
  /** -1 when it isn't in the top 5. */
  matchedIndex: number;
  playedCells: PlacementCell[] | null;
  verdict: MoveRating | null;
  doomed: boolean;
  maneuverValued: boolean;
  loss: number | null;
  onPick: (selection: BoardSelection) => void;
}

/** Always five rows, plus one for your move, so nothing below moves around. */
export function TopMovesListSection({
  placement,
  topMoves,
  selection,
  matchedIndex,
  playedCells,
  verdict,
  doomed,
  maneuverValued,
  loss,
  onPick,
}: TopMovesListSectionProps) {
  const playedWhere = playedCells ? placementWhere(playedCells) : null;
  return (
    <div className="combo-list analysis-moves" data-testid="top-moves-list">
      <p className="combo-list-label">{analysisCopy.topMovesLabel(5)}</p>
      {Array.from({ length: 5 }, (_, i) => {
        const entry = topMoves[i];
        if (!entry) return <div key={i} className="combo-row combo-slot" aria-hidden="true" />;
        const isSelected = selection === i;
        const isPlayer = matchedIndex === i;
        const cells = placementCells(placement.piece, entry.firstPlacement);
        const where = cells ? placementWhere(cells) : null;
        return (
          <button
            key={i}
            type="button"
            data-testid="top-move-row"
            data-rank={i + 1}
            aria-pressed={isSelected}
            className={`combo-row${isSelected ? ' is-selected' : ''}${isPlayer ? ' is-player' : ''}`}
            onClick={() => onPick(i)}
          >
            <span className="combo-rank">{i + 1}</span>
            {where ? (
              <span className="combo-where">
                {analysisCopy.rowWhere(where.upright, where.colStart, where.colEnd)}
              </span>
            ) : null}
            <span className="combo-score">
              {i === 0
                ? analysisCopy.stateBestLabel
                : analysisCopy.rowLossPts(topMoves[0].playoutScore - entry.playoutScore)}
            </span>
            {isPlayer ? <span className="combo-you">{analysisCopy.stateAfterLabel}</span> : null}
          </button>
        );
      })}
      {matchedIndex === -1 && verdict ? (
        <button
          type="button"
          data-testid="top-move-yours"
          aria-pressed={selection === 'yours'}
          className={`combo-row combo-yours${selection === 'yours' ? ' is-selected' : ''}`}
          onClick={() => onPick('yours')}
        >
          <span className="combo-rank">{analysisCopy.stateAfterLabel}</span>
          {playedWhere ? (
            <span className="combo-where">
              {analysisCopy.rowWhere(playedWhere.upright, playedWhere.colStart, playedWhere.colEnd)}
            </span>
          ) : null}
          {/* Its number isn't on the same scale as the others, so don't show a gap. */}
          <span className="combo-score">
            {maneuverValued
              ? analysisCopy.rowUnrankedPts
              : doomed
                ? analysisCopy.rowDoomedPts
                : analysisCopy.rowLossPts(loss ?? 0)}
          </span>
        </button>
      ) : (
        <div className="combo-row combo-yours combo-slot" aria-hidden="true" />
      )}
    </div>
  );
}

export interface PlaybackTransportSectionProps {
  index: number;
  totalPieces: number;
  placement: ExtractedPlacement;
  /** The frame source backing real-time Play/scrub; null for a placements-only recording. */
  source: ReplaySource | null;
  playing: boolean;
  playFrame: number;
  onGoToPiece: (index: number) => void;
  onScrubToFrame: (frame: number) => void;
  onTogglePlay: () => void;
  /**
   * The frame number is written straight to the page, because React is too slow for 60 times a
   * second.
   */
  frameReadoutRef: RefObject<HTMLSpanElement | null>;
}

export function PlaybackTransportSection({
  index,
  totalPieces,
  placement,
  source,
  playing,
  playFrame,
  onGoToPiece,
  onScrubToFrame,
  onTogglePlay,
  frameReadoutRef,
}: PlaybackTransportSectionProps) {
  return (
    <div className="analysis-transport analysis-transport-under">
      <button
        type="button"
        aria-label={analysisCopy.firstPieceAria}
        onClick={() => onGoToPiece(0)}
        disabled={index === 0}
      >
        «
      </button>
      <button
        type="button"
        aria-label={analysisCopy.previousPieceAria}
        onClick={() => onGoToPiece(index - 1)}
        disabled={index === 0}
      >
        ‹
      </button>
      {source ? (
        <button
          type="button"
          aria-label={playing ? analysisCopy.pauseAria : analysisCopy.playAria}
          onClick={onTogglePlay}
        >
          {playing ? '⏸' : '▶'}
        </button>
      ) : null}
      <button
        type="button"
        aria-label={analysisCopy.nextPieceAria}
        onClick={() => onGoToPiece(index + 1)}
        disabled={index >= totalPieces - 1}
      >
        ›
      </button>
      <button
        type="button"
        aria-label={analysisCopy.lastPieceAria}
        onClick={() => onGoToPiece(totalPieces - 1)}
        disabled={index >= totalPieces - 1}
      >
        »
      </button>
      <input
        className="analysis-range"
        type="range"
        min={0}
        max={source ? source.totalFrames : totalPieces - 1}
        value={source ? playFrame : index}
        onChange={(e) =>
          source ? onScrubToFrame(Number(e.target.value)) : onGoToPiece(Number(e.target.value))
        }
      />
      <span className="analysis-position">
        {analysisCopy.pieceLabel}
        <b>{index + 1}</b>
        {analysisCopy.slashSep}
        {totalPieces}
        {analysisCopy.dotSep}
        {placement.piece}
        {analysisCopy.nextLabel} {placement.nextPiece ?? '?'}
        {analysisCopy.levelSep}
        {placement.level}
        {analysisCopy.dotSepNoTrail} {placement.score.toLocaleString()}
      </span>
      {/* Its own fixed box, or the whole row shakes as the digits change width. */}
      {source ? (
        <span className="analysis-frame muted">
          {analysisCopy.frameLabel}
          <span className="analysis-frame-num" data-testid="frame-value" ref={frameReadoutRef} />
          {analysisCopy.frameTotal(source.totalFrames)}
        </span>
      ) : null}
    </div>
  );
}
