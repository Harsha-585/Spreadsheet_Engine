export type CellId = string;

export interface CellCoord {
  row: number;
  col: number;
}

export function colToLetter(col: number): string {
  let result = '';
  let n = col;
  while (n >= 0) {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToCol(letters: string): number {
  let result = 0;
  for (let i = 0; i < letters.length; i++) {
    result = result * 26 + (letters.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function coordToId(coord: CellCoord): CellId {
  return `${colToLetter(coord.col)}${coord.row + 1}`;
}

export function idToCoord(id: CellId): CellCoord | null {
  const match = /^([A-Z]+)(\d+)$/.exec(id.toUpperCase());
  if (!match) return null;
  const col = letterToCol(match[1]);
  const row = parseInt(match[2], 10) - 1;
  if (row < 0) return null;
  return { row, col };
}

export function isValidCellId(id: string): boolean {
  return idToCoord(id) !== null;
}
