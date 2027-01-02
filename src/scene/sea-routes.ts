/**
 * Sea lanes for freighters. The sea around the island is charted on a coarse grid: a cell
 * is open when the water is deep across the ship's beam. Ships find their way from the
 * open sea beyond the map edge to a dock (and back out) by the shortest open-water route,
 * then the route is straightened wherever the ship has a clear line, so hulls never cross
 * peninsulas or cut through headlands.
 */

export interface SeaPoint { x: number; z: number }

export interface SeaChart {
  readonly cell: number;
  readonly min: number;
  readonly cols: number;
  /** What is known of each cell so far: 0 nothing yet, 1 open, 2 shut. */
  readonly charted: Uint8Array;
  readonly isOpen: (col: number, row: number) => boolean;
  readonly isWater: (x: number, z: number) => boolean;
  /** How far either side of the lane must be water. */
  readonly clearance: number;
}

/**
 * Charts open water over the square ±`extent` with `cell`-sized cells; a cell is open when
 * its centre and a ring `clearance` away are all water. Each is sounded when first asked about.
 */
export function chartSea(isWater: (x: number, z: number) => boolean, extent: number, cell = 8, clearance = 7): SeaChart {
  const cols = Math.ceil((extent * 2) / cell);
  const min = -cols * cell / 2;
  const charted = new Uint8Array(cols * cols);
  const ring = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * clearance, Math.sin(i * Math.PI / 4) * clearance]);
  const isOpen = (col: number, row: number) => {
    const x = min + (col + 0.5) * cell;
    const z = min + (row + 0.5) * cell;
    return isWater(x, z) && ring.every(([dx, dz]) => isWater(x + dx, z + dz));
  };
  return { cell, min, cols, charted, isOpen, isWater, clearance };
}

const cellOf = (chart: SeaChart, point: SeaPoint) => [
  Math.floor((point.x - chart.min) / chart.cell), Math.floor((point.z - chart.min) / chart.cell),
] as const;
const centre = (chart: SeaChart, col: number, row: number): SeaPoint => ({ x: chart.min + (col + 0.5) * chart.cell, z: chart.min + (row + 0.5) * chart.cell });
const inside = (chart: SeaChart, col: number, row: number) => col >= 0 && row >= 0 && col < chart.cols && row < chart.cols;
function openAt(chart: SeaChart, col: number, row: number): boolean {
  if (!inside(chart, col, row)) return false;
  const cell = row * chart.cols + col;
  return (chart.charted[cell] ||= chart.isOpen(col, row) ? 1 : 2) === 1;
}

/**
 * Whether a ship can sail straight from `a` to `b`: through open cells, with water a full
 * clearance either side of the line (the smoothed course may swing a little wide).
 */
export function clearLine(chart: SeaChart, a: SeaPoint, b: SeaPoint): boolean {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(length / (chart.cell / 3)));
  const nx = length ? -(b.z - a.z) / length * chart.clearance * 1.5 : 0;
  const nz = length ? (b.x - a.x) / length * chart.clearance * 1.5 : 0;
  for (let i = 0; i <= steps; i++) {
    const x = a.x + (b.x - a.x) * i / steps;
    const z = a.z + (b.z - a.z) * i / steps;
    const [col, row] = cellOf(chart, { x, z });
    if (!openAt(chart, col, row) || !chart.isWater(x + nx, z + nz) || !chart.isWater(x - nx, z - nz)) return false;
  }
  return true;
}

/** Whether there is water (any depth fit to sail, no clearance) all along `a`–`b`; for the last stretch by the dock. */
export function wetLine(chart: SeaChart, a: SeaPoint, b: SeaPoint, step = 2): boolean {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(length / step));
  for (let i = 0; i <= steps; i++) if (!chart.isWater(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps)) return false;
  return true;
}

/**
 * Whether a hull `halfWidth` wide fits all along `a`–`b`, reaching `extend` beyond each
 * end (half the ship's length), so nothing of the ship touches land on a straight run.
 */
