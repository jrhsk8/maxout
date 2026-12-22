/**
 * NES Tetris, frame for frame, ported from the TetrisGYM disassembly. PAL uses the same code with
 * different gravity, DAS and start delay.
 *
 * Bot recordings and saved matches replay through this. Any change to what a frame does breaks them.
 *
 * It differs from the console in two ways nobody can see while playing. Cells above the board read
 * as empty, where the console reads unrelated memory. The frame counter starts at 0, where on a
 * console it depends on how long you sat in the menu, which can shift a line clear by 3 frames.
 */

import { COLS, type Piece, PIECE_GROUP, ROWS } from '@trainer/core';

import {
  bcdToDecimal,
  creditClearedLine,
  decimalToBcd,
  linesFromCounters,
} from './bcd-counters.js';
import type { GymGameType } from './gym-game-type.js';
import { createModeRng, type ModeRng } from './gym-mode-rng.js';
import { createPracticeMode } from './gym-practice-modes.js';
import { createGymPieceRng, type GymPieceRng, type GymSeedBytes, parseGymSeed } from './gym-rng.js';
import {
  BUTTON,
  framesPerDrop,
  HIDDEN_ORIENTATION,
  type NesRegion,
  ORIENTATION_CELLS,
  ORIENTATION_PIECE,
  POINTS_TABLE,
  REGION_TIMING,
  ROTATION_TABLE,
  SPAWN_ORIENTATION,
} from './nes-tables.js';
import type { NesEndReason, RomState } from './rom-state.js';

export interface NesGameOptions {
  /** Gym seed driving the piece sequence (6 hex digits or 3 bytes). */
  seed: string | GymSeedBytes;
  /** NES start level; duels default to 18 (the trainer's standard context). */
  startLevel?: number;
  /** 200 cells, row by row from the top. 0 is empty and 1 to 3 are colors. */
  board?: ArrayLike<number>;
  lines?: number;
  /** Absolute level cap: reaching it ends the game as 'capped'. */
  capLevel?: number;
  /** A Gym mode. Never set in ranked. */
  gameType?: GymGameType;
  /** PAL is only for solo and friendlies. */
  region?: NesRegion;
}

/** A piece's current position and shape on the board. */
export interface ActivePiece {
  piece: Piece;
  orientationId: number;
  x: number;
  y: number;
  /** Rows below 0 are above the board. */
  cells: ReadonlyArray<readonly [number, number]>;
}

export interface NesGameSnapshot {
  /** 200 cells, row by row from the top. 0 is empty and 1 to 3 are colors. */
  board: Uint8Array;
  /** What's on screen. The game draws four rows a frame, so this runs a little behind `board`. */
  displayBoard: Uint8Array;
  /** True on frames where the NES flashes the background white (tetris only). */
  tetrisFlash: boolean;
  /** The piloted piece, or null during lock/clear/spawn lag. */
  piece: ActivePiece | null;
  sprite: ActivePiece | null;
  nextPiece: Piece | null;
  score: number;
  lines: number;
  level: number;
  frame: number;
  /** Pieces spawned so far (the first current piece counts as 1). */
  spawnCount: number;
  gameOver: boolean;
  /** 'won' is B-Type's 25 lines. 'lowstack' is going over the line in Low Stack. */
  endReason: NesEndReason | null;
  /** Which rows are clearing, and how far along they are (0 to 5). */
  clearing: { rows: number[]; step: number } | null;
  /** The next well to plan for in Tap Quantity. */
  tapQtyNextWell: number | null;
  /** 0 to 16 on NTSC. 16 is fully charged. */
  dasCounter: number;
  /**
   * The game's own number. 1 while you control a piece, and 2 to 8 for locking, clearing and
   * waiting.
   */
  playState: number;
}

export interface NesGame {
  /** Advance exactly one NTSC frame with the given controller byte (see BUTTON). */
  advanceFrame(buttons: number): void;
  state(): NesGameSnapshot;
}

// The dissolve's center-out column pairs (leftColumns/rightColumns).
const DISSOLVE_LEFT = [4, 3, 2, 1, 0];
const DISSOLVE_RIGHT = [5, 6, 7, 8, 9];

