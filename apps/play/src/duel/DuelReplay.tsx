/** Plays back both sides of a finished match. */

import { useEffect, useRef, useState } from 'react';

import type { DuelMatch, DuelMatchRecord, DuelResult } from '@trainer/data';
import {
  createNesGame,
  encodeInputs,
  frameMsForRegion,
  gunzipInputs,
  type NesGameSnapshot,
  regionOption,
} from '@trainer/game';

import { duelCopy } from '../copy/duel.js';
import { createBroadcastStats } from '../game/broadcast-stats.js';
import { drawGame, FRAME_MS } from '../game/draw.js';
import { startFrameDriver } from '../game/frame-driver.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { usePrefs } from '../prefs/PrefsContext.js';
import { captureSnapshot, decodeCaptureEvents } from './capture-duel.js';
import { bankedEndReason } from './duel-session.js';
import type { DuelViewDb } from './DuelView.js';
import { GamePanel } from './GamePanel.js';
import { createInputPlayback, SPECTATE_POLICY } from './playback.js';
import { decodeInputs } from './verify.js';

interface SidePlayback {
  advanceTo(frame: number): NesGameSnapshot | null;
  frames: number;
}

function clonePlayback(match: DuelMatch, result: DuelResult): SidePlayback {
  const game = createNesGame({
    seed: match.seed,
    startLevel: match.startLevel,
    capLevel: match.capLevel,
    ...regionOption(match.region === 'pal'),
  });
  const playback = createInputPlayback(SPECTATE_POLICY);
  playback.adopt(decodeInputs(result.inputs));
  return {
    advanceTo(frame) {
      playback.advanceTo(game, frame);
      return game.state();
    },
    frames: playback.length,
  };
}

function capturePlayback(match: DuelMatch, result: DuelResult): SidePlayback {
  const events = decodeCaptureEvents(result.inputs) ?? [];
  const lastT = events[events.length - 1]?.t ?? 0;
  const frames = Math.ceil(lastT / FRAME_MS);
  let index = -1;
  return {
    advanceTo(frame) {
      const t = frame * FRAME_MS;
      while (index + 1 < events.length && events[index + 1].t <= t) index++;
      return captureSnapshot(index >= 0 ? events[index] : null, {
        startLevel: match.startLevel,
        capLevel: match.capLevel,
        gameOver: frame >= frames,
        // They left, so there was no real ending.
        endReason: frame >= frames && result.endReason !== 'abandoned' ? result.endReason : null,
      });
    },
    frames,
  };
}

function sidePlayback(match: DuelMatch, result: DuelResult): SidePlayback {
  return result.source === 'capture'
    ? capturePlayback(match, result)
    : clonePlayback(match, result);
}

export interface DuelReplayProps {
  record: DuelMatchRecord;
  meId: string;
  db: Pick<DuelViewDb, 'getUsernames' | 'getBotGame' | 'listBotPersonas'>;
  onClose: () => void;
  onGameEnd?: () => void;
}

interface Hud {
  a: NesGameSnapshot;
  b: NesGameSnapshot;
  done: boolean;
}

