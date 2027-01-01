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

export function avoidResidents(start: GridTile, end: GridTile, others: GridTile[], separation: number): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared === 0) return 1;
  let fraction = 1;
  for (const other of others) {
    const ox = start.x - other.x;
    const oz = start.z - other.z;
    const projection = ox * dx + oz * dz;
    const clearance = ox * ox + oz * oz - separation * separation;
    if (clearance <= 0) {
      if (projection < 0) fraction = 0;
      continue;
    }
    const discriminant = projection * projection - distanceSquared * clearance;
    if (projection >= 0 || discriminant <= 0) continue;
    const hit = (-projection - Math.sqrt(discriminant)) / distanceSquared;
    if (hit >= 0 && hit <= fraction) fraction = Math.max(0, hit - 0.001 / Math.sqrt(distanceSquared));
  }
  return fraction;
}

/** How much room people like to keep between them where there is space. */
export const personalSpace = 1.3;

/** How far off somebody can be and still turn a walker aside in `residentStep`: up to 5 ahead and 2 to the side. */
export const sidestepReach = Math.hypot(5, 2);

export function residentStep(
  start: GridTile, target: GridTile, distance: number, others: GridTile[],
  clear: (start: GridTile, end: GridTile) => boolean,
  space = personalSpace,
): GridTile {
  const dx = target.x - start.x;
  const dz = target.z - start.z;
  const length = Math.hypot(dx, dz);
  if (length === 0 || distance === 0) return start;
  const forward = { x: dx / length, z: dz / length };
  const right = { x: forward.z, z: -forward.x };
  let bias = 0;
  for (const other of others) {
    const ox = other.x - start.x;
    const oz = other.z - start.z;
    const ahead = ox * forward.x + oz * forward.z;
    const side = Math.abs(ox * right.x + oz * right.z);
    if (ahead > 0 && ahead < 5 && side < 2) {
      bias = Math.max(bias, 2 * (1 - ahead / 5) * (1 - side / 2));
    }
  }
  const options = bias > 0 ? [bias, 1.5, 3, 0, -0.75, -1.5, -3] : [0, 1, 2, -1, -2];
  let best = start;
  let bestDistance = 0;
  for (const side of options) {
    const vx = forward.x + right.x * side;
    const vz = forward.z + right.z * side;
    const magnitude = Math.hypot(vx, vz);
    const end = { x: start.x + vx / magnitude * distance, z: start.z + vz / magnitude * distance };
    const fraction = avoidResidents(start, end, others, space);
    const safe = { x: start.x + (end.x - start.x) * fraction, z: start.z + (end.z - start.z) * fraction };
    if (!clear(start, safe)) continue;
    if (fraction >= 0.999) return safe;
    if (fraction > bestDistance) {
      best = safe;
      bestDistance = fraction;
    }
  }
  return best;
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
