import type { BuildingType } from "./game";
import type { Rotation } from "./grid";
import { createNoise, DRY_HEIGHT, smoothstep, Terrain, terrainTypes, type TerrainType } from "./terrain";

export const mapIds = ["palmarico", "old-san-juan"] as const;
export type MapId = typeof mapIds[number];

/** Walk from a tile in a direction until the sea: the first dock site is found at the waterline. */
export interface ShoreProbe {
  tx: number;
  tz: number;
  dx: number;
  dz: number;
  rotation: Rotation;
}

/** A free historic building placed on the map before play begins. */
export interface MapLandmark {
  type: BuildingType;
  /** Tile the search for a buildable site starts from. */
  tx: number;
  tz: number;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  blurb: string;
  /** Tile where the palace and farm are first looked for. */
  origin: { tx: number; tz: number };
  /** Where the starting dock is searched for first; the default probes follow. */
  shoreProbes: ShoreProbe[];
  landmarks: MapLandmark[];
  create(): Terrain;
}

type Table = readonly (readonly [number, number])[];

/** Piecewise-linear lookup; values beyond either end hold the end value. */
function lookup(table: Table, x: number) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1];
      const [x1, y1] = table[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

/**
 * Old San Juan sits on a narrow islet that runs west to east: the Atlantic and high cliffs on
 * the north, San Juan Bay and low wharves on the south, El Morro on the western headland and
 * San Cristóbal on the northeast. The thin spit of Puerta de Tierra tails off to the east.
 * The map is laid out in "local" tiles (x along the islet, z across it) and tilted a little.
 */
const SJ_TILT = -0.1;
/** Local coordinates are measured from this point so the whole islet fits the 256-tile map. */
const SJ_SHIFT = { x: 8, z: 0 };

/** Local islet coordinates (tiles) for a world tile corner. */
function sanJuanLocal(cx: number, cz: number) {
  const cos = Math.cos(SJ_TILT);
  const sin = Math.sin(SJ_TILT);
  return { x: cx * cos + cz * sin + SJ_SHIFT.x, z: -cx * sin + cz * cos + SJ_SHIFT.z };
}

/** World tile corner for a local islet position. */
export function sanJuanTile(lx: number, lz: number) {
  const cos = Math.cos(SJ_TILT);
  const sin = Math.sin(SJ_TILT);
  const x = lx - SJ_SHIFT.x;
  const z = lz - SJ_SHIFT.z;
  return { tx: Math.round(x * cos - z * sin), tz: Math.round(x * sin + z * cos) };
}

const SJ_NORTH: Table = [[-86, -3], [-78, -11], [-66, -17], [-46, -19], [-16, -17], [16, -16], [42, -15], [54, -11], [64, -5], [88, -5], [104, -4], [110, -1]];
const SJ_SOUTH: Table = [[-86, -1], [-80, 5], [-68, 10], [-54, 14], [-36, 19], [-12, 18], [12, 19], [36, 16], [50, 11], [60, 6], [86, 5], [102, 5], [110, 1]];
/** Height of the north-side ridge: the Morro headland, the old-town spine, San Cristóbal's hill, then the low spit. */
const SJ_CREST: Table = [[-86, 11], [-76, 17], [-64, 13], [-44, 9], [-14, 7.5], [20, 8], [40, 10], [52, 6], [62, 2.6], [120, 2.2]];

const ISLA_DE_CABRAS = { x: -112, z: 8, radius: 7 };

function createOldSanJuan(seed = 1521): Terrain {
  const size = 256;
  const terrain = new Terrain(size);
  const noise = createNoise(seed);
  const profile = (cx: number, cz: number) => {
    const { x, z } = sanJuanLocal(cx, cz);
    const north = lookup(SJ_NORTH, x);
    const south = lookup(SJ_SOUTH, x);
    const halfWidth = (south - north) / 2;
    const inRange = x > SJ_NORTH[0][0] && x < SJ_NORTH[SJ_NORTH.length - 1][0] && halfWidth > 0.4;
    // Signed distance across the islet: -1 at the Atlantic shore, +1 at the bay shore.
    const across = inRange ? (z - (north + south) / 2) / halfWidth : 9;
    const coast = noise(cx * 0.05 + 3.3, cz * 0.05 - 1.9, 3) * 0.17;
    const edge = Math.abs(across) + (inRange ? coast : 0);
    return { x, across, edge };
  };
  for (let cz = -terrain.half; cz <= terrain.half; cz++) {
    for (let cx = -terrain.half; cx <= terrain.half; cx++) {
      const { x, across, edge } = profile(cx, cz);
      const land = smoothstep(1.06, 0.97, edge);
      const seaFloor = -4 - 2.5 * smoothstep(1.06, 1.6, edge);
      const crest = lookup(SJ_CREST, x);
      // North cliffs climb to the crest; the old town then eases down to the low bay shore.
      const cliff = smoothstep(-1, -0.68, across);
      const slope = smoothstep(-0.55, 0.92, across);
      const hills = noise(cx * 0.06, cz * 0.06, 2) * 0.8;
      const ground = 1.3 + (crest - 1.3) * cliff * (1 - slope * 0.88) + hills * land;
      let height = seaFloor + (ground - seaFloor) * land;
      // Isla de Cabras, a small islet across the western channel.
      const cabras = Math.hypot(cx - ISLA_DE_CABRAS.x, cz - ISLA_DE_CABRAS.z) / ISLA_DE_CABRAS.radius + noise(cx * 0.2, cz * 0.2) * 0.12;
      const cabrasLand = smoothstep(1.05, 0.85, cabras);
      height = Math.max(height, -4 + (3.4 - -4) * cabrasLand);
      terrain.heights[terrain.cornerIndex(cx, cz)] = height;
    }
  }
  for (let tz = -terrain.half; tz < terrain.half; tz++) {
    for (let tx = -terrain.half; tx < terrain.half; tx++) {
      const corners = terrain.tileCorners(tx, tz);
      const low = Math.min(...corners);
      const high = Math.max(...corners);
      const average = corners.reduce((sum, height) => sum + height, 0) / 4;
      const { x } = sanJuanLocal(tx + 0.5, tz + 0.5);
      let type: TerrainType = "grass";
      if (average < 0) type = "water";
      else if (low < DRY_HEIGHT + 0.9) type = "sand";
      else if (high - low > 2.4) type = "rock";
      else if (x > 58 && noise(tx * 0.09 - 2.1, tz * 0.09 + 6.4, 2) > 0.08) type = "jungle";
      else if (noise(tx * 0.14 + 5.1, tz * 0.14 + 8.3) > 0.3) type = "dirt";
      terrain.types[terrain.tileIndex(tx, tz)] = terrainTypes.indexOf(type);
    }
  }
  return terrain;
}

const sjFortress = sanJuanTile(-70, -6);
const sjCristobal = sanJuanTile(40, -8);
const sjPalace = sanJuanTile(-30, 11);

export const mapDefinitions: Record<MapId, MapDefinition> = {
  palmarico: {
    id: "palmarico",
    name: "Palmarico Island",
    blurb: "A volcanic Caribbean island of sandy rim, jungle and a rocky north-western massif.",
    origin: { tx: 0, tz: 0 },
    shoreProbes: [],
    landmarks: [],
    create: () => Terrain.generate(),
  },
  "old-san-juan": {
    id: "old-san-juan",
    name: "Old San Juan, Puerto Rico",
    blurb: "The walled colonial city on its narrow islet: Atlantic cliffs and El Morro to the north-west, San Cristóbal to the north-east, the harbor and La Fortaleza on the bay, and Puerta de Tierra running east.",
    origin: { tx: sjPalace.tx, tz: sjPalace.tz },
    // Walk south from the palace to the bay; the dock faces the water.
    shoreProbes: [{ tx: sjPalace.tx, tz: sjPalace.tz, dx: 0, dz: 1, rotation: 0 }],
    landmarks: [
      { type: "colonial-fort", tx: sjFortress.tx, tz: sjFortress.tz },
      { type: "colonial-fort", tx: sjCristobal.tx, tz: sjCristobal.tz },
    ],
    create: () => createOldSanJuan(),
  },
};

export function isMapId(value: unknown): value is MapId {
  return typeof value === "string" && (mapIds as readonly string[]).includes(value);
}

export function createMapTerrain(id: MapId): Terrain {
  return mapDefinitions[id].create();
}
