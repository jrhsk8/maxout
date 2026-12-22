/** Checks the board renderer's cell classification and the full placement-input loop. */

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { emptyBoard, emptyColorGrid, type Grid, type Placement, restingCells } from '@trainer/core';

import { Board, cellState, cellStyle } from './Board.js';
import { PlacementInput } from './PlacementInput.js';

import '@testing-library/jest-dom/vitest';

function cellsInState(state: string): Set<string> {
  return new Set(
    Array.from(document.querySelectorAll(`[data-state="${state}"]`)).map((el) =>
      (el.getAttribute('data-testid') ?? '').replace('cell-', ''),
    ),
  );
}

function outlineKeys(): Set<string> {
  return new Set([...cellsInState('outline'), ...cellsInState('outline-resting')]);
}

async function settleAndConfirm(user: ReturnType<typeof userEvent.setup>) {
  const input = screen.getByLabelText('placement input');
  input.focus();
  for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
    await user.keyboard('{ArrowDown}');
  }
  await user.keyboard('{Enter}');
}

const keysOf = (cells: ReadonlyArray<readonly [number, number]>) =>
  new Set(cells.map(([r, c]) => `${r}-${c}`));

afterEach(() => cleanup());

describe('Board', () => {
  it('renders a 20x10 grid reflecting filled cells', () => {
    const grid: Grid = emptyBoard();
    grid[19][0] = 1;
    render(<Board grid={grid} />);
    expect(screen.getAllByRole('gridcell')).toHaveLength(200);
    expect(screen.getByTestId('cell-19-0')).toHaveAttribute('data-state', 'filled');
    expect(screen.getByTestId('cell-0-0')).toHaveAttribute('data-state', 'empty');
  });

  it('draws the single floating outline where asked', () => {
    render(<Board grid={emptyBoard()} outlineCells={[[18, 4]]} />);
    expect(screen.getByTestId('cell-18-4')).toHaveAttribute('data-state', 'outline');
  });

  it('glows the outline once the piece rests, the ready-to-lock cue', () => {
    const { rerender } = render(
      <Board grid={emptyBoard()} outlineCells={[[18, 4]]} outlinePiece="Z" />,
    );
    const floating = screen.getByTestId('cell-18-4');
    expect(floating).toHaveAttribute('data-state', 'outline');
    expect(floating.style.boxShadow).toContain('inset');
    expect(floating.style.boxShadow).not.toMatch(/,\s*0 0/);

    rerender(
      <Board grid={emptyBoard()} outlineCells={[[18, 4]]} outlinePiece="Z" outlineResting />,
    );
    const resting = screen.getByTestId('cell-18-4');
    expect(resting).toHaveAttribute('data-state', 'outline-resting');
    expect(resting.style.boxShadow).toContain('inset');
    expect(resting.style.boxShadow).toMatch(/,\s*0 0/);
    expect(resting.style.boxShadow).toContain('rgba(216, 40, 0'); // glow is the piece color ($16 red)
  });

  it('draws only the single piloted outline, no separate landing projection', () => {
    render(<Board grid={emptyBoard()} outlineCells={[[1, 4]]} outlinePiece="Z" />);
    expect(screen.getByTestId('cell-1-4')).toHaveAttribute('data-state', 'outline');
    const states = screen.getAllByRole('gridcell').map((el) => el.getAttribute('data-state'));
    expect(states).not.toContain('landing');
  });

  it('renders filled cells as crisp NES block sprites, not flat squares', () => {
    const grid: Grid = emptyBoard();
    grid[19][0] = 1;
    render(<Board grid={grid} />);
    const filled = screen.getByTestId('cell-19-0');
    const bg = decodeURIComponent(filled.style.backgroundImage);
    expect(bg).toContain('data:image/svg+xml');
    expect(bg).toContain('shape-rendering="crispEdges"');
  });

  it('colors the floating piece in its piece color (Z uses $16 red)', () => {
    render(<Board grid={emptyBoard()} outlineCells={[[18, 4]]} outlinePiece="Z" />);
    const cell = screen.getByTestId('cell-18-4');
    expect(decodeURIComponent(cell.style.backgroundImage)).toContain('#d82800');
  });

  it('draws the floating piece as a solid bright sprite, distinct from a locked cell and the gold highlight', () => {
    const grid: Grid = emptyBoard();
    grid[19][0] = 1;
    render(
      <Board
        grid={grid}
        outlineCells={[[18, 4]]}
        outlinePiece="Z"
        highlightCells={[[17, 4]]}
        highlightPiece="Z"
      />,
    );
    const outline = screen.getByTestId('cell-18-4');
    const locked = screen.getByTestId('cell-19-0');
    const highlight = screen.getByTestId('cell-17-4');

    expect(outline.style.backgroundImage).not.toBe('');
    expect(locked.style.backgroundImage).not.toBe('');
    expect(outline.style.boxShadow).toContain('inset');
    expect(locked.style.boxShadow).toBe('');
    expect(outline.className).not.toContain('is-highlight');
    expect(highlight.className).toContain('is-highlight');
  });

  it('never draws a cell outside the grid, even given out-of-bounds cells', () => {
    render(
      <Board
        grid={emptyBoard()}
        outlineCells={[
          [5, 10],
          [5, -1],
          [20, 0],
        ]}
        highlightCells={[[5, 99]]}
      />,
    );
    // Exactly the 200 on-board cells, none more.
    expect(screen.getAllByRole('gridcell')).toHaveLength(200);
    expect(screen.queryByTestId('cell-5-10')).toBeNull();
    expect(screen.queryByTestId('cell-5--1')).toBeNull();
    expect(screen.queryByTestId('cell-20-0')).toBeNull();
    expect(outlineKeys().size).toBe(0);
  });

  it('colors filled cells by their color group from the color grid', () => {
    const grid: Grid = emptyBoard();
    const colorGrid = emptyColorGrid();
    grid[19][0] = 1;
    colorGrid[19][0] = 2; // Z/L group -> $16 red
    grid[19][1] = 1;
    colorGrid[19][1] = 3; // J/S group -> $12 blue
    grid[19][2] = 1;

    render(<Board grid={grid} colorGrid={colorGrid} />);

    expect(decodeURIComponent(screen.getByTestId('cell-19-0').style.backgroundImage)).toContain(
      '#d82800',
    );
    const blueCell = decodeURIComponent(screen.getByTestId('cell-19-1').style.backgroundImage);
    expect(blueCell).toContain('#0058f8');
    expect(blueCell).not.toContain('#d82800');
    const whiteCell = decodeURIComponent(screen.getByTestId('cell-19-2').style.backgroundImage);
    expect(whiteCell).not.toContain('#d82800');
  });
});

