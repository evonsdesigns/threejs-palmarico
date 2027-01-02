export const GRID_TILE_SIZE = 4;

export interface GridFootprint {
  minX: number;
  minZ: number;
  sizeX: number;
  sizeZ: number;
}

export type Rotation = 0 | 1 | 2 | 3;

/** Tile size along x and z after turning a W x L footprint by quarter turns; odd turns swap W and L. */
export function rotatedTiles(tiles: readonly [number, number], rotation: Rotation): [number, number] {
  return rotation % 2 ? [tiles[1], tiles[0]] : [tiles[0], tiles[1]];
}

export interface GridTile {
  x: number;
  z: number;
}

export function continuousTiles(start: GridTile, end: GridTile): GridTile[] {
  if (![start.x, start.z, end.x, end.z].every(Number.isSafeInteger)
    || Math.abs(end.x - start.x) + Math.abs(end.z - start.z) > 4096) throw new Error("Invalid or excessively long tile stroke.");
  const dx = Math.abs(end.x - start.x);
  const dz = Math.abs(end.z - start.z);
  const sx = Math.sign(end.x - start.x);
  const sz = Math.sign(end.z - start.z);
  let error = dx - dz;
  let { x, z } = start;
  const tiles = [{ x, z }];
  while (x !== end.x || z !== end.z) {
    const doubled = error * 2;
    if (doubled > -dz && x !== end.x) {
      error -= dz;
      x += sx;
      tiles.push({ x, z });
    }
    if (doubled < dx && z !== end.z) {
      error += dx;
      z += sz;
      tiles.push({ x, z });
    }
  }
  return tiles;
}

export interface WalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function findWalkPath(
  start: GridTile, goals: GridTile[], walkable: (tile: GridTile) => boolean,
  canStep: (from: GridTile, to: GridTile) => boolean = () => true,
  stepCost: (from: GridTile, to: GridTile) => number = () => 1,
): GridTile[] | null {
  return findWalkPathFromStarts([start], goals, walkable, canStep, stepCost);
}

/** A tile as one whole number, for fast lookups; good for 16,000 tiles either side of the origin. */
export function tileKey(tile: GridTile): number {
  return (tile.x + 16384) * 32768 + tile.z + 16384;
}

const walkSteps = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

export interface WalkSearch {
  /** Hears every tile that can be reached when none of them is a goal. */
  onExhausted?: (tiles: Iterable<number>) => void;
  /** Hears how many tiles the search covered, found or not. */
  onCovered?: (tiles: number) => void;
  /** Past this many tiles the search gives up. */
  limit?: number;
  /** Over 1, the search heads for the goal sooner and may return a way up to this many times the shortest. */
  haste?: number;
}

