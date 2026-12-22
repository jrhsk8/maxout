/** Dev page for playing the game by itself. */

import { useEffect, useRef, useState } from 'react';

import { createNesGame, type NesGameSnapshot, randomV4SafeSeed } from '@trainer/game';

import { BroadcastGameScreen } from './BroadcastGameScreen.js';
import { drawGame } from './draw.js';
import { startFrameDriver } from './frame-driver.js';
import { DEFAULT_GAME_BINDINGS } from './game-bindings.js';
import { useGameInput } from './useGameInput.js';

const randomSeed = randomV4SafeSeed;

export function GamePlayground() {
  const [seed, setSeed] = useState<string>('CAFE01');
  const [runId, setRunId] = useState(0);
  const [snapshot, setSnapshot] = useState<NesGameSnapshot | null>(null);
  const input = useGameInput(DEFAULT_GAME_BINDINGS);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    // `?game&level=N` picks the start level.
    const levelParam = Number(new URLSearchParams(window.location.search).get('level'));
    const startLevel = Number.isFinite(levelParam) && levelParam > 0 ? levelParam : 18;
    const game = createNesGame({ seed, startLevel });
    setSnapshot(game.state());
    const driver = startFrameDriver({
      background: 'pause',
      step: () => game.advanceFrame(input.read()),
      present: () => {
        const s = game.state();
        drawGame(canvasRef.current, s);
        setSnapshot(s);
      },
    });
    return () => driver.stop();
  }, [seed, runId, input]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Enter') {
        setRunId((n) => n + 1);
      } else if (e.code === 'KeyN') {
        setSeed(randomSeed());
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  if (!snapshot) return null;

  return (
    <div style={{ padding: 24, fontFamily: 'monospace', color: '#ddd' }}>
      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        <BroadcastGameScreen
          snapshot={snapshot}
          canvasRef={canvasRef}
          railTop={
            <div className="bcast-stat">
              <div className="bcast-label">Seed</div>
              <span className="bcast-value">{`${seed}${snapshot.gameOver ? ' · GAME OVER' : ''}`}</span>
            </div>
          }
        />
      </div>
      <div style={{ marginTop: 10, color: '#888' }}>
        ← → move · ↓ soft drop · X rotate cw · Z ccw · Enter restart · N new seed
      </div>
    </div>
  );
}
