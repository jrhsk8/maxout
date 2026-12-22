/** Gym's practice modes, ported from its source. */

import { COLS, type Piece, ROWS } from '@trainer/core';

import {
  bcdIncrementLines,
  decimalToBcd,
  linesFromCounters,
  transitionStartLines,
} from './bcd-counters.js';
import type { GymGameType } from './gym-game-type.js';
import type { ModeRng } from './gym-mode-rng.js';
import type { GymPieceRng } from './gym-rng.js';
import { HIDDEN_ORIENTATION, POINTS_TABLE, SPAWN_ORIENTATION } from './nes-tables.js';
import type { RomState } from './rom-state.js';

// Most modes draw their blocks in this color (floor.asm, garbage.asm, tspins.asm, crunch.asm).
const PRACTICE_FILL_GROUP = 3;

// The normal game stops at height 5. Gym adds 6 to 8.
const TYPEB_GARBAGE_ROWS = [0, 3, 5, 8, 10, 12, 14, 16, 18];

// Four of the eight are empty, so about half of a row is filled (rngTable in initstate.asm).
const TYPEB_FILL_TILE = [0, 1, 0, 2, 3, 3, 0, 0];

// 25 lines. The game stores it as decimal digits, so it looks like 0x25.
const BTYPE_START_LINES_BCD = 0x25;

// Copied from presets.asm.
const PRESET_CELLS: ReadonlyArray<ReadonlyArray<number>> = [
  [157, 166, 171, 172, 177, 180, 186, 191, 197],
  [170, 171, 172, 180, 181, 187, 190, 196],
  [170, 179, 190, 192, 197, 199],
  [136, 137, 156, 157, 176, 177, 196, 197],
  [154, 156, 165, 175, 182, 184, 186, 188, 192, 194, 196, 198],
  [152, 167, 172, 176, 186, 190, 192, 194, 197, 198],
  [170, 171, 178, 179, 190, 191, 198, 199],
  [160, 161, 168, 169, 170, 179, 180, 189],
];

// Only these pieces come up (spawnnext.asm).
const PRESET_PIECES: ReadonlyArray<ReadonlyArray<Piece>> = [
  ['Z'],
  ['S', 'T'],
  ['T'],
  ['I'],
  ['J', 'L'],
  ['I', 'L', 'J', 'T'],
  ['J', 'L'],
  ['J', 'L'],
];

export interface PracticeMode {
  drawPiece(): Piece;
  initBoard?(): void;
  initDisplay?(): void;
  /** Runs ahead of the playState switch every frame (the t-spin trainer's judge). */
  frameStart?(): void;
  /** After a piece locks, before it looks for lines. */
  afterLock?(): void;
  /** Floor and T-spins stop some rows from clearing. */
  allowRowClear?(checkRow: number): boolean;
  /** Returns whether the clear counts. */
  onRowCleared?(): boolean;
  /** Runs after every row check regardless of outcome (crunch's top-wall refill). */
  afterRowCheck?(): void;
  /** Runs once when the four-row scan finishes (Tap Quantity's well advance). */
  rowScanDone?(): void;
  /** Returns false to count lines the normal way. */
  creditLines?(cleared: number): boolean;
  /** Once for every piece. */
  prepareNext?(): void;
  receiveGarbage?(): void;
  /** Tap Quantity's flagged next well for the snapshot; absent everywhere else. */
  tapQtyNextWell?(): number;
}

export interface PracticeModeDeps {
  rom: RomState;
  /** The seed's piece stream (the same RNG the vanilla draw consumes). */
  rng: GymPieceRng;
  /** The separate seeded stream standing in for the console's boot-time rng_seed. */
  modeRng: ModeRng;
  startLevel: number;
  linesSupplied: boolean;
}

/** The vanilla draw: one piece off the seed's stream, no filter. */
function vanillaDraw(rng: GymPieceRng): () => Piece {
  return () => rng.next();
}

