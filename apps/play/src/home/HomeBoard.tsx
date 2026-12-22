/** The live board on Home. It replays a real bot game. */

import { useEffect, useRef, useState } from 'react';

import { createNesGame, FRAME_MS, gunzipInputs, type NesGameSnapshot } from '@trainer/game';

import { BroadcastGameScreen } from '../game/BroadcastGameScreen.js';
import { drawGame } from '../game/draw.js';
import { useReducedMotion } from '../motion/motion.js';
import { BotTag } from '../tags/BotTag.js';
import { HOME_GAME_BOT, HOME_GAME_INPUTS_GZ, HOME_GAME_OPTIONS } from './home-game.js';

/** Start here, so there's already a stack and some tetrises. */
const JOIN_PIECE = 42;
/** If the page freezes for longer than this, skip ahead. */
const MAX_STEP_MS = 100;
/** How long the finished board holds before the game starts over. */
const REST_MS = 2500;

function joinGame(inputs: Uint8Array) {
  const game = createNesGame(HOME_GAME_OPTIONS);
  let frame = 0;
  while (game.state().spawnCount < JOIN_PIECE && !game.state().gameOver) {
    game.advanceFrame(inputs[frame++] ?? 0);
  }
  return { game, frame };
}

export function HomeBoard() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [shown, setShown] = useState<NesGameSnapshot | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    void gunzipInputs(HOME_GAME_INPUTS_GZ)
      .then((inputs) => {
        if (cancelled) return;
        let run = joinGame(inputs);
        let header = '';
        const show = () => {
          const s = run.game.state();
          drawGame(canvas.current, s, false);
          const next = `${s.score}|${s.lines}|${s.level}|${s.nextPiece}`;
          if (next !== header) {
            header = next;
            setShown(s);
          }
        };
        show();
        if (reduceMotion) return;
        let last = performance.now();
        let owed = 0;
        let restUntil = 0;
        const tick = (now: number) => {
          raf = requestAnimationFrame(tick);
          owed += Math.min(now - last, MAX_STEP_MS);
          last = now;
          if (run.game.state().gameOver) {
            owed = 0;
            restUntil ||= now + REST_MS;
            if (now < restUntil) return;
            restUntil = 0;
            run = joinGame(inputs);
          }
          while (owed >= FRAME_MS && !run.game.state().gameOver) {
            run.game.advanceFrame(inputs[run.frame++] ?? 0);
            owed -= FRAME_MS;
          }
          show();
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        // If the browser can't open it, the board stays empty.
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [reduceMotion]);

  return (
    <div data-testid="home-board">
      <BroadcastGameScreen
        className="home-board"
        snapshot={shown}
        canvasRef={canvas}
        username={HOME_GAME_BOT}
        badge={<BotTag />}
      />
    </div>
  );
}