export function findWalkPathFromStarts(
  starts: GridTile[], goals: GridTile[], walkable: (tile: GridTile) => boolean,
  canStep: (from: GridTile, to: GridTile) => boolean = () => true,
  stepCost: (from: GridTile, to: GridTile) => number = () => 1,
  { onExhausted, onCovered, limit = Infinity, haste = 1 }: WalkSearch = {},
): GridTile[] | null {
  if (goals.length === 0) return null;
  const goalKeys = new Set(goals.map(tileKey));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const goal of goals) {
    minX = Math.min(minX, goal.x); maxX = Math.max(maxX, goal.x);
    minZ = Math.min(minZ, goal.z); maxZ = Math.max(maxZ, goal.z);
  }
  // Never more than the way to the nearest goal, and as quick for sixty goals as for one.
  const distance = (tile: GridTile) => {
    const dx = Math.max(minX - tile.x, 0, tile.x - maxX);
    const dz = Math.max(minZ - tile.z, 0, tile.z - maxZ);
    return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * haste;
  };
  interface Step { tile: GridTile; key: number; cost: number; score: number; from: Step | null }
  const open: Step[] = [];
  const push = (node: Step) => {
    open.push(node);
    let index = open.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (open[parent].score <= node.score) break;
      open[index] = open[parent];
      index = parent;
    }
    open[index] = node;
  };
  const pop = () => {
    const first = open[0];
    const last = open.pop()!;
    if (open.length) {
      let index = 0;
      while (index * 2 + 1 < open.length) {
        let child = index * 2 + 1;
        if (child + 1 < open.length && open[child + 1].score < open[child].score) child++;
        if (last.score <= open[child].score) break;
        open[index] = open[child];
        index = child;
      }
      open[index] = last;
    }
    return first;
  };
  const costs = new Map<number, number>();
  for (const start of starts) {
    const key = tileKey(start);
    if (costs.has(key) || !walkable(start)) continue;
    costs.set(key, 0);
    push({ tile: start, key, cost: 0, score: distance(start), from: null });
  }
  while (open.length) {
    const current = pop();
    if (current.cost !== costs.get(current.key)) continue;
    if (goalKeys.has(current.key)) {
      onCovered?.(costs.size);
      const path: GridTile[] = [];
      for (let step: Step | null = current; step; step = step.from) path.push(step.tile);
      return path.reverse();
    }
    if (costs.size > limit) break;
    const { x, z } = current.tile;
    for (const [dx, dz] of walkSteps) {
      const next = { x: x + dx, z: z + dz };
      const key = tileKey(next);
      const length = dx && dz ? Math.SQRT2 : 1;
      const known = costs.get(key);
      // No step is cheaper than its length, so most ground already covered needs no closer look.
      if (known !== undefined && current.cost + length >= known) continue;
      const weight = stepCost(current.tile, next);
      // The distance heuristic is admissible only when every edge costs at least its geometric distance.
      if (!Number.isFinite(weight) || weight < 1) throw new Error("Walk step costs must be finite and at least one.");
      const cost = current.cost + length * weight;
      if ((known !== undefined && cost >= known) || !walkable(next)
        || (dx && dz && (!walkable({ x: x + dx, z }) || !walkable({ x, z: z + dz }))) || !canStep(current.tile, next)) continue;
      costs.set(key, cost);
      push({ tile: next, key, cost, score: cost + distance(next), from: current });
    }
  }
  onCovered?.(costs.size);
  if (!open.length) onExhausted?.(costs.keys());
  return null;
}

function segmentIntersectsBounds(start: GridTile, end: GridTile, bounds: WalkBounds, radius: number): boolean {
  let enter = 0;
  let exit = 1;
  for (const [origin, direction, min, max] of [
    [start.x, end.x - start.x, bounds.minX - radius, bounds.maxX + radius],
    [start.z, end.z - start.z, bounds.minZ - radius, bounds.maxZ + radius],
  ]) {
    if (direction === 0) {
      if (origin < min || origin > max) return false;
    } else {
      const a = (min - origin) / direction;
      const b = (max - origin) / direction;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
    }
  }
  return enter <= exit;
}

export function walkSegmentClearOfBounds(start: GridTile, end: GridTile, radius: number, bounds: Iterable<WalkBounds>): boolean {
  for (const box of bounds) if (segmentIntersectsBounds(start, end, box, radius)) return false;
  return true;
}

export function walkSegmentClear(start: GridTile, end: GridTile, radius: number, walkable: (tile: GridTile) => boolean, tileSize = GRID_TILE_SIZE): boolean {
  const minX = Math.floor((Math.min(start.x, end.x) - radius) / tileSize);
  const maxX = Math.floor((Math.max(start.x, end.x) + radius) / tileSize);
  const minZ = Math.floor((Math.min(start.z, end.z) - radius) / tileSize);
  const maxZ = Math.floor((Math.max(start.z, end.z) + radius) / tileSize);
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      if (walkable({ x, z })) continue;
      if (segmentIntersectsBounds(start, end, {
        minX: x * tileSize, maxX: (x + 1) * tileSize,
        minZ: z * tileSize, maxZ: (z + 1) * tileSize,
      }, radius)) return false;
    }
  }
  return true;
}