export function createPracticeMode(
  gameType: GymGameType | undefined,
  deps: PracticeModeDeps,
): PracticeMode {
  switch (gameType?.kind) {
    case 'floor':
      return floorMode(gameType.height, deps);
    case 'drought':
      return droughtMode(gameType.modifier, deps);
    case 'tspins':
      return tspinsMode(deps);
    case 'garbage':
      return garbageMode(gameType.style, deps);
    case 'transition':
      return transitionMode(gameType.modifier, deps);
    case 'lowstack':
      return lowstackMode(gameType.modifier, deps);
    case 'crunch':
      return crunchMode(gameType.modifier, deps);
    case 'btype':
      return btypeMode(gameType.height, deps);
    case 'qtap':
      return qtapMode(gameType.modifier, deps);
    case 'tapqty':
      return tapqtyMode(gameType.modifier, deps);
    case 'setups':
      return setupsMode(gameType.preset, deps);
    case 'pace':
    case undefined:
      // Pace only changes what's shown next to the board.
      return { drawPiece: vanillaDraw(deps.rng) };
  }
}

/** The bottom rows are solid and never clear. Height 0 means no burns at all, tetrises included. */
function floorMode(height: number, { rom, rng }: PracticeModeDeps): PracticeMode {
  return {
    drawPiece: vanillaDraw(rng),
    initBoard() {
      if (height === 0) return;
      for (let row = ROWS - height; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) rom.playfield[row * COLS + col] = PRACTICE_FILL_GROUP;
      }
    },
    allowRowClear(checkRow) {
      if (height === 0) return false;
      return ROWS - 1 - checkRow >= height; // a floor row's distance from the bottom never clears
    },
  };
}

/**
 * Longbars get rerolled some of the time. It uses its own random numbers so the rest of the seed
 * stays the same.
 */
function droughtMode(modifier: number, { rng, modeRng }: PracticeModeDeps): PracticeMode {
  return {
    drawPiece() {
      let piece = rng.next();
      if (modifier > 0) {
        // Give up after a while, so it can't get stuck.
        for (let rerolls = 0; piece === 'I' && rerolls < 64; rerolls++) {
          const nibble = modeRng.nextByte() & 0xf; // 0-15 draw
          if (nibble + 1 < modifier) piece = rng.next();
          else break;
        }
      }
      return piece;
    },
  };
}

/** Every piece is a T. A good spin counts as a double, but the line counter doesn't move. */
function tspinsMode({ rom, modeRng }: PracticeModeDeps): PracticeMode {
  let tspinX = 0;
  let tspinY = 0;
  let tspinType: 0 | 1 = 0;
  let tspinSetupActive = false;

  function generateTspinSetup(): void {
    let x = 0;
    for (let tries = 0; tries < 32 && x === 0; tries++) {
      const b = modeRng.nextByte();
      x = b & 0x7;
      tspinY = (b >> 4) & 0x3;
      // & 1 only ever yields 0 or 1.
      tspinType = (b & 1) as 0 | 1;
    }
    tspinX = x;
    tspinSetupActive = true;
  }

  function paintTspinSetup(): void {
    rom.playfield.fill(0);
    rom.vram.fill(0);
    const fillRows = tspinY + 3;
    for (let row = ROWS - fillRows; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        rom.playfield[row * COLS + col] = PRACTICE_FILL_GROUP;
        rom.vram[row * COLS + col] = PRACTICE_FILL_GROUP;
      }
    }
    const r = 18 - tspinY;
    const c = 7 - tspinX;
    const empty: Array<readonly [number, number]> = [
      [r, c],
      [r, c + 1],
      [r, c + 2],
      [r + 1, c + 1],
      [r - 1, c + 1],
      tspinType === 0 ? [r - 1, c + 2] : [r - 1, c],
    ];
    for (const [row, col] of empty) {
      rom.playfield[row * COLS + col] = 0;
      rom.vram[row * COLS + col] = 0;
    }
  }

  /** The per-frame check, before this frame's own piece control. */
  function tspinsStep(): void {
    if (rom.currentPiece !== HIDDEN_ORIENTATION) {
      const targetX = 8 - tspinX;
      const targetY = 18 - tspinY;
      if (
        rom.tetriminoX === targetX &&
        rom.tetriminoY === targetY &&
        rom.currentPiece === SPAWN_ORIENTATION.T
      ) {
        rom.binScore += (rom.levelNumber + 1) * POINTS_TABLE[2];
        rom.currentPiece = HIDDEN_ORIENTATION;
        rom.playState = 8;
        rom.spawnDelay = 32; // the $20 reset window after a success (tspins.asm)
        tspinSetupActive = false;
        return;
      }
    }
    if (!tspinSetupActive) generateTspinSetup();
    paintTspinSetup();
  }

  return {
    drawPiece: () => 'T',
    initDisplay: tspinsStep,
    frameStart: tspinsStep,
    allowRowClear: () => false,
  };
}