export function corridor(isWater: (x: number, z: number) => boolean, a: SeaPoint, b: SeaPoint, halfWidth: number, extend: number, step = 1.5): boolean {
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / length;
  const uz = (b.z - a.z) / length;
  const steps = Math.max(1, Math.ceil((length + extend * 2) / step));
  for (let i = 0; i <= steps; i++) {
    const t = -extend + (length + extend * 2) * i / steps;
    const x = a.x + ux * t;
    const z = a.z + uz * t;
    for (const side of [-halfWidth, -halfWidth / 2, 0, halfWidth / 2, halfWidth]) {
      if (!isWater(x - uz * side, z + ux * side)) return false;
    }
  }
  return true;
}

/**
 * The shortest open-water route from `from` out to the edge of the chart (the open sea),
 * straightened, starting at `from`. Null when `from` is shut in by land.
 */
export function routeToOpenSea(chart: SeaChart, from: SeaPoint): SeaPoint[] | null {
  // Join the chart at the nearest open cell the ship can reach over water.
  const [fc, fr] = cellOf(chart, from);
  let start = -1;
  let best = Infinity;
  for (let dr = -6; dr <= 6; dr++) {
    for (let dc = -6; dc <= 6; dc++) {
      const col = fc + dc;
      const row = fr + dr;
      if (!openAt(chart, col, row)) continue;
      const point = centre(chart, col, row);
      const distance = Math.hypot(point.x - from.x, point.z - from.z);
      if (distance < best && wetLine(chart, from, point)) { best = distance; start = row * chart.cols + col; }
    }
  }
  if (start < 0) return null;
  const cols = chart.cols;
  const cost = new Float64Array(cols * cols).fill(Infinity);
  const previous = new Int32Array(cols * cols).fill(-1);
  cost[start] = 0;
  // A small binary heap keeps Dijkstra quick on a few tens of thousands of cells.
  const heap: number[] = [start];
  const push = (cell: number) => {
    heap.push(cell);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (cost[heap[parent]] <= cost[heap[i]]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && cost[heap[left]] < cost[heap[smallest]]) smallest = left;
        if (right < heap.length && cost[heap[right]] < cost[heap[smallest]]) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  const done = new Uint8Array(cols * cols);
  let goal = -1;
  while (heap.length) {
    const cell = pop();
    if (done[cell]) continue;
    done[cell] = 1;
    const col = cell % cols;
    const row = Math.floor(cell / cols);
    if (col === 0 || row === 0 || col === cols - 1 || row === cols - 1) { goal = cell; break; }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dc && !dr) continue;
        const nc = col + dc;
        const nr = row + dr;
        // No squeezing diagonally between two land cells.
        if (!openAt(chart, nc, nr) || (dc && dr && (!openAt(chart, col + dc, row) || !openAt(chart, col, row + dr)))) continue;
        const next = nr * cols + nc;
        const step = cost[cell] + (dc && dr ? Math.SQRT2 : 1);
        if (step < cost[next]) { cost[next] = step; previous[next] = cell; push(next); }
      }
    }
  }
  if (goal < 0) return null;
  const cells: SeaPoint[] = [];
  for (let cell = goal; cell >= 0; cell = previous[cell]) cells.push(centre(chart, cell % cols, Math.floor(cell / cols)));
  cells.reverse();
  // Carry the last leg straight on beyond the edge so the ship appears out of open sea.
  const end = cells[cells.length - 1];
  const middle = chart.min + chart.cols * chart.cell / 2;
  const away = Math.hypot(end.x - middle, end.z - middle) || 1;
  cells.push({ x: end.x + (end.x - middle) / away * chart.cell * 4, z: end.z + (end.z - middle) / away * chart.cell * 4 });
  return straighten(chart, [from, ...cells]);
}

/** Drops waypoints wherever the ship can see further along the route over open water. */
function straighten(chart: SeaChart, points: SeaPoint[]): SeaPoint[] {
  const result = [points[0]];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let next = anchor + 1;
    for (let candidate = points.length - 1; candidate > anchor + 1; candidate--) {
      if (anchor === 0 ? wetLine(chart, points[0], points[candidate]) && clearLine(chart, points[1], points[candidate]) : clearLine(chart, points[anchor], points[candidate])) {
        next = candidate;
        break;
      }
    }
    result.push(points[next]);
    anchor = next;
  }
  return result;
}