describe('cellState (pure)', () => {
  it('a filled cell always wins, even over an outline or highlight at the same spot', () => {
    expect(cellState(true, true, true, true)).toBe('filled');
  });

  it('a floating outline beats a highlight at the same spot', () => {
    expect(cellState(false, true, false, true)).toBe('outline');
  });

  it('resting glows as outline-resting instead of plain outline', () => {
    expect(cellState(false, true, true, false)).toBe('outline-resting');
    // outlineResting is ignored unless the cell is actually the outline.
    expect(cellState(false, false, true, false)).toBe('empty');
  });

  it('a highlight shows only when nothing else claims the cell', () => {
    expect(cellState(false, false, false, true)).toBe('highlight');
  });

  it('an unclaimed cell is empty', () => {
    expect(cellState(false, false, false, false)).toBe('empty');
  });
});

describe('cellStyle (pure)', () => {
  const base = {
    filledGroup: 1 as const,
    outlineGroup: 2 as const,
    outlineColor: '#d82800',
    highlightGroup: 1 as const,
  };

  it('paints a filled cell in its color group, with no box-shadow', () => {
    const style = cellStyle({ state: 'filled', ...base });
    expect(style.backgroundImage).toBeTruthy();
    expect(style.boxShadow).toBeUndefined();
  });

  it('gives a plain outline a light inset edge but no outer glow', () => {
    const style = cellStyle({ state: 'outline', ...base });
    expect(style.boxShadow).toContain('inset');
    expect(style.boxShadow).not.toMatch(/,\s*0 0/);
  });

  it('gives a resting outline the inset edge PLUS an outer glow in the piece color', () => {
    const style = cellStyle({ state: 'outline-resting', ...base });
    expect(style.boxShadow).toContain('inset');
    expect(style.boxShadow).toMatch(/,\s*0 0/);
    expect(style.boxShadow).toContain('rgba(216, 40, 0');
  });

  it('gives a highlight cell a background image but no inline box-shadow (the accent inset is the is-highlight CSS class)', () => {
    const style = cellStyle({ state: 'highlight', ...base });
    expect(style.backgroundImage).toBeTruthy();
    expect(style.boxShadow).toBeUndefined();
  });

  it('an empty cell has no background image or box-shadow', () => {
    const style = cellStyle({ state: 'empty', ...base });
    expect(style.backgroundImage).toBeUndefined();
    expect(style.boxShadow).toBeUndefined();
  });
});

