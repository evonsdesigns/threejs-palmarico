import { GRID_TILE_SIZE, type GridFootprint, type Rotation } from "./grid";
import { generateVeins, veinDensity, type OreVein } from "./ore-veins";
import { arrayValue, enumValue, invalidSave, numberValue, objectValue, optional } from "./save-validation";

export interface TerrainSave {
  size: number;
  heights: number[];
  types: number[];
  locked: number[];
  /** Scattered ore veins; older saves have none. */
  veins?: OreVein[];
}

export function parseTerrainSave(value: unknown): TerrainSave {
  const save = objectValue({
    size: numberValue(2, 512, true), heights: arrayValue(numberValue(-1000, 1000), 263169),
    types: arrayValue(numberValue(0, 5, true), 262144),
    locked: arrayValue(numberValue(0, 2, true), 263169),
    veins: optional(arrayValue(objectValue({
      x: numberValue(-256, 256), z: numberValue(-256, 256), radius: numberValue(0.5, 8),
      resource: enumValue(["gold", "iron", "bauxite"] as const), richness: numberValue(0, 1),
    }), 1000)),
  })(value, "terrain");
  if (save.size % 2 || save.heights.length !== (save.size + 1) ** 2
    || save.locked.length !== save.heights.length || save.types.length !== save.size ** 2) {
    invalidSave("terrain", "dimensions do not match the tile arrays");
  }
  return save;
}

/**
 * Tropico-style land: a height at every tile corner plus one terrain type per tile.
 * Tile (tx, tz) covers world x ∈ [tx·4, (tx+1)·4) and z ∈ [tz·4, (tz+1)·4); tiles run
 * from -half to half-1 on both axes. Each tile is rendered as two triangles split along
 * its (0,0)–(1,1) diagonal, and `heightAt` interpolates the same way.
 */
/** Unit vector of a building's front (+z at rotation 0) after quarter turns. */
export function frontDirection(rotation: Rotation): [number, number] {
  return [[0, 1], [1, 0], [0, -1], [-1, 0]][rotation] as [number, number];
}

export const terrainTypes = ["water", "sand", "grass", "jungle", "dirt", "rock"] as const;
export type TerrainType = typeof terrainTypes[number];

/** Highest corner-to-corner rise construction workers will grade inside one footprint. */
export const MAX_GRADE = 3;

/** Island relief chosen at setup: gentle lowlands, the default rolling island, or high ranges. */
export const terrainStyles = ["flat", "gentle", "rolling", "hilly", "mountainous"] as const;
export type TerrainStyle = typeof terrainStyles[number];
/** Scattered ore veins chosen at setup. */
export const mineralRichnesses = ["barren", "scarce", "normal", "rich", "abundant"] as const;
export type MineralRichness = typeof mineralRichnesses[number];

/** Island outlines: the classic round island, a long one, a crescent around a bay, twin lobes joined by a neck, or a ragged coast. */
export const islandShapes = ["round", "long", "crescent", "twin", "jagged"] as const;
export type IslandShape = typeof islandShapes[number];

/** The shape a seed gives when the setup asks for a varied island. */
export function shapeForSeed(seed: number): IslandShape {
  return islandShapes[Math.floor(mulberry32(seed ^ 0x5a17e5)() * islandShapes.length)];
}

export interface TerrainOptions {
  style?: TerrainStyle;
  minerals?: MineralRichness;
  shape?: IslandShape;
  /** Jungle cover, 1 bare to 5 overgrown. */
  vegetation?: number;
  /** How much of the map the sea takes, 1 little to 5 much. */
  water?: number;
}
/** The middle of the vegetation and water scales: the island as it always was. */
export const usualCover = 3;

/**
 * Distance from the coast in island radii (land below about 1) for each shape, in the
 * shape's own rotated frame (p along its axis), plus where its mountains rise so they
 * stay on land. Round keeps the original formula and landmark positions exactly.
 */
function shapeDistance(shape: IslandShape, p: number, q: number): number {
  switch (shape) {
    case "long": return Math.hypot(p / 1.12, q / 0.58);
    case "crescent": {
      const band = Math.abs(Math.hypot(p, q) - 0.6) / 0.34;
      const opening = smoothstep(1.0, 0.25, Math.abs(Math.atan2(q, p))) * 1.3;
      return band + opening;
    }
    case "twin": return Math.min(Math.hypot(p - 0.47, q) / 0.56, Math.hypot(p + 0.47, q * 1.1) / 0.5);
    default: return Math.hypot(p, q * 1.05);
  }
}