function garbageMode(style: 0 | 1 | 2 | 3, { rom, rng, modeRng }: PracticeModeDeps): PracticeMode {
  let garbageDelay = 0;
  let pendingGarbageRows = 0;
  let pendingGarbageHole = 0;

  function boardTopIndex(): number {
    for (let i = 0; i < ROWS * COLS; i++) if (rom.playfield[i] !== 0) return i;
    return ROWS * COLS;
  }

  /**
   * The first empty column in the bottom row, from the right, so the hole follows where you've been
   * digging.
   */
  function smartGarbageHole(): number {
    const row = ROWS - 1;
    for (let col = COLS - 1; col >= 0; col--) {
      if (rom.playfield[row * COLS + col] === 0) return col;
    }
    return 0;
  }

  /** Computes this cycle's pending garbage (prepareNextGarbage), once per piece placed. */
  function computeGarbage(): void {
    switch (style) {
      case 0: {
        // Always leaves the well on the right.
        pendingGarbageHole = 9;
        let rows = 0;
        for (const row of [16, 17, 18, 19]) {
          let hasGap = false;
          for (let col = 0; col < 9; col++) {
            if (rom.playfield[row * COLS + col] === 0) {
              hasGap = true;
              break;
            }
          }
          if (hasGap) rows++;
        }
        pendingGarbageRows = rows;
        break;
      }
      case 1:
      case 2: {
        pendingGarbageHole = style === 1 ? modeRng.next0to9() : smartGarbageHole();
        if (boardTopIndex() < 130) {
          pendingGarbageRows = 0;
          break;
        }
        if (garbageDelay > 0) {
          garbageDelay--;
          pendingGarbageRows = 0;
          break;
        }
        pendingGarbageRows = modeRng.next0to9() & 3;
        garbageDelay = (modeRng.next0to9() & 7) + 3;
        break;
      }
      case 3: {
        pendingGarbageRows = 0;
        if (boardTopIndex() < 100) break;
        if (rom.spawnCount % 2 !== 0) break;
        pendingGarbageHole = modeRng.next0to9();
        pendingGarbageRows += 1;
        break;
      }
      default:
        break;
    }
  }

  function applyPendingGarbage(): void {
    if (pendingGarbageRows <= 0) return;
    const n = Math.min(pendingGarbageRows, ROWS);
    rom.playfield.copyWithin(0, n * COLS, ROWS * COLS);
    for (let row = ROWS - n; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        rom.playfield[row * COLS + col] = col === pendingGarbageHole ? 0 : PRACTICE_FILL_GROUP;
      }
    }
    pendingGarbageRows = 0;
    rom.vramRow = 0;
  }

  return {
    drawPiece: vanillaDraw(rng),
    prepareNext: computeGarbage,
    receiveGarbage: applyPendingGarbage,
  };
}