// Higher than any row, so it means nothing is left to draw.
const VRAM_CAUGHT_UP = 0x20;

export function createNesGame(options: NesGameOptions): NesGame {
  const rng: GymPieceRng = createGymPieceRng(options.seed);
  const seedBytes: GymSeedBytes =
    typeof options.seed === 'string' ? parseGymSeed(options.seed) : options.seed;
  const modeRng: ModeRng = createModeRng(seedBytes);
  const startLevel = options.startLevel ?? 18;
  const region: NesRegion = options.region ?? 'ntsc';
  const timing = REGION_TIMING[region];

  const playfield = new Uint8Array(ROWS * COLS);
  if (options.board) {
    if (options.board.length !== ROWS * COLS) {
      throw new Error(`board must have ${ROWS * COLS} cells`);
    }
    for (let i = 0; i < playfield.length; i++) playfield[i] = options.board[i];
  }

  // --- ROM state, named as in the disassembly, one shared struct ---
  const rom: RomState = {
    playfield,
    vram: playfield, // reassigned to its own copy after the mode seeds the board
    currentPiece: HIDDEN_ORIENTATION,
    nextPiece: 'T',
    tetriminoX: 5,
    tetriminoY: 0,
    playState: 1,
    fallTimer: 0,
    autorepeatX: 0,
    autorepeatY: timing.startGrace, // INITIAL_AUTOREPEAT_Y: $A0 = -96 NTSC, $B4 = -76 PAL
    holdDownPoints: 0,
    vramRow: 0,
    lineIndex: 0,
    completedRow: [0, 0, 0, 0],
    completedLines: 0,
    rowY: 0,
    spawnDelay: 0,
    frameCounter: 0,
    levelNumber: startLevel,
    linesLow: 0,
    linesHigh: 0,
    binScore: 0,
    spawnCount: 1,
    gameOver: false,
    endReason: null,
    heldButtons: 0,
    newlyPressed: 0,
    frame: 0,
    tetrisFlash: false,
  };

  const mode = createPracticeMode(options.gameType, {
    rom,
    rng,
    modeRng,
    startLevel,
    linesSupplied: options.lines !== undefined,
  });

  rom.currentPiece = SPAWN_ORIENTATION[mode.drawPiece()];
  rom.nextPiece = mode.drawPiece();

  if (options.lines !== undefined) {
    rom.linesHigh = Math.floor(options.lines / 100);
    rom.linesLow = decimalToBcd(options.lines % 100);
  }

  // The board has to be ready before the screen copies it, or the first frame is empty.
  mode.initBoard?.();
  rom.vram = playfield.slice();
  mode.initDisplay?.();

  const currentLines = (): number => linesFromCounters(rom.linesLow, rom.linesHigh);

  function isPositionValid(orientation: number, x: number, y: number): boolean {
    for (const [dy, dx] of ORIENTATION_CELLS[orientation]) {
      const row = y + dy;
      const col = x + dx;
      if (row >= ROWS) return false;
      if (col < 0 || col >= COLS) return false;
      if (row >= 0 && rom.playfield[row * COLS + col] !== 0) return false;
    }
    return true;
  }

  function currentPositionValid(): boolean {
    return isPositionValid(rom.currentPiece, rom.tetriminoX, rom.tetriminoY);
  }

  function updatePlayfield(): void {
    const row = Math.max(0, rom.tetriminoY - 2);
    if (row < rom.vramRow) rom.vramRow = row;
  }

  // --- playState 1: shift, rotate, drop (active.asm) ---

  function shiftTetrimino(): void {
    if (rom.heldButtons & BUTTON.DOWN) return;
    if (rom.newlyPressed & (BUTTON.LEFT | BUTTON.RIGHT)) {
      rom.autorepeatX = 0;
    } else if (rom.heldButtons & (BUTTON.LEFT | BUTTON.RIGHT)) {
      rom.autorepeatX++;
      if (rom.autorepeatX < timing.dasCharge) return; // DAS_RESET: 16 NTSC, 12 PAL
      rom.autorepeatX = timing.dasResetValue; // DAS_DELAY: next repeat after 6 (NTSC) or 4 (PAL) frames
    } else {
      return;
    }
    if (rom.heldButtons & BUTTON.RIGHT) {
      rom.tetriminoX++;
      if (!currentPositionValid()) {
        rom.tetriminoX--;
        rom.autorepeatX = timing.dasCharge;
      }
    } else if (rom.heldButtons & BUTTON.LEFT) {
      rom.tetriminoX--;
      if (!currentPositionValid()) {
        rom.tetriminoX++;
        rom.autorepeatX = timing.dasCharge;
      }
    }
  }

  function rotateTetrimino(): void {
    const successors = ROTATION_TABLE[rom.currentPiece];
    let target = -1;
    if (rom.newlyPressed & BUTTON.A) target = successors[1];
    else if (rom.newlyPressed & BUTTON.B) target = successors[0];
    if (target < 0) return;
    const original = rom.currentPiece;
    rom.currentPiece = target;
    if (!currentPositionValid()) rom.currentPiece = original;
  }

  function dropOneRow(): void {
    rom.fallTimer = 0;
    rom.tetriminoY++;
    if (!currentPositionValid()) {
      rom.tetriminoY--;
      rom.playState = 2;
      updatePlayfield();
    }
  }

  function gravity(): void {
    const dropSpeed = framesPerDrop(rom.levelNumber, region);
    if (rom.fallTimer >= dropSpeed) dropOneRow();
  }

  function dropTetrimino(): void {
    if (rom.autorepeatY < 0) {
      if (rom.newlyPressed & BUTTON.DOWN) {
        rom.autorepeatY = 0;
      } else {
        rom.autorepeatY++;
        return;
      }
    } else if (rom.autorepeatY > 0) {
      if ((rom.heldButtons & 0x0f) === BUTTON.DOWN) {
        rom.autorepeatY++;
        if (rom.autorepeatY >= 3) {
          rom.autorepeatY = 1;
          rom.holdDownPoints++;
          dropOneRow();
          return;
        }
      } else {
        rom.autorepeatY = 0;
        rom.holdDownPoints = 0;
      }
      gravity();
      return;
    }
    if ((rom.heldButtons & 0x03) === 0 && (rom.newlyPressed & 0x0f) === BUTTON.DOWN) {
      rom.autorepeatY = 1;
    }
    gravity();
  }

  // --- playState 2: lock (lock.asm) ---

  function lockTetrimino(): void {
    if (!currentPositionValid()) {
      rom.playState = 10;
      rom.gameOver = true;
      rom.endReason = 'topout';
      return;
    }
    if (rom.vramRow < VRAM_CAUGHT_UP) return;
    const group = PIECE_GROUP[ORIENTATION_PIECE[rom.currentPiece]];
    for (const [dy, dx] of ORIENTATION_CELLS[rom.currentPiece]) {
      const row = rom.tetriminoY + dy;
      if (row < 0) continue; // above the field: the ROM corrupts RAM here; the port drops it
      rom.playfield[row * COLS + rom.tetriminoX + dx] = group;
    }
    // Low Stack ends the game before it looks for lines, like util.asm does.
    mode.afterLock?.();
    if (rom.gameOver) return;
    rom.lineIndex = 0;
    updatePlayfield();
    rom.playState = 3;
  }

  // --- playState 3: row detection + collapse, one row per frame ---

  function checkForCompletedRows(): void {
    if (rom.vramRow < VRAM_CAUGHT_UP) return;
    const checkRow = Math.max(0, rom.tetriminoY - 2) + rom.lineIndex;
    let complete = checkRow < ROWS && (mode.allowRowClear?.(checkRow) ?? true);
    for (let col = 0; complete && col < COLS; col++) {
      if (rom.playfield[checkRow * COLS + col] === 0) complete = false;
    }
    if (complete && mode.onRowCleared) complete = mode.onRowCleared();
    if (complete) {
      rom.completedLines++;
      rom.completedRow[rom.lineIndex] = checkRow;
      // Collapse immediately in RAM (the dissolve is render-only).
      rom.playfield.copyWithin(COLS, 0, checkRow * COLS);
      rom.playfield.fill(0, 0, COLS);
      rom.currentPiece = HIDDEN_ORIENTATION;
    } else {
      rom.completedRow[rom.lineIndex] = 0;
    }
    // A clear blanks the top row, so Crunch has to put its walls back (completedrows.asm).
    mode.afterRowCheck?.();
    rom.lineIndex++;
    if (rom.lineIndex === 4) {
      mode.rowScanDone?.();
      rom.vramRow = 0;
      rom.rowY = 0;
      rom.playState = rom.completedLines === 0 ? 5 : 4;
    }
  }

  // --- playState 5: lines, level, score (updatestats.asm) ---

  function scoreBcdBytes(): number[] {
    const capped = rom.binScore >>> 0;
    return [0, 1, 2, 3].map((i) => decimalToBcd(Math.floor(capped / 10 ** (i * 2)) % 100));
  }

  // Points for soft dropping. The real game adds them in a strange way, so this copies it step by
  // step.
  function addPushDownPoints(): void {
    const score0 = scoreBcdBytes()[0];
    const ones = score0 & 0x0f;
    const hundredths = bcdToDecimal(score0); // score % 100
    let hdp = (rom.holdDownPoints + ones - 1) & 0xff;
    if ((hdp & 0x0f) >= 0x0a) hdp = (hdp + 6) & 0xff; // 5 plus the leftover carry.
    const low = hdp & 0x0f;
    const high = (hdp >> 4) * 10;
    const withoutLow = (hundredths - ones + high) & 0xff;
    let final = withoutLow;
    const candidate = (withoutLow + low) & 0xff;
    if (candidate < 101) final = candidate;
    rom.binScore = rom.binScore - hundredths + final;
    if (rom.binScore < 0) rom.binScore = 0;
  }

  function addPoints(): void {
    rom.playState = 6;
    if (rom.holdDownPoints >= 2) addPushDownPoints();
    rom.holdDownPoints = 0;
    if (rom.completedLines > 0) {
      rom.binScore += (rom.levelNumber + 1) * POINTS_TABLE[rom.completedLines];
    }
    rom.completedLines = 0;
  }

  function updateLinesAndStatistics(): void {
    if (rom.completedLines > 0 && !mode.creditLines?.(rom.completedLines)) {
      for (let i = 0; i < rom.completedLines; i++) {
        ({
          linesLow: rom.linesLow,
          linesHigh: rom.linesHigh,
          level: rom.levelNumber,
        } = creditClearedLine({
          linesLow: rom.linesLow,
          linesHigh: rom.linesHigh,
          level: rom.levelNumber,
        }));
      }
    }
    addPoints();
    // Absolute level cap (matches only; solo passes no capLevel).
    if (options.capLevel !== undefined && rom.levelNumber >= options.capLevel && !rom.gameOver) {
      rom.gameOver = true;
      rom.endReason = 'capped';
      rom.playState = 10;
    }
  }

  // --- playState 8: spawn (spawnnext.asm) ---

  function spawnNextTetrimino(): void {
    if (rom.vramRow < VRAM_CAUGHT_UP) return;
    if (rom.spawnDelay > 0) {
      rom.spawnDelay--; // the t-spin trainer's extra reset window after a success
      return;
    }
    rom.playState = 1;
    rom.fallTimer = 0;
    rom.tetriminoY = 0;
    rom.tetriminoX = 5;
    rom.currentPiece = SPAWN_ORIENTATION[rom.nextPiece];
    rom.nextPiece = mode.drawPiece();
    rom.spawnCount++;
    rom.autorepeatY = 0;
  }

  // --- render step: vramRow catch-up + line-clear dissolve ---

  function renderStep(): void {
    // The screen goes white every fourth frame during a tetris.
    rom.tetrisFlash = rom.completedLines === 4 && (rom.frameCounter & 0x03) === 0;
    if (rom.playState === 4) {
      // Erase two more columns every fourth frame, starting from the middle.
      if ((rom.frameCounter & 0x03) === 0) {
        for (const row of rom.completedRow) {
          if (row === 0) continue;
          rom.vram[row * COLS + DISSOLVE_LEFT[rom.rowY]] = 0;
          rom.vram[row * COLS + DISSOLVE_RIGHT[rom.rowY]] = 0;
        }
        rom.rowY++;
        if (rom.rowY >= 5) rom.playState = 5;
      }
      rom.vramRow = 0;
    } else {
      for (let i = 0; i < 4; i++) {
        if (rom.vramRow >= ROWS) break;
        rom.vram.set(
          rom.playfield.subarray(rom.vramRow * COLS, (rom.vramRow + 1) * COLS),
          rom.vramRow * COLS,
        );
        rom.vramRow++;
        if (rom.vramRow >= ROWS) rom.vramRow = VRAM_CAUGHT_UP;
      }
    }
    rom.frameCounter = (rom.frameCounter + 1) & 0xff;
  }

  function advanceFrame(buttons: number): void {
    if (rom.gameOver) {
      rom.frame++;
      return;
    }
    mode.frameStart?.();
    rom.newlyPressed = buttons & ~rom.heldButtons;
    rom.heldButtons = buttons;
    rom.fallTimer = (rom.fallTimer + 1) & 0xff;

    switch (rom.playState) {
      case 1:
        shiftTetrimino();
        rotateTetrimino();
        // The Level 39 Super Killscreen. Gym drops the piece twice in a frame.
        if (region === 'ntsc' && rom.levelNumber >= 39) {
          const dropSpeed = framesPerDrop(rom.levelNumber, region);
          rom.fallTimer = dropSpeed;
          dropTetrimino();
          rom.fallTimer = dropSpeed;
          dropTetrimino();
        }
        dropTetrimino();
        break;
      case 2:
        lockTetrimino();
        break;
      case 3:
        checkForCompletedRows();
        break;
      case 4:
        break;
      case 5:
        updateLinesAndStatistics();
        break;
      case 6:
        // B-Type can end the game here, the same way a topout does.
        mode.prepareNext?.();
        if (rom.gameOver) break;
        rom.playState = 7;
        break;
      case 7:
        mode.receiveGarbage?.(); // receiveGarbage: garbage mode's delivery
        rom.playState = 8;
        break;
      case 8:
        spawnNextTetrimino();
        break;
      default:
        break;
    }

    renderStep();
    rom.frame++;
  }

  function state(): NesGameSnapshot {
    const sprite =
      rom.currentPiece !== HIDDEN_ORIENTATION
        ? {
            piece: ORIENTATION_PIECE[rom.currentPiece],
            orientationId: rom.currentPiece,
            x: rom.tetriminoX,
            y: rom.tetriminoY,
            cells: ORIENTATION_CELLS[rom.currentPiece].map(
              ([dy, dx]) => [rom.tetriminoY + dy, rom.tetriminoX + dx] as const,
            ),
          }
        : null;
    return {
      board: rom.playfield.slice(),
      displayBoard: rom.vram.slice(),
      tetrisFlash: rom.tetrisFlash,
      piece: rom.playState === 1 ? sprite : null,
      sprite,
      nextPiece: rom.nextPiece,
      score: rom.binScore,
      lines: currentLines(),
      level: rom.levelNumber,
      frame: rom.frame,
      spawnCount: rom.spawnCount,
      gameOver: rom.gameOver,
      endReason: rom.endReason,
      clearing:
        rom.playState === 4
          ? { rows: rom.completedRow.filter((r) => r !== 0), step: rom.rowY }
          : null,
      tapQtyNextWell: mode.tapQtyNextWell?.() ?? null,
      dasCounter: rom.autorepeatX,
      playState: rom.playState,
    };
  }

  return { advanceFrame, state };
}

export function replayNesGame(options: NesGameOptions, inputs: ArrayLike<number>): NesGameSnapshot {
  const game = createNesGame(options);
  for (let i = 0; i < inputs.length; i++) game.advanceFrame(inputs[i]);
  return game.state();
}
