/**
 * Pure Shut the Box (tiles 1–9) combination & validation helpers.
 */

export const ALL_TILES = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function sumTiles(tiles: number[]): number {
  let sum = 0;
  for (const t of tiles) sum += t;
  return sum;
}

export function canRollOneDie(openTiles: number[]): boolean {
  return !openTiles.includes(7) && !openTiles.includes(8) && !openTiles.includes(9);
}

/**
 * Finds all valid combinations of open tiles summing strictly to `target`.
 */
export function findValidTileCombos(openTiles: number[], target: number): number[][] {
  const sorted = [...openTiles].filter((t) => t >= 1 && t <= 9).sort((a, b) => a - b);
  const results: number[][] = [];

  function dfs(startIdx: number, remaining: number, path: number[]): void {
    if (remaining === 0) {
      results.push([...path]);
      return;
    }
    for (let i = startIdx; i < sorted.length; i++) {
      const tile = sorted[i];
      if (tile > remaining) break;
      path.push(tile);
      dfs(i + 1, remaining - tile, path);
      path.pop();
    }
  }

  dfs(0, target, []);
  return results;
}

export function isValidTileSelection(
  openTiles: number[],
  selectedTiles: number[],
  targetSum: number
): boolean {
  if (selectedTiles.length === 0) return false;
  const openSet = new Set(openTiles);
  const seen = new Set<number>();
  let total = 0;
  for (const t of selectedTiles) {
    if (!Number.isInteger(t) || !openSet.has(t) || seen.has(t)) return false;
    seen.add(t);
    total += t;
  }
  return total === targetSum;
}