export function DuelReplay({ record, meId, db, onClose, onGameEnd }: DuelReplayProps) {
  const { match, results } = record;
  const [runId, setRunId] = useState(0);
  const [hud, setHud] = useState<Hud | null>(null);
  const [usernames, setUsernames] = useState<Map<string, string>>(new Map());
  const aCanvas = useRef<HTMLCanvasElement | null>(null);
  const bCanvas = useRef<HTMLCanvasElement | null>(null);
  // Per-board broadcast stats, reset with the playback (and Restart).
  const aStatsRef = useRef(createBroadcastStats());
  const bStatsRef = useRef(createBroadcastStats());
  // In a ref, so changing it doesn't restart the replay.
  const { tetrisFlash } = usePrefs();
  const flashRef = useLatestRef(tetrisFlash);
  // In a ref, so a new function each render doesn't rewind the replay.
  const onGameEndRef = useLatestRef(onGameEnd);

  // Bots don't have a result saved, so get their game from the bot games.
  const [botSide, setBotSide] = useState<{ result: DuelResult; name: string } | null>(null);

  const resultA = results.find((r) => r.userId === match.playerA);
  const resultB =
    results.find((r) => r.userId === match.playerB) ??
    (match.botKey !== null ? botSide?.result : undefined);

  useEffect(() => {
    void db.getUsernames([match.playerA, match.playerB]).then(setUsernames, () => {});
  }, [db, match.playerA, match.playerB]);

  useEffect(() => {
    if (match.botKey === null || match.botGameId === null) return;
    let cancelled = false;
    void (async () => {
      const [banked, personas] = await Promise.all([
        db.getBotGame(match.botGameId!),
        db.listBotPersonas(),
      ]);
      if (cancelled || !banked) return;
      const inputs = encodeInputs(await gunzipInputs(banked.inputsGz));
      if (cancelled) return;
      setBotSide({
        name: personas.find((p) => p.key === match.botKey)?.name ?? match.botKey!,
        result: {
          matchId: match.id,
          userId: match.playerB,
          inputs,
          score: banked.score,
          lines: banked.lines,
          level: banked.level,
          endReason: bankedEndReason(banked.endReason),
          source: 'clone',
          verifiedOpponent: true,
          ratingAfter: null,
          createdAt: match.createdAt,
        },
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [db, match]);

  useEffect(() => {
    if (!resultA || !resultB) return;
    const sideA = sidePlayback(match, resultA);
    const sideB = sidePlayback(match, resultB);
    aStatsRef.current = createBroadcastStats();
    bStatsRef.current = createBroadcastStats();
    let frame = 0;
    let ended = false;
    const driver = startFrameDriver({
      background: 'pause',
      // A PAL challenge replays at the PAL console's 50 frames a second.
      frameMs: frameMsForRegion(match.region),
      step: () => frame++,
      present: () => {
        const a = sideA.advanceTo(frame);
        const b = sideB.advanceTo(frame);
        aStatsRef.current.observe(a);
        bStatsRef.current.observe(b);
        if (a) drawGame(aCanvas.current, a, flashRef.current);
        if (b) drawGame(bCanvas.current, b, flashRef.current);
        if (a && b) {
          const done = frame >= sideA.frames && frame >= sideB.frames;
          setHud({ a, b, done });
          if (done && !ended) {
            ended = true;
            onGameEndRef.current?.();
          }
        }
      },
    });
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flashRef and onGameEndRef are stable refs; the replay effect deliberately keys on the listed inputs only.
  }, [match, resultA, resultB, runId]);

  if (!resultA || !resultB) {
    // A bot side loads its banked recording asynchronously before playback.
    if (match.botKey !== null && resultA && !botSide) return <p>{duelCopy.loading}</p>;
    return (
      <div>
        <p>{duelCopy.missingLog}</p>
        <button type="button" onClick={onClose}>
          {duelCopy.back}
        </button>
      </div>
    );
  }

  const name = (userId: string) => {
    if (match.botKey !== null && userId === match.playerB) {
      return duelCopy.nameWithBot(botSide?.name ?? match.botKey);
    }
    return (
      (usernames.get(userId) ?? duelCopy.unknownUsername) +
      (userId === meId ? duelCopy.youSuffix : '')
    );
  };

  const aDiff = hud ? hud.a.score - hud.b.score : null;

  return (
    <div data-testid="duel-replay" className="duel-page">
      <div className="duel-statusline">
        <span>
          {duelCopy.replayPrefix}
          <b>{match.seed}</b>
          {duelCopy.levelLabel}
          <b>{match.startLevel}</b> · {new Date(match.createdAt).toLocaleString()}{' '}
          {match.region === 'pal' ? (
            <span className="category-chip chip-pal" data-testid="duel-pal-tag">
              {duelCopy.palGameTitle}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          onClick={() => setRunId((n) => n + 1)}
        >
          {duelCopy.restartButton}
        </button>
        <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
          {duelCopy.backToHistoryButton}
        </button>
      </div>
      <div className="duel-boards">
        <GamePanel
          label={name(match.playerA)}
          snapshot={hud?.a ?? null}
          canvasRef={aCanvas}
          broadcast={{ rating: Math.round(match.ratings.a.rating) }}
          scoreDiff={aDiff}
          stats={aStatsRef.current.read()}
          hearts={{ won: hud?.done && aDiff != null && aDiff > 0 ? 1 : 0, of: 1 }}
        />
        <GamePanel
          label={name(match.playerB)}
          snapshot={hud?.b ?? null}
          canvasRef={bCanvas}
          broadcast={{ rating: Math.round(match.ratings.b.rating) }}
          scoreDiff={aDiff != null ? -aDiff : null}
          stats={bStatsRef.current.read()}
          hearts={{ won: hud?.done && aDiff != null && aDiff < 0 ? 1 : 0, of: 1 }}
        />
      </div>
    </div>
  );
}
