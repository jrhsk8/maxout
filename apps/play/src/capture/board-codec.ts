/** Packs a board into a short string for saving and sending. */

/** 2 bits a cell, so a whole board is 50 bytes. */
export function packBoard(cells: Uint8Array): string {
  const bytes = new Uint8Array(50);
  for (let i = 0; i < 200; i++) {
    bytes[i >> 2] |= (cells[i] & 3) << ((3 - (i & 3)) * 2);
  }
  return btoa(String.fromCharCode(...bytes));
}

/** Unpacks a base64 board back to 200 cells. */
export function unpackBoard(b64: string): Uint8Array {
  const cells = new Uint8Array(200);
  const bin = atob(b64);
  if (bin.length >= 50) {
    for (let i = 0; i < 200; i++) {
      cells[i] = (bin.charCodeAt(i >> 2) >> ((3 - (i & 3)) * 2)) & 3;
    }
    return cells;
  }
  for (let i = 0; i < 200 && i >> 3 < bin.length; i++) {
    if ((bin.charCodeAt(i >> 3) << (i & 7)) & 0x80) cells[i] = 1;
  }
  return cells;
}

export function countFilledCells(board: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < board.length; i++) if (board[i]) n++;
  return n;
}