/** A tapering capsule in island radii, from (ax, az) at full `width` to (bx, bz) at `tip` × width. */
interface Capsule { ax: number; az: number; bx: number; bz: number; width: number; tip: number }

/** Distance from a capsule's spine in multiples of its local width: below 1 is inside. */
function armDistance(arm: Capsule, u: number, v: number): number {
  const dx = arm.bx - arm.ax;
  const dz = arm.bz - arm.az;
  const t = Math.max(0, Math.min(1, ((u - arm.ax) * dx + (v - arm.az) * dz) / (dx * dx + dz * dz)));
  const width = arm.width * (1 - (1 - arm.tip) * t);
  return Math.hypot(u - arm.ax - dx * t, v - arm.az - dz * t) / width;
}

function smoothMin(a: number, b: number, k: number) {
  const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

function smoothMax(a: number, b: number, k: number) {
  return -smoothMin(-a, -b, k);
}

/**
 * Seeded peninsulas reaching out to sea and inlets biting into the land, placed on the
 * outermost coast along random bearings. Inlets keep clear of the mountains so mines
 * and the massif stay on land; everything stays inside the map.
 */
function coastFeatures(seed: number, outline: (x: number, z: number) => number, radius: number, mountains: [number, number][], extraInlets = 0) {
  const random = mulberry32(seed ^ 0x3c0a57);
  const coastAlong = (angle: number) => {
    // March outward and keep the last point that is still land.
    let coast = -1;
    for (let r = 0.05; r <= 1.25; r += 0.025) if (outline(Math.cos(angle) * r * radius, Math.sin(angle) * r * radius) < 1) coast = r;
    return coast;
  };
  const limit = 1.1;
  const peninsulas: Capsule[] = [];
  const inlets: Capsule[] = [];
  const used: number[] = [];
  const clearOf = (angle: number) => used.every((other) => Math.abs(Math.atan2(Math.sin(angle - other), Math.cos(angle - other))) > 0.55);
  const peninsulaCount = 1 + Math.floor(random() * 3);
  const inletCount = Math.max(0, 2 + Math.floor(random() * 3) + extraInlets);
  for (let attempt = 0; attempt < 24 && peninsulas.length < peninsulaCount; attempt++) {
    const angle = random() * Math.PI * 2;
    const coast = coastAlong(angle);
    if (coast < 0.4 || !clearOf(angle)) continue;
    // Peninsulas bend a little as they reach out.
    const reach = Math.min(limit, coast + 0.18 + random() * 0.24);
    const bend = (random() - 0.5) * 0.5;
    const start = coast - 0.18;
    peninsulas.push({
      ax: Math.cos(angle) * start, az: Math.sin(angle) * start,
      bx: Math.cos(angle + bend * 0.4) * reach, bz: Math.sin(angle + bend * 0.4) * reach,
      width: 0.1 + random() * 0.08, tip: 0.35 + random() * 0.3,
    });
    used.push(angle);
  }
  for (let attempt = 0; attempt < 32 && inlets.length < inletCount; attempt++) {
    const angle = random() * Math.PI * 2;
    const coast = coastAlong(angle);
    if (coast < 0.55 || !clearOf(angle)) continue;
    const depth = 0.22 + random() * 0.25;
    const head = coast - depth;
    const hx = Math.cos(angle + (random() - 0.5) * 0.3) * head;
    const hz = Math.sin(angle + (random() - 0.5) * 0.3) * head;
    if (outline(hx * radius, hz * radius) > 0.8) continue;
    if (mountains.some(([x, z]) => Math.hypot(x / radius - hx, z / radius - hz) < 0.34 || Math.hypot(x / radius - Math.cos(angle) * (coast - depth / 2), z / radius - Math.sin(angle) * (coast - depth / 2)) < 0.3)) continue;
    const mouth = coast + 0.1;
    inlets.push({ ax: Math.cos(angle) * mouth, az: Math.sin(angle) * mouth, bx: hx, bz: hz, width: 0.07 + random() * 0.06, tip: 0.3 + random() * 0.3 });
    used.push(angle);
  }
  return { peninsulas, inlets };
}

/** Mountain centres in the shape's frame, as fractions of the island radius. */
const shapeLandmarks: Record<Exclude<IslandShape, "round">, { massif: [number, number]; ridge: [number, number]; range: [number, number] }> = {
  long: { massif: [0.62, 0.05], ridge: [-0.7, -0.08], range: [-0.15, 0.2] },
  crescent: { massif: [-0.6, 0], ridge: [Math.cos(2.1) * 0.6, Math.sin(2.1) * 0.6], range: [Math.cos(-2.1) * 0.6, Math.sin(-2.1) * 0.6] },
  twin: { massif: [0.5, 0.05], ridge: [-0.5, -0.05], range: [0.62, -0.28] },
  jagged: { massif: [-0.58, -0.52], ridge: [0.62, -0.58], range: [0.5, 0.55] },
};

/** Hill height, massif height and an extra south-eastern range for each style (Palmarico estimates). */
const reliefs: Record<TerrainStyle, { hills: number; massif: number; extraRange: number }> = {
  flat: { hills: 0.45, massif: 0.35, extraRange: 0 },
  gentle: { hills: 0.7, massif: 0.7, extraRange: 0 },
  rolling: { hills: 1, massif: 1, extraRange: 0 },
  hilly: { hills: 1.3, massif: 1.15, extraRange: 0 },
  mountainous: { hills: 1.6, massif: 1.3, extraRange: 1 },
};
export const mineralVeinDensity: Record<MineralRichness, number> = { barren: 0.7, scarce: 1.75, normal: veinDensity, rich: 7, abundant: 10 };
/** Corners lower than this are sea or wet shoreline. */
export const DRY_HEIGHT = 0.6;
const GRADE_SKIRT = 2;
/** The most a road tile may climb from corner to corner. */
const MAX_ROAD_CLIMB = 4;
/** Mining never digs below this, nor leaves a taller step between corners. */
const SCAR_FLOOR = 1.6;
const SCAR_STEP = 3.4;

export interface TerrainSite {
  height: number;
  error: string | null;
}

export interface CornerBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNoise(seed: number) {
  const random = mulberry32(seed);
  const permutation = Array.from({ length: 256 }, (_, index) => index);
  for (let index = 255; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [permutation[index], permutation[swap]] = [permutation[swap], permutation[index]];
  }
  const table = [...permutation, ...permutation];
  const gradient = (hash: number, x: number, y: number) => {
    const angle = (hash / 256) * Math.PI * 2;
    return Math.cos(angle) * x + Math.sin(angle) * y;
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const a = table[(xi & 255) + table[yi & 255]];
    const b = table[((xi + 1) & 255) + table[yi & 255]];
    const c = table[(xi & 255) + table[(yi + 1) & 255]];
    const d = table[((xi + 1) & 255) + table[(yi + 1) & 255]];
    const u = fade(xf);
    const v = fade(yf);
    const top = gradient(a, xf, yf) + (gradient(b, xf - 1, yf) - gradient(a, xf, yf)) * u;
    const bottom = gradient(c, xf, yf - 1) + (gradient(d, xf - 1, yf - 1) - gradient(c, xf, yf - 1)) * u;
    return top + (bottom - top) * v;
  };
  return (x: number, y: number, octaves = 1) => {
    let total = 0;
    let amplitude = 1;
    let frequency = 1;
    let range = 0;
    for (let octave = 0; octave < octaves; octave++) {
      total += noise(x * frequency, y * frequency) * amplitude;
      range += amplitude;
      amplitude *= 0.5;
      frequency *= 2;
    }
    return total / range;
  };
}

export const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export class Terrain {
  /** Tiles per side. */
  readonly size: number;
  readonly half: number;
  readonly heights: Float32Array;
  readonly types: Uint8Array;
  /** 0 free, 1 held by a tree (skirts leave it alone), 2 part of a graded building pad. */
  private readonly locked: Uint8Array;
  /** Small ore veins on open land, in tile coordinates. */
  veins: OreVein[] = [];
  private readonly listeners = new Set<(bounds: CornerBounds) => void>();

  constructor(size: number) {
    if (!Number.isInteger(size) || size < 2 || size % 2) throw new Error("Terrain size must be an even number of tiles.");
    this.size = size;
    this.half = size / 2;
    this.heights = new Float32Array((size + 1) * (size + 1));
    this.types = new Uint8Array(size * size);
    this.locked = new Uint8Array((size + 1) * (size + 1));
  }

  createSave(): TerrainSave {
    return { size: this.size, heights: Array.from(this.heights), types: Array.from(this.types), locked: Array.from(this.locked), veins: this.veins.map((vein) => ({ ...vein })) };
  }

  restoreSave(value: unknown) {
    const save = parseTerrainSave(value);
    if (save.size !== this.size) throw new Error("This save has a different island size.");
    this.heights.set(save.heights);
    this.types.set(save.types);
    this.locked.set(save.locked);
    this.veins = (save.veins ?? []).map((vein) => ({ ...vein }));
    this.listeners.forEach((listener) => listener({ minX: -this.half, maxX: this.half, minZ: -this.half, maxZ: this.half }));
  }

  /**
   * A deterministic island: sandy rim, rolling interior, jungle patches and a rocky
   * north-western massif. Features scale with the island size; `style` flattens the
   * relief or raises it with a third range in the south-east, and `minerals` sets how
   * many ore veins are scattered over open land, `vegetation` how far the jungle spreads and
   * `water` how deep the sea cuts in.
   */
  static generate(seed = 1959, size = 256, options: TerrainOptions = {}): Terrain {
    const terrain = new Terrain(size);
    const noise = createNoise(seed);
    const flooding = (options.water ?? usualCover) - usualCover;
    const overgrowth = ((options.vegetation ?? usualCover) - usualCover) * 0.11;
    const radius = size * 0.39 * (1 - flooding * 0.045);
    const relief = reliefs[options.style ?? "rolling"];
    const shape = options.shape ?? "round";
    // Non-round shapes point a seeded way so two long islands are not alike.
    const angle = mulberry32(seed ^ 0x0a17e)() * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toTiles = ([p, q]: [number, number]) => [(p * cos - q * sin) * radius, (p * sin + q * cos) * radius];
    // Landmarks were laid out on a 256-tile island; they keep their place on other sizes.
    const s = size / 256;
    const marks = shape === "round" ? null : shapeLandmarks[shape];
    const [mx, mz] = marks ? toTiles(marks.massif) : [-58 * s, -52 * s];
    const [rx, rz] = marks ? toTiles(marks.ridge) : [62 * s, -58 * s];
    const [gx, gz] = marks ? toTiles(marks.range) : [50 * s, 55 * s];
    // The outline before peninsulas and inlets: the shape, bent by a slow warp so no lobe is
    // a true circle, with a noisy coast and smaller coves cut into it.
    const warp = (x: number, z: number): [number, number] => [
      x + noise(x * 0.011 / s + 41.7, z * 0.011 / s - 9.2, 2) * radius * 0.16,
      z + noise(x * 0.011 / s - 23.5, z * 0.011 / s + 17.9, 2) * radius * 0.16,
    ];
    const outline = (x: number, z: number) => {
      const [wx, wz] = warp(x, z);
      const coast = noise(wx * 0.025 / s + 11.3, wz * 0.025 / s - 4.7, 3) * 0.16;
      const coves = noise(wx * 0.07 / s - 7.7, wz * 0.07 / s + 3.3, 2) * 0.06;
      const u = wx / radius;
      const v = wz / radius;
      const ragged = shape === "jagged" ? noise(wx * 0.06 / s + 2.2, wz * 0.06 / s - 6.1, 3) * 0.28 : 0;
      const base = shape === "round" ? Math.hypot(u, v * 1.12) : shapeDistance(shape, u * cos + v * sin, -u * sin + v * cos);
      return base + coast + coves + ragged;
    };
    const features = coastFeatures(seed, outline, radius, [[mx, mz], [rx, rz], [gx, gz]], flooding);
    const distance = (x: number, z: number) => {
      let d = outline(x, z);
      const u = x / radius;
      const v = z / radius;
      // Wobble the arms so peninsulas and inlets have ragged sides, not straight capsule edges.
      const wu = u + noise(x * 0.04 / s + 5.1, z * 0.04 / s - 2.6, 2) * 0.07;
      const wv = v + noise(x * 0.04 / s - 8.4, z * 0.04 / s + 6.3, 2) * 0.07;
      for (const arm of features.peninsulas) d = smoothMin(d, armDistance(arm, wu, wv) + noise(x * 0.09 / s + arm.ax * 9, z * 0.09 / s, 2) * 0.22, 0.18);
      for (const inlet of features.inlets) d = smoothMax(d, 1 + 0.6 * (1 - armDistance(inlet, wu, wv)) + noise(x * 0.09 / s - 3.3, z * 0.09 / s + inlet.az * 7, 2) * 0.15, 0.08);
      return d;
    };
    for (let cz = -terrain.half; cz <= terrain.half; cz++) {
      for (let cx = -terrain.half; cx <= terrain.half; cx++) {
        const r = distance(cx, cz);
        const land = smoothstep(1.02, 0.95, r);
        const rise = 1.7 + 2.2 * smoothstep(0.95, 0.45, r);
        const hills = noise(cx * 0.045, cz * 0.045, 3) * 2.4 * relief.hills * smoothstep(0.95, 0.6, r);
        // Ridged noise gives the volcanic massif gullies and crags instead of a smooth dome.
        const crags = 1 - Math.abs(noise(cx * 0.07 + 3.1, cz * 0.07, 3));
        const massif = Math.exp(-((cx - mx) ** 2 + (cz - mz) ** 2) / ((18 * s) ** 2)) * (20 + 22 * crags * crags) * relief.massif;
        const ridge = Math.exp(-((cx - rx) ** 2 + (cz - rz) ** 2) / ((13 * s) ** 2)) * (8 + 8 * crags) * relief.massif;
        const range = relief.extraRange ? Math.exp(-((cx - gx) ** 2 + (cz - gz) ** 2) / ((15 * s) ** 2)) * (14 + 16 * crags * crags) : 0;
        const seaFloor = -4 - 2.5 * smoothstep(1.02, 1.4, r);
        terrain.heights[terrain.cornerIndex(cx, cz)] = seaFloor + (rise + Math.max(0, hills) * 0.8 + hills * 0.2 + massif + ridge + range - seaFloor) * land;
      }
    }
    for (let tz = -terrain.half; tz < terrain.half; tz++) {
      for (let tx = -terrain.half; tx < terrain.half; tx++) {
        const corners = terrain.tileCorners(tx, tz);
        const low = Math.min(...corners);
        const high = Math.max(...corners);
        const average = corners.reduce((sum, height) => sum + height, 0) / 4;
        const rim = distance(tx + 0.5, tz + 0.5);
        let type: TerrainType = "grass";
        if (average < 0) type = "water";
        else if (low < DRY_HEIGHT + 0.9 || rim > 0.93 + noise(tx * 0.2, tz * 0.2) * 0.02) type = "sand";
        else if (high - low > 2.4 || average > 22 + noise(tx * 0.3, tz * 0.3) * 4) type = "rock";
        else if (noise(tx * 0.06 - 7.7, tz * 0.06 + 2.9, 2) > 0.12 - overgrowth - Math.min(average, 8) * 0.025) type = "jungle";
        else if (noise(tx * 0.15 + 5.1, tz * 0.15 + 8.3) > 0.42) type = "dirt";
        terrain.types[terrain.tileIndex(tx, tz)] = terrainTypes.indexOf(type);
      }
    }
    terrain.scatterVeins(seed, options.minerals);
    return terrain;
  }

  /** Scatters ore veins over the land, the same way for the same seed. */
  scatterVeins(seed: number, minerals: MineralRichness = "normal") {
    this.veins = generateVeins(mulberry32(seed ^ 0x5eed0a3), this.size, (tx, tz) => this.tileType(tx, tz),
      (tx, tz) => this.tileCorners(tx, tz).reduce((sum, height) => sum + height, 0) / 4, mineralVeinDensity[minerals]);
  }

  get worldSize() {
    return this.size * GRID_TILE_SIZE;
  }

  cornerIndex(cx: number, cz: number) {
    return (cz + this.half) * (this.size + 1) + cx + this.half;
  }

  tileIndex(tx: number, tz: number) {
    return (tz + this.half) * this.size + tx + this.half;
  }

  containsTile(tx: number, tz: number) {
    return tx >= -this.half && tx < this.half && tz >= -this.half && tz < this.half;
  }

  cornerHeight(cx: number, cz: number) {
    return this.heights[this.cornerIndex(cx, cz)];
  }

  /** Is this corner held in place by a building? */
  onPad(cx: number, cz: number) {
    return this.locked[this.cornerIndex(cx, cz)] === 2;
  }

  /** Which way the ground faces at a corner: the mean of the triangles that meet there. */
  slopeAt(cx: number, cz: number): { x: number; y: number; z: number } {
    let x = 0;
    let y = 0;
    let z = 0;
    const add = (dx: number, dz: number) => { x -= dx; y += GRID_TILE_SIZE; z -= dz; };
    for (let dz = -1; dz <= 0; dz++) {
      for (let dx = -1; dx <= 0; dx++) {
        if (!this.containsTile(cx + dx, cz + dz)) continue;
        const [h00, h10, h01, h11] = this.tileCorners(cx + dx, cz + dz);
        // The two triangles of a tile share its (0,0)–(1,1) diagonal.
        if (dx === dz || dx < dz) add(h10 - h00, h11 - h10);
        if (dx === dz || dx > dz) add(h11 - h01, h01 - h00);
      }
    }
    const length = Math.hypot(x, y, z);
    return { x: x / length, y: y / length, z: z / length };
  }

  tileCorners(tx: number, tz: number): [number, number, number, number] {
    return [this.cornerHeight(tx, tz), this.cornerHeight(tx + 1, tz), this.cornerHeight(tx, tz + 1), this.cornerHeight(tx + 1, tz + 1)];
  }

  tileType(tx: number, tz: number): TerrainType | null {
    return this.containsTile(tx, tz) ? terrainTypes[this.types[this.tileIndex(tx, tz)]] : null;
  }

  setTileType(tx: number, tz: number, type: TerrainType) {
    this.types[this.tileIndex(tx, tz)] = terrainTypes.indexOf(type);
  }

  /** Ground height at a world position, or null beyond the map edge. */
  heightAt(x: number, z: number): number | null {
    const gx = x / GRID_TILE_SIZE;
    const gz = z / GRID_TILE_SIZE;
    if (gx < -this.half || gx > this.half || gz < -this.half || gz > this.half) return null;
    const tx = Math.min(Math.floor(gx), this.half - 1);
    const tz = Math.min(Math.floor(gz), this.half - 1);
    const fx = gx - tx;
    const fz = gz - tz;
    const [h00, h10, h01, h11] = this.tileCorners(tx, tz);
    return fx >= fz
      ? h00 + (h10 - h00) * fx + (h11 - h10) * fz
      : h00 + (h01 - h00) * fz + (h11 - h01) * fx;
  }

  /** Marks corners that grading skirts must not move (under buildings, trees and fields). */
  lockTile(tx: number, tz: number) {
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      if (this.containsTile(tx, tz)) {
        const index = this.cornerIndex(tx + dx, tz + dz);
        this.locked[index] = Math.max(this.locked[index], 1);
      }
    }
  }

  // Releases tree locks once a tile's trees are cleared; building pads stay locked.
  unlockTile(tx: number, tz: number) {
    if (!this.containsTile(tx, tz)) return;
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const index = this.cornerIndex(tx + dx, tz + dz);
      if (this.locked[index] === 1) this.locked[index] = 0;
    }
  }

  releaseBuildingPad(footprint: GridFootprint, remaining: readonly GridFootprint[]) {
    for (let z = Math.max(-this.half, footprint.minZ); z <= Math.min(this.half, footprint.minZ + footprint.sizeZ); z++) {
      for (let x = Math.max(-this.half, footprint.minX); x <= Math.min(this.half, footprint.minX + footprint.sizeX); x++) {
        const index = this.cornerIndex(x, z);
        const shared = remaining.some((pad) => x >= pad.minX && x <= pad.minX + pad.sizeX
          && z >= pad.minZ && z <= pad.minZ + pad.sizeZ);
        if (this.locked[index] === 2 && !shared) this.locked[index] = 0;
      }
    }
  }

  /** Can a building go here, and at what ground level will workers grade it? */
  clone(): Terrain {
    const terrain = new Terrain(this.size);
    terrain.heights.set(this.heights);
    terrain.types.set(this.types);
    terrain.locked.set(this.locked);
    terrain.veins = this.veins.map((vein) => ({ ...vein }));
    return terrain;
  }

  /** Why a road cannot cross a tile, or null. Roads lie on the slope as it is rather than level it. */
  roadError(tx: number, tz: number): string | null {
    if (!this.containsTile(tx, tz)) return "That is beyond the edge of the island.";
    if (this.tileType(tx, tz) === "rock") return "Rocky cliffs cannot be built on.";
    const corners = this.tileCorners(tx, tz);
    if (corners.some((height) => height < DRY_HEIGHT)) return "Roads must be laid on dry land.";
    return Math.max(...corners) - Math.min(...corners) > MAX_ROAD_CLIMB ? "The ground is too steep for a road." : null;
  }

  evaluate(footprint: GridFootprint, rotation: Rotation, coastal: boolean): TerrainSite {
    const corners: { x: number; z: number; h: number; pad: boolean }[] = [];
    for (let z = footprint.minZ; z <= footprint.minZ + footprint.sizeZ; z++) {
      for (let x = footprint.minX; x <= footprint.minX + footprint.sizeX; x++) {
        if (x < -this.half || x > this.half || z < -this.half || z > this.half) return { height: 0, error: "That is beyond the edge of the island." };
        corners.push({ x, z, h: this.cornerHeight(x, z), pad: this.locked[this.cornerIndex(x, z)] === 2 });
      }
    }
    for (let z = footprint.minZ; z < footprint.minZ + footprint.sizeZ; z++) {
      for (let x = footprint.minX; x < footprint.minX + footprint.sizeX; x++) {
        if (this.tileType(x, z) === "rock") return { height: 0, error: "Rocky cliffs cannot be built on." };
      }
    }
    if (!coastal) {
      if (corners.some(({ h }) => h < DRY_HEIGHT)) return { height: 0, error: "Buildings must be placed on dry land." };
      const heights = corners.map(({ h }) => h);
      const low = Math.min(...heights);
      const high = Math.max(...heights);
      // Touching an existing pad continues its level, like a terrace of neighbouring lots.
      const pads = corners.filter(({ pad }) => pad).map(({ h }) => h);
      const height = pads.length ? Math.max(...pads)
        : Math.max(DRY_HEIGHT + 0.4, Math.round(heights.reduce((sum, h) => sum + h, 0) / heights.length * 4) / 4);
      if (high - low > MAX_GRADE || high - height > MAX_GRADE || height - low > MAX_GRADE) return { height, error: "The ground is too steep to grade here." };
      return { height, error: null };
    }
    const [fx, fz] = frontDirection(rotation);
    const cx = footprint.minX + footprint.sizeX / 2;
    const cz = footprint.minZ + footprint.sizeZ / 2;
    const halfDepth = (fx ? footprint.sizeX : footprint.sizeZ) / 2;
    const along = ({ x, z }: { x: number; z: number }) => ((x - cx) * fx + (z - cz) * fz) / halfDepth;
    const back = corners.filter((corner) => along(corner) < 0);
    const front = corners.filter((corner) => along(corner) > 0.99);
    const coastError = "Build this along the shore with its front over the water.";
    if (back.some(({ h }) => h < DRY_HEIGHT)) return { height: 0, error: coastError };
    const height = Math.max(1, ...back.map(({ h }) => h));
    if (back.some(({ h }) => height - h > MAX_GRADE)) return { height, error: "The ground is too steep to grade here." };
    if (front.some(({ h }) => h >= 0)) return { height, error: coastError };
    if (corners.some(({ h }) => h > height + 0.5)) return { height, error: coastError };
    return { height, error: null };
  }

  /**
   * Flattens a footprint to the given height like Tropico's construction workers do, easing
   * a skirt of surrounding corners towards it. Sea corners, existing pads and trees are left alone.
   */
  grade(footprint: GridFootprint, height: number, coastal = false): CornerBounds {
    const bounds = {
      minX: Math.max(-this.half, footprint.minX - GRADE_SKIRT),
      maxX: Math.min(this.half, footprint.minX + footprint.sizeX + GRADE_SKIRT),
      minZ: Math.max(-this.half, footprint.minZ - GRADE_SKIRT),
      maxZ: Math.min(this.half, footprint.minZ + footprint.sizeZ + GRADE_SKIRT),
    };
    for (let z = bounds.minZ; z <= bounds.maxZ; z++) {
      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        const index = this.cornerIndex(x, z);
        const current = this.heights[index];
        const distance = Math.max(
          footprint.minX - x, x - (footprint.minX + footprint.sizeX),
          footprint.minZ - z, z - (footprint.minZ + footprint.sizeZ), 0,
        );
        if (distance === 0) {
          if ((coastal && current < 0) || this.locked[index] === 2) continue;
          this.heights[index] = height;
          this.locked[index] = 2;
        } else if (!this.locked[index] && current >= 0) {
          this.heights[index] = current + (height - current) * (1 - distance / (GRADE_SKIRT + 1));
        }
      }
    }
    for (let z = footprint.minZ; z < footprint.minZ + footprint.sizeZ; z++) {
      for (let x = footprint.minX; x < footprint.minX + footprint.sizeX; x++) {
        if (this.containsTile(x, z) && this.tileType(x, z) !== "water") this.setTileType(x, z, "dirt");
      }
    }
    this.listeners.forEach((listener) => listener(bounds));
    return bounds;
  }

  /**
   * Digs and heaps the ground around a strip mine: free corners within `reach` tiles sink or
   * rise a little and the grass on them is lost. Buildings, roads, trees and whatever `keep`
   * holds stay as they are. Returns whether anything moved.
   */
  scar(footprint: GridFootprint, reach: number, corners: number, random: () => number, keep: (tx: number, tz: number) => boolean = () => false): boolean {
    let bounds: CornerBounds | null = null;
    for (let turn = 0; turn < corners; turn++) {
      const x = Math.floor(footprint.minX - reach + random() * (footprint.sizeX + reach * 2 + 1));
      const z = Math.floor(footprint.minZ - reach + random() * (footprint.sizeZ + reach * 2 + 1));
      const shift = random() < 0.7 ? -0.5 - random() * 0.7 : 0.4 + random() * 0.6;
      if (x <= -this.half || x >= this.half || z <= -this.half || z >= this.half) continue;
      const index = this.cornerIndex(x, z);
      const tiles = [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]];
      if (this.locked[index] || this.heights[index] < SCAR_FLOOR || tiles.some(([tx, tz]) => keep(tx, tz) || this.tileType(tx, tz) === "rock")) continue;
      const height = Math.max(SCAR_FLOOR, this.heights[index] + shift);
      // The pit wall never gets steeper than a person can climb.
      const around = [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]].map(([cx, cz]) => this.cornerHeight(cx, cz));
      if (height === this.heights[index] || around.some((other) => Math.abs(other - height) > SCAR_STEP)) continue;
      this.heights[index] = height;
      for (const [tx, tz] of tiles) if (this.tileType(tx, tz) === "grass" || this.tileType(tx, tz) === "jungle") this.setTileType(tx, tz, "dirt");
      bounds = bounds ? { minX: Math.min(bounds.minX, x), maxX: Math.max(bounds.maxX, x), minZ: Math.min(bounds.minZ, z), maxZ: Math.max(bounds.maxZ, z) }
        : { minX: x, maxX: x, minZ: z, maxZ: z };
    }
    if (bounds) this.listeners.forEach((listener) => listener(bounds!));
    return bounds !== null;
  }

  /** Tells listeners that corners or tiles changed, everywhere unless `bounds` says where. */
  touch(bounds: CornerBounds = { minX: -this.half, maxX: this.half, minZ: -this.half, maxZ: this.half }) {
    this.listeners.forEach((listener) => listener(bounds));
  }

  onChange(listener: (bounds: CornerBounds) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Marches a ray over the height field; returns the first ground hit distance or null. */
  raycast(origin: { x: number; y: number; z: number }, direction: { x: number; y: number; z: number }, maxDistance = 4000): number | null {
    const step = GRID_TILE_SIZE / 4;
    let previous = 0;
    for (let t = 0; t <= maxDistance; t += step) {
      const height = this.heightAt(origin.x + direction.x * t, origin.z + direction.z * t);
      if (height === null) {
        previous = t;
        continue;
      }
      if (origin.y + direction.y * t <= height) {
        let low = previous;
        let high = t;
        for (let iteration = 0; iteration < 12; iteration++) {
          const mid = (low + high) / 2;
          const ground = this.heightAt(origin.x + direction.x * mid, origin.z + direction.z * mid) ?? -Infinity;
          if (origin.y + direction.y * mid <= ground) high = mid;
          else low = mid;
        }
        return high;
      }
      previous = t;
    }
    return null;
  }
}