describe('PlacementInput spawn pose', () => {
  // J, L and T come in pointing down, like on a real NES.
  it.each([
    ['J', ['0-4', '0-5', '0-6', '1-6']],
    ['L', ['0-4', '0-5', '0-6', '1-4']],
    ['T', ['0-4', '0-5', '0-6', '1-5']],
  ] as const)('spawns the %s pointing down, matching the next box and console', (piece, cells) => {
    render(<PlacementInput board={emptyBoard()} piece={piece} onConfirm={vi.fn()} />);
    expect(outlineKeys()).toEqual(new Set(cells));
    expect(screen.getByLabelText('placement input')).toHaveAttribute('data-rotation', '2');
  });

  it('rotating once from spawn costs one tap, like console', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="J" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    input.focus();
    await user.keyboard('x');
    expect(input).toHaveAttribute('data-rotation', '3');
    await user.keyboard('z');
    expect(input).toHaveAttribute('data-rotation', '2');
  });
});

describe('PlacementInput', () => {
  it('spawns one floating outline at the top, not resting, with Confirm gated', () => {
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    // Exactly one outline (4 cells), spawned floating at the top row.
    const shown = outlineKeys();
    expect(shown.size).toBe(4);
    expect([...shown].every((k) => Number(k.split('-')[0]) <= 1)).toBe(true);
    // Not resting yet: no glow, and Confirm is disabled until it rests.
    expect(screen.getByLabelText('placement input')).toHaveAttribute('data-resting', 'false');
    expect(cellsInState('outline-resting').size).toBe(0);
    expect(screen.getByRole('button', { name: 'Confirm placement' })).toBeDisabled();
  });

  it('glows and enables Confirm once the outline rests', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    input.focus();
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    expect(input).toHaveAttribute('data-resting', 'true');
    expect(cellsInState('outline-resting').size).toBe(4);
    expect(screen.getByRole('button', { name: 'Confirm placement' })).toBeEnabled();
  });

  it('there is exactly ONE outline with the piece one row above its landing, no partial ghost', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    input.focus();
    // Drop to rest, then lift one row so the piece floats just above its landing.
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    await user.keyboard('{ArrowUp}');
    expect(outlineKeys().size).toBe(4);
    expect(input).toHaveAttribute('data-resting', 'false');
  });

  it('hears the keys no matter what on the page was clicked', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button type="button">elsewhere</button>
        <PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'elsewhere' }));
    const input = screen.getByLabelText('placement input');
    const start = input.getAttribute('data-rotation');
    await user.keyboard('x');
    expect(input.getAttribute('data-rotation')).not.toBe(start);
  });

  it('typing in a text box never moves the piece', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <input type="text" aria-label="a text box" />
        <PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />
      </div>,
    );
    const input = screen.getByLabelText('placement input');
    const before = {
      rotation: input.getAttribute('data-rotation'),
      col: input.getAttribute('data-col'),
      row: input.getAttribute('data-row'),
    };
    await user.click(screen.getByLabelText('a text box'));
    await user.keyboard('zx x');
    expect(input.getAttribute('data-rotation')).toBe(before.rotation);
    expect(input.getAttribute('data-col')).toBe(before.col);
    expect(input.getAttribute('data-row')).toBe(before.row);
  });

  it('clicking the playfield never marks the board focused, so no focus ring can appear', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    expect(input).not.toHaveAttribute('tabindex');
    await user.click(input);
    expect(input).not.toHaveFocus();
  });

  it('moves and rotates the outline, then emits the resting cells that were shown', async () => {
    const user = userEvent.setup();
    const board = emptyBoard();
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="T" onConfirm={onConfirm} />);

    const before = outlineKeys();
    await user.click(screen.getByRole('button', { name: 'Move right' }));
    expect(outlineKeys()).not.toEqual(before);
    await user.click(screen.getByRole('button', { name: 'Rotate clockwise' }));

    await settleAndConfirm(user);
    const shownAtConfirm = outlineKeys();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const emitted = onConfirm.mock.calls[0][0];
    const landed = restingCells(board, 'T', emitted);
    expect(landed).not.toBeNull();
    expect(keysOf(landed!)).toEqual(shownAtConfirm);
  });

  it('supports keyboard control (arrows + enter), confirming the resting outline', async () => {
    const user = userEvent.setup();
    const board = emptyBoard();
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="L" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    await user.keyboard('{ArrowLeft}');
    const input = screen.getByLabelText('placement input');
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    const shown = outlineKeys();
    await user.keyboard('{Enter}');

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const emitted = onConfirm.mock.calls[0][0];
    // What you confirm is exactly the resting outline that was drawn.
    const landed = keysOf(restingCells(board, 'L', emitted)!);
    expect(landed).toEqual(shown);
  });

  it('rotates clockwise with x and counter-clockwise with z (inverses)', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    await user.click(input);

    const start = input.getAttribute('data-rotation');
    await user.keyboard('x');
    expect(input.getAttribute('data-rotation')).not.toBe(start);
    await user.keyboard('z');
    expect(input.getAttribute('data-rotation')).toBe(start);
  });

  it('a rotate press auto-drops the O, the one piece with nothing to rotate', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="O" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    await user.click(input);

    // The O has a single pose, so the descending-spin rule reduces to a straight screw-down.
    await user.keyboard('x');
    expect(input).toHaveAttribute('data-resting', 'true');
    expect(outlineKeys()).toEqual(new Set(['18-4', '18-5', '19-4', '19-5']));
  });

  it("the O's rotate auto-drop is tuck-aware: it stops on top of an overhang", async () => {
    const user = userEvent.setup();
    // A ledge across the O's spawn columns at row 10.
    const board = emptyBoard();
    for (let c = 4; c <= 5; c++) board[10][c] = 1;
    render(<PlacementInput board={board} piece="O" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');

    // The on-screen rotate buttons stay enabled on the O so the touch path gets the auto-drop too.
    const ccw = screen.getByRole('button', { name: 'Rotate counter-clockwise' });
    expect(ccw).toBeEnabled();
    await user.click(ccw);
    expect(input).toHaveAttribute('data-resting', 'true');
    expect(outlineKeys()).toEqual(new Set(['8-4', '8-5', '9-4', '9-5']));
  });

  it('honors a custom binding (Space confirms)', async () => {
    const user = userEvent.setup();
    const board = emptyBoard();
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="L" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    const input = screen.getByLabelText('placement input');
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    await user.keyboard('[Space]');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('reaches a tuck resting placement under an overhang and confirms it', async () => {
    const user = userEvent.setup();
    // A ledge across cols 4..7 at row 10.
    const board = emptyBoard();
    for (let c = 4; c <= 7; c++) board[10][c] = 1;
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="I" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    await user.keyboard('x'); // rotate I to vertical (NES offset shifts col +2 to col 5)
    await user.keyboard('{ArrowLeft}{ArrowLeft}'); // walk back to col 3
    for (let i = 0; i < 20; i++) await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowRight}');
    await user.keyboard('{Enter}');

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const emitted = onConfirm.mock.calls[0][0];

    // A real tuck, under the ledge and not on top of it.
    const landed = restingCells(board, 'I', emitted)!;
    expect(landed).not.toBeNull();
    expect(keysOf(landed)).toEqual(new Set(['16-4', '17-4', '18-4', '19-4']));
    expect(keysOf(landed)).toEqual(outlineKeys());
  });

  it('a settled piece slides onto a higher neighbour by riding up its surface', async () => {
    const user = userEvent.setup();
    // A tall wall fills col 9 from row 8 down; col 8 is an open well.
    const board = emptyBoard();
    for (let r = 8; r < 20; r++) board[r][9] = 1;
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="I" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    await user.keyboard('x');
    for (let i = 0; i < 5; i++) await user.keyboard('{ArrowRight}'); // walk to col 8 well
    for (let i = 0; i < 20; i++) await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowRight}');
    expect(outlineKeys()).toEqual(new Set(['4-9', '5-9', '6-9', '7-9']));
    await user.keyboard('{Enter}');

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const landed = restingCells(board, 'I', onConfirm.mock.calls[0][0])!;
    expect(keysOf(landed)).toEqual(new Set(['4-9', '5-9', '6-9', '7-9']));
    expect(keysOf(landed)).toEqual(outlineKeys());
  });

  it('slides freely both ways: rides up onto a wall, then back down into the well', async () => {
    const user = userEvent.setup();
    // Col-9 wall (rows 8-19), col-8 well.
    const board = emptyBoard();
    for (let r = 8; r < 20; r++) board[r][9] = 1;
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="I" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    await user.keyboard('x');
    for (let i = 0; i < 5; i++) await user.keyboard('{ArrowRight}'); // walk to col 8 well
    for (let i = 0; i < 20; i++) await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowRight}');
    expect(outlineKeys()).toEqual(new Set(['4-9', '5-9', '6-9', '7-9']));
    await user.keyboard('{ArrowLeft}'); // slide back to col 8 (preserving height)
    expect(outlineKeys()).toEqual(new Set(['4-8', '5-8', '6-8', '7-8']));
    const input = screen.getByLabelText('placement input');
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    await user.keyboard('{Enter}');

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const landed = restingCells(board, 'I', onConfirm.mock.calls[0][0])!;
    expect(keysOf(landed)).toEqual(new Set(['16-8', '17-8', '18-8', '19-8']));
  });

  const ptr = (type: string, clientX: number) =>
    new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX });
  const mockGrid = (container: HTMLElement) => {
    const gridEl = container.querySelector('.board') as HTMLElement;
    gridEl.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 320,
        height: 640,
        right: 320,
        bottom: 640,
        x: 0,
        y: 0,
      }) as DOMRect;
  };

  it('positions the piece by dragging on the board, committing only on Confirm', async () => {
    const user = userEvent.setup();
    const board = emptyBoard();
    const onConfirm = vi.fn<(p: Placement) => void>();
    const { container } = render(<PlacementInput board={board} piece="O" onConfirm={onConfirm} />);
    mockGrid(container); // 10 columns x 32px starting at x=0

    const surface = screen.getByLabelText('board drag surface');
    // Drag to near the right wall (x about 300, finger col 9).
    fireEvent(surface, ptr('pointerdown', 300));
    fireEvent(surface, ptr('pointermove', 300));

    // Lift-to-place must not commit; only the explicit Confirm button does.
    fireEvent(surface, ptr('pointerup', 300));
    expect(onConfirm).not.toHaveBeenCalled();

    await settleAndConfirm(user);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const landed = restingCells(board, 'O', onConfirm.mock.calls[0][0])!;
    expect(keysOf(landed)).toEqual(new Set(['18-8', '18-9', '19-8', '19-9']));
    expect(keysOf(landed)).toEqual(outlineKeys());
  });

  it('drag positions against a wall at the nearest reachable column', () => {
    const board = emptyBoard();
    for (let r = 8; r < 20; r++) board[r][9] = 1; // wall in col 9
    const onConfirm = vi.fn<(p: Placement) => void>();
    const { container } = render(<PlacementInput board={board} piece="I" onConfirm={onConfirm} />);
    mockGrid(container);

    const surface = screen.getByLabelText('board drag surface');
    fireEvent(surface, ptr('pointerdown', 315));

    const landing = outlineKeys();
    expect(landing.size).toBe(4);
    expect(landing.has('0-9')).toBe(true);
    expect(landing.has('0-6')).toBe(true);
  });

  it('a board drag only moves while the pointer is down, not after release', () => {
    const board = emptyBoard();
    const { container } = render(<PlacementInput board={board} piece="O" onConfirm={vi.fn()} />);
    mockGrid(container);
    const surface = screen.getByLabelText('board drag surface');

    fireEvent(surface, ptr('pointerdown', 30));
    const afterLeft = outlineKeys();
    fireEvent(surface, ptr('pointerup', 30));
    fireEvent(surface, ptr('pointermove', 300)); // move after release, ignored
    expect(outlineKeys()).toEqual(afterLeft);
  });

  it('recovers from a soft-drop overshoot by raising back up to seat a tuck or spin', async () => {
    const user = userEvent.setup();
    const board = emptyBoard();
    board[11][2] = 1;
    board[16][2] = 1;
    const onConfirm = vi.fn<(p: Placement) => void>();
    render(<PlacementInput board={board} piece="I" onConfirm={onConfirm} />);

    await user.click(screen.getByLabelText('placement input'));
    await user.keyboard('x'); // rotate I to vertical (NES offset shifts col +2 to col 5)
    await user.keyboard('{ArrowLeft}{ArrowLeft}'); // walk back to col 3
    for (let i = 0; i < 20; i++) await user.keyboard('{ArrowDown}');
    for (let i = 0; i < 4; i++) await user.keyboard('{ArrowUp}');
    await user.keyboard('{ArrowLeft}');
    await user.keyboard('{Enter}');

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const emitted = onConfirm.mock.calls[0][0];
    const landed = restingCells(board, 'I', emitted)!;
    expect(landed).not.toBeNull();
    // Seated in the covered pocket, not stranded on the col-3 floor.
    expect(keysOf(landed)).toEqual(new Set(['12-2', '13-2', '14-2', '15-2']));
    expect(keysOf(landed)).toEqual(outlineKeys());
  });

  it('spins a piece resting on the floor, rotation changes, no silent no-op', async () => {
    const user = userEvent.setup();
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    const input = screen.getByLabelText('placement input');
    input.focus();
    // Drop the T onto the floor so it rests.
    for (let i = 0; i < 22 && input.getAttribute('data-resting') !== 'true'; i++) {
      await user.keyboard('{ArrowDown}');
    }
    expect(input).toHaveAttribute('data-resting', 'true');
    const before = input.getAttribute('data-rotation');
    await user.click(screen.getByRole('button', { name: 'Rotate clockwise' }));
    // The descending spin rule kicks up to a reachable rotated state instead of doing nothing.
    expect(input.getAttribute('data-rotation')).not.toBe(before);
    expect(outlineKeys().size).toBe(4); // still exactly one outline
  });

  it('soft-drop button TAP drops exactly one row, no auto-repeat', () => {
    vi.useFakeTimers();
    try {
      render(<PlacementInput board={emptyBoard()} piece="O" onConfirm={vi.fn()} />);
      const input = screen.getByLabelText('placement input');
      const drop = screen.getByRole('button', { name: 'Soft drop' });
      const startRow = Number(input.getAttribute('data-row'));
      // Tap: press and release before the hold-to-snap delay (250 ms).
      act(() => {
        fireEvent(drop, new MouseEvent('pointerdown', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      act(() => {
        fireEvent(drop, new MouseEvent('pointerup', { bubbles: true }));
      });
      expect(Number(input.getAttribute('data-row'))).toBe(startRow + 1);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(Number(input.getAttribute('data-row'))).toBe(startRow + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('soft-drop button HOLD past the delay snaps to the settle row', () => {
    vi.useFakeTimers();
    try {
      render(<PlacementInput board={emptyBoard()} piece="O" onConfirm={vi.fn()} />);
      const input = screen.getByLabelText('placement input');
      const drop = screen.getByRole('button', { name: 'Soft drop' });
      act(() => {
        fireEvent(drop, new MouseEvent('pointerdown', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(300); // past the 250 ms hold delay
      });
      act(() => {
        fireEvent(drop, new MouseEvent('pointerup', { bubbles: true }));
      });
      expect(input).toHaveAttribute('data-row', '18');
      expect(input).toHaveAttribute('data-resting', 'true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('soft-drop key TAP is one row; OS key-repeat does not auto-repeat', () => {
    vi.useFakeTimers();
    try {
      render(<PlacementInput board={emptyBoard()} piece="O" onConfirm={vi.fn()} />);
      const input = screen.getByLabelText('placement input');
      const startRow = Number(input.getAttribute('data-row'));
      act(() => {
        fireEvent.keyDown(input, { key: 'ArrowDown' });
      });
      // OS auto-repeat keydowns (event.repeat) must be ignored: the timer, not repeat, drives the
      // snap.
      act(() => {
        fireEvent.keyDown(input, { key: 'ArrowDown', repeat: true });
        fireEvent.keyDown(input, { key: 'ArrowDown', repeat: true });
      });
      // Release before the delay: a clean one-row tap.
      act(() => {
        vi.advanceTimersByTime(100);
        fireEvent.keyUp(input, { key: 'ArrowDown' });
      });
      expect(Number(input.getAttribute('data-row'))).toBe(startRow + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has no hard-drop / snap control, only soft-drop', () => {
    render(<PlacementInput board={emptyBoard()} piece="T" onConfirm={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /hard drop|snap|drop to bottom/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Soft drop' })).toBeInTheDocument();
  });
});