/** Starts with points, and ten lines before the level goes up. */
function transitionMode(
  modifier: number,
  { rom, rng, startLevel }: PracticeModeDeps,
): PracticeMode {
  return {
    drawPiece: vanillaDraw(rng),
    initBoard() {
      if (modifier === 16) return;
      rom.binScore = modifier * 100000;
      const startLines = transitionStartLines(startLevel);
      rom.linesHigh = Math.floor(startLines / 100);
      rom.linesLow = decimalToBcd(startLines % 100);
    },
    creditLines:
      modifier === 16
        ? (cleared) => {
            // The level goes up every ten lines, even before the normal transition
            // (updatestats.asm).
            for (let i = 0; i < cleared; i++) {
              const step = bcdIncrementLines(rom.linesLow, rom.linesHigh);
              rom.linesLow = step.linesLow;
              rom.linesHigh = step.linesHigh;
              if (step.tensRolled) rom.levelNumber++;
            }
            return true;
          }
        : undefined,
  };
}

/** Topping out is any block above the line. */
function lowstackMode(modifier: number, { rom, rng }: PracticeModeDeps): PracticeMode {
  return {
    drawPiece: vanillaDraw(rng),
    afterLock() {
      const limitRow = 19 - modifier;
      for (let col = 0; limitRow >= 0 && col < COLS; col++) {
        if (rom.playfield[limitRow * COLS + col] !== 0) {
          rom.playState = 10;
          rom.gameOver = true;
          rom.endReason = 'lowstack';
          return;
        }
      }
    },
  };
}

/** Walls on both sides, so only the middle can be played. */
function crunchMode(modifier: number, { rom, rng }: PracticeModeDeps): PracticeMode {
  function fillCrunchWallRow(row: number): void {
    const left = modifier >> 2;
    const right = modifier & 3;
    for (let col = 0; col < left; col++) rom.playfield[row * COLS + col] = PRACTICE_FILL_GROUP;
    for (let col = 0; col < right; col++) {
      rom.playfield[row * COLS + (COLS - 1 - col)] = PRACTICE_FILL_GROUP;
    }
  }

  return {
    drawPiece: vanillaDraw(rng),
    initBoard() {
      for (let row = 0; row < ROWS; row++) fillCrunchWallRow(row);
    },
    afterRowCheck() {
      fillCrunchWallRow(0);
    },
  };
}

/** 25 lines with garbage at the bottom. */
function btypeMode(
  height: number,
  { rom, rng, modeRng, linesSupplied }: PracticeModeDeps,
): PracticeMode {
  /**
   * Fill rows at random, make sure each has a hole, then clear everything above the height you
   * picked.
   */
  function initTypeBGarbage(): void {
    const garbageRows = TYPEB_GARBAGE_ROWS[height];
    // Height 0 has no garbage.
    if (garbageRows === 0) return;
    const fillRows = height < 6 ? 12 : (height - 5) * 2 + 12;
    for (let row = ROWS - fillRows; row < ROWS; row++) {
      for (let col = COLS - 1; col >= 0; col--) {
        rom.playfield[row * COLS + col] = TYPEB_FILL_TILE[modeRng.nextByte() & 0x7];
      }
      rom.playfield[row * COLS + modeRng.next0to9()] = 0;
    }
    const blank = Math.min((ROWS - garbageRows) * COLS, ROWS * COLS - 1);
    for (let i = blank; i >= 1; i--) rom.playfield[i] = 0;
  }

  /** The live line total, decoded from the split ROM counter. */
  function currentLines(): number {
    return linesFromCounters(rom.linesLow, rom.linesHigh);
  }

  return {
    drawPiece: vanillaDraw(rng),
    initBoard() {
      // Tests can start closer to the end.
      if (!linesSupplied) {
        rom.linesHigh = 0;
        rom.linesLow = BTYPE_START_LINES_BCD;
      }
      initTypeBGarbage();
    },
    creditLines(cleared) {
      const remaining = Math.max(0, currentLines() - cleared);
      rom.linesHigh = Math.floor(remaining / 100);
      rom.linesLow = decimalToBcd(remaining % 100);
      return true;
    },
    prepareNext() {
      // Winning ends the game the same way a topout does (preparenext.asm).
      if (currentLines() === 0) {
        rom.gameOver = true;
        rom.endReason = 'won';
        rom.playState = 10;
      }
    },
  };
}