/** A step of `distance` towards a target, turning aside from walls and trees in the straight way there. */
export function residentStep(start: GridTile, target: GridTile, distance: number, clear: (start: GridTile, end: GridTile) => boolean): GridTile {
  const length = Math.hypot(target.x - start.x, target.z - start.z);
  if (length === 0 || distance === 0) return start;
  const forward = { x: (target.x - start.x) / length, z: (target.z - start.z) / length };
  for (const side of [0, 1, 2, -1, -2]) {
    const scale = distance / Math.hypot(1, side);
    const end = { x: start.x + (forward.x - forward.z * side) * scale, z: start.z + (forward.z + forward.x * side) * scale };
    if (clear(start, end)) return end;
  }
  return start;
}

/** How far to the right of the middle of their way people walk, so that those coming the other way pass freely. */
export const walkingLane = 0.55;

/**
 * Where somebody at `position` heads for next on the way from one point to another: a little way
 * along it, `lane` to the right of the line between them, and on the line itself at the very end
 * if that is where they are going.
 */
export function laneAim(position: GridTile, from: GridTile, to: GridTile, lane: number, last: boolean, ahead = 1.5): { aim: GridTile; left: number } {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  if (length < 0.001) return { aim: to, left: 0 };
  const forward = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
  const along = (position.x - from.x) * forward.x + (position.z - from.z) * forward.z;
  const at = Math.min(length, Math.max(0, along + ahead));
  const side = last ? lane * Math.min(1, (length - at) / 1.5) : lane;
  return { aim: { x: from.x + forward.x * at - forward.z * side, z: from.z + forward.z * at + forward.x * side }, left: Math.max(0, length - along) };
}

export function footprintAt(x: number, z: number, sizeX: number, sizeZ: number): GridFootprint {
  if (!Number.isInteger(sizeX) || !Number.isInteger(sizeZ) || sizeX < 1 || sizeZ < 1) throw new Error("Footprints must cover whole tiles.");
  return {
    minX: Math.floor(x / GRID_TILE_SIZE) - Math.floor(sizeX / 2),
    minZ: Math.floor(z / GRID_TILE_SIZE) - Math.floor(sizeZ / 2),
    sizeX,
    sizeZ,
  };
}

export function footprintCenter(footprint: GridFootprint) {
  return {
    x: (footprint.minX + footprint.sizeX / 2) * GRID_TILE_SIZE,
    z: (footprint.minZ + footprint.sizeZ / 2) * GRID_TILE_SIZE,
  };
}

export function footprintsOverlap(a: GridFootprint, b: GridFootprint): boolean {
  return a.minX < b.minX + b.sizeX && a.minX + a.sizeX > b.minX
    && a.minZ < b.minZ + b.sizeZ && a.minZ + a.sizeZ > b.minZ;
}

/** Does `b` come within `gap` tiles of `a` (edges touching count as within one tile)? */
export function footprintsCrowd(a: GridFootprint, b: GridFootprint, gap: number): boolean {
  return footprintsOverlap({ minX: a.minX - gap, minZ: a.minZ - gap, sizeX: a.sizeX + gap * 2, sizeZ: a.sizeZ + gap * 2 }, b);
}

export function footprintIntersectsCircle(footprint: GridFootprint, x: number, z: number, radius: number): boolean {
  const minX = footprint.minX * GRID_TILE_SIZE;
  const minZ = footprint.minZ * GRID_TILE_SIZE;
  const maxX = (footprint.minX + footprint.sizeX) * GRID_TILE_SIZE;
  const maxZ = (footprint.minZ + footprint.sizeZ) * GRID_TILE_SIZE;
  const nearestX = Math.max(minX, Math.min(x, maxX));
  const nearestZ = Math.max(minZ, Math.min(z, maxZ));
  return Math.hypot(x - nearestX, z - nearestZ) < radius;
}
