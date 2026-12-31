import type { WalkBounds } from "./grid";

const cellKey = (x: number, z: number) => x * 2 ** 26 + z;

/** Broad-phase candidates only; callers still perform exact collision checks. */
export class SpatialIndex<T> {
  private readonly cellSize: number;
  private readonly cells = new Map<number, Set<T>>();
  private readonly ranges = new Map<T, WalkBounds>();

  constructor(cellSize: number) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) throw new Error("Spatial cells must have a positive finite size.");
    this.cellSize = cellSize;
  }

  clear() {
    this.cells.clear();
    this.ranges.clear();
  }

  set(item: T, bounds: WalkBounds) {
    const range = this.cellRange(bounds);
    const previous = this.ranges.get(item);
    if (previous && previous.minX === range.minX && previous.maxX === range.maxX
      && previous.minZ === range.minZ && previous.maxZ === range.maxZ) return;
    this.delete(item);
    this.ranges.set(item, range);
    for (let x = range.minX; x <= range.maxX; x++) {
      for (let z = range.minZ; z <= range.maxZ; z++) {
        const key = cellKey(x, z);
        let cell = this.cells.get(key);
        if (!cell) { cell = new Set(); this.cells.set(key, cell); }
        cell.add(item);
      }
    }
  }

  delete(item: T) {
    const range = this.ranges.get(item);
    if (!range) return;
    for (let x = range.minX; x <= range.maxX; x++) {
      for (let z = range.minZ; z <= range.maxZ; z++) {
        const key = cellKey(x, z);
        const cell = this.cells.get(key)!;
        cell.delete(item);
        if (!cell.size) this.cells.delete(key);
      }
    }
    this.ranges.delete(item);
  }

  get size() {
    return this.ranges.size;
  }

  /** Goes over the items around a point; an item spanning several cells may come up more than once. */
  visit(x: number, z: number, radius: number, see: (item: T) => void) {
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minZ = Math.floor((z - radius) / this.cellSize);
    const maxZ = Math.floor((z + radius) / this.cellSize);
    for (let cx = Math.floor((x - radius) / this.cellSize); cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) this.cells.get(cellKey(cx, cz))?.forEach(see);
    }
  }

  query(bounds: WalkBounds): Set<T> {
    const range = this.cellRange(bounds);
    if ((range.maxX - range.minX + 1) * (range.maxZ - range.minZ + 1) > this.ranges.size) {
      return new Set(this.ranges.keys());
    }
    const result = new Set<T>();
    for (let x = range.minX; x <= range.maxX; x++) {
      for (let z = range.minZ; z <= range.maxZ; z++) {
        const cell = this.cells.get(cellKey(x, z));
        if (cell) for (const item of cell) result.add(item);
      }
    }
    return result;
  }

  private cellRange(bounds: WalkBounds): WalkBounds {
    if (!Number.isFinite(bounds.minX) || !Number.isFinite(bounds.maxX)
      || !Number.isFinite(bounds.minZ) || !Number.isFinite(bounds.maxZ)
      || bounds.minX > bounds.maxX || bounds.minZ > bounds.maxZ) throw new Error("Invalid spatial bounds.");
    return {
      minX: Math.floor(bounds.minX / this.cellSize), maxX: Math.floor(bounds.maxX / this.cellSize),
      minZ: Math.floor(bounds.minZ / this.cellSize), maxZ: Math.floor(bounds.maxZ / this.cellSize),
    };
  }
}