/** Every piece is a longbar, and the board goes back to one tower after each. */
function qtapMode(modifier: number, { rom }: PracticeModeDeps): PracticeMode {
  function buildTapBoard(): void {
    rom.playfield.fill(0);
    if (modifier === 0) {
      rom.vramRow = 0;
      return;
    }
    const onRight = modifier >= 17;
    const height = onRight ? modifier - 16 : modifier;
    const col = onRight ? 8 : 1;
    for (let i = 0; i < height; i++) {
      const row = ROWS - 1 - i;
      if (row < 0) break;
      rom.playfield[row * COLS + col] = PRACTICE_FILL_GROUP;
    }
    rom.vramRow = 0;
  }

  return {
    // The game never draws from the seed here either.
    drawPiece: () => 'I',
    initDisplay: buildTapBoard,
    prepareNext: buildTapBoard,
  };
}

/** Solid rows with one open well, and the next one marked. */
function tapqtyMode(modifier: number, { rom, modeRng }: PracticeModeDeps): PracticeMode {
  // Counts one fill once, even though it takes several frames.
  let tqtyCurrent = 0;
  let tqtyNext = 0;
  let tapQtyWellFilled = false;

  function buildTapQtyBoard(): void {
    const fillRows = modifier & 0xf || 4;
    for (let guard = 0; tqtyNext === tqtyCurrent && guard < 64; guard++) {
      tqtyNext = modeRng.next0to9();
    }
    rom.playfield.fill(0);
    const topRow = Math.max(0, ROWS - fillRows);
    for (let row = topRow; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) rom.playfield[row * COLS + col] = PRACTICE_FILL_GROUP;
      rom.playfield[row * COLS + tqtyCurrent] = 0;
    }
    rom.vramRow = 0;
  }

  return {
    drawPiece: () => 'I',
    initDisplay() {
      // Both start on the same column, so the next one gets picked again.
      tqtyCurrent = modeRng.next0to9();
      tqtyNext = tqtyCurrent;
      buildTapQtyBoard();
    },
    onRowCleared() {
      tapQtyWellFilled = true;
      return (modifier & 0xf0) === 0;
    },
    rowScanDone() {
      if (tapQtyWellFilled) {
        tqtyCurrent = tqtyNext;
        tapQtyWellFilled = false;
      }
    },
    creditLines(cleared) {
      // The level never goes up here, so the speed stays the same (updatestats.asm).
      for (let i = 0; i < cleared; i++) {
        const step = bcdIncrementLines(rom.linesLow, rom.linesHigh);
        rom.linesLow = step.linesLow;
        rom.linesHigh = step.linesHigh;
      }
      return true;
    },
    prepareNext: buildTapQtyBoard,
    tapQtyNextWell: () => tqtyNext,
  };
}

/** One of eight boards, back to the start after every piece. */
function setupsMode(preset: number, { rom, rng }: PracticeModeDeps): PracticeMode {
  /** Clears the playfield and paints the chosen preset's fixed cells. */
  function buildSetupsBoard(): void {
    rom.playfield.fill(0);
    for (const cell of PRESET_CELLS[preset] ?? []) rom.playfield[cell] = PRACTICE_FILL_GROUP;
    rom.vramRow = 0;
  }

  return {
    drawPiece() {
      // Reroll the way the game does, so a seed always gives the same pieces.
      const allowed = PRESET_PIECES[preset] ?? [];
      let piece = rng.next();
      for (let rerolls = 0; !allowed.includes(piece) && rerolls < 64; rerolls++) {
        piece = rng.next();
      }
      return piece;
    },
    initDisplay: buildSetupsBoard,
    prepareNext: buildSetupsBoard,
  };
}
