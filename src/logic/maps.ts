import type { BuildingType } from "./game";
import type { Rotation } from "./grid";
import { createSanJuan, sanJuanTile } from "./san-juan";
import { createNoise, DRY_HEIGHT, smoothstep, Terrain, terrainTypes, type MineralRichness, type TerrainType } from "./terrain";

export const mapIds = ["palmarico", "old-san-juan", "st-thomas"] as const;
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
  /** Size name of the map (real maps are drawn at one fixed size). */
  size: "medium" | "large";
  blurb: string;
  /** Tile where the palace and farm are first looked for. */
  origin: { tx: number; tz: number };
  /** Where the starting dock is searched for first; the default probes follow. */
  shoreProbes: ShoreProbe[];
  landmarks: MapLandmark[];
  /** How thickly groves stand on open ground (0–1), where the land is mostly cleared of jungle. */
  groves?: number;
  create(): Terrain;
}

/**
 * St. Thomas, U.S. Virgin Islands, around Charlotte Amalie at roughly 18 m a tile: a long
 * east-west island with a mountainous spine, cut off by the east and west map edges. Charlotte
 * Amalie and its harbour face the Caribbean on the south coast, with Hassel Island across the
 * harbour mouth, Frenchtown and the Crown Bay and Havensight cruise docks either side, and the
 * airport on the low spit at Lindbergh Bay. Magens Bay cuts into the north coast beyond the ridge;
 * Water Island lies to the south, and Hans Lollik and Thatch Cay to the north.
 */
const gauss = (x: number, centre: number, width: number) => Math.exp(-(((x - centre) / width) ** 2));

/** North shore: Hull Bay, Magens Bay, Mahogany Run and Smith Bay cut into a steady coast. */
const stThomasNorthShore = (x: number) => -62 + 12 * gauss(x, -78, 9) + 28 * gauss(x, -3, 19) + 8 * gauss(x, 25, 7) + 10 * gauss(x, 62, 10);
/** South shore: the harbour of Charlotte Amalie, Crown Bay, the airport spit and Great Bay. */
const stThomasSouthShore = (x: number) => 22 - 28 * gauss(x, -8, 30) - 6 * gauss(x, -58, 8) + 12 * gauss(x, -98, 16) - 8 * gauss(x, 88, 14);
/** Steady height of the island's spine; the named hills below rise from it. */
const stThomasRidge = (x: number) => 8 + 3 * gauss(x, -45, 35) + 2 * gauss(x, 45, 30);

/**
 * Named hills, as { x, z, height, radius } in tiles. The big ones are the mountains behind the
 * town; `plateau` hills have flat tops, like the ones Charlotte Amalie's government buildings
 * and forts stand on.
 */
const stThomasHills = [
  { x: -42, z: -24, height: 30, radius: 22 },   // Crown Mountain, the island's summit
  { x: -8, z: -31, height: 26, radius: 14 },    // Mountain Top, above Magens Bay
  { x: 44, z: -22, height: 22, radius: 20 },    // Signal Hill and the eastern ridge
  { x: -22, z: -22, height: 16, radius: 12 },   // Mafolie
  { x: 74, z: -26, height: 20, radius: 20 },    // the eastern hills
  { x: -100, z: -30, height: 22, radius: 24 },  // the western hills above Botany Bay
  { x: -76, z: -36, height: 15, radius: 13 },   // above Hull Bay
  { x: 104, z: -6, height: 16, radius: 16 },    // the far east
  { x: -42, z: 4, height: 9, radius: 8 },       // Frenchman Hill
  { x: -26, z: -6, height: 10, radius: 8 },     // Denmark Hill
  { x: -2, z: -17, height: 7, radius: 11, plateau: true },  // Government Hill
  { x: 15, z: -22, height: 14, radius: 11, plateau: true }, // Blackbeard's Hill
];

/** Scales the hills so the summit stands about as high as Palmarico's volcano. */
const ST_THOMAS_RELIEF_SCALE = 0.62;

const stThomasRelief = (cx: number, cz: number) => stThomasHills.reduce((sum, hill) => {
  const d = Math.hypot(cx - hill.x, cz - hill.z) / hill.radius;
  return sum + hill.height * ST_THOMAS_RELIEF_SCALE * (hill.plateau ? smoothstep(1.15, 0.55, d) : Math.exp(-(d * d) * 1.6));
}, 0);

/** The three hills that reach down to the harbour keep their height right to the waterfront. */
const hillSpurs = (cx: number, cz: number) => stThomasHills.slice(8, 10).reduce((best, hill) => {
  const d = Math.hypot(cx - hill.x, cz - hill.z) / hill.radius;
  return Math.max(best, smoothstep(1.4, 0.7, d));
}, 0);

function createStThomas(seed = 1493): Terrain {
  const size = 256;
  const terrain = new Terrain(size);
  const noise = createNoise(seed);
  const islands = [
    { x: -22, z: 26, rx: 5, rz: 13, height: 7 },
    { x: -40, z: 84, rx: 30, rz: 10, height: 9 },
    { x: 28, z: -106, rx: 14, rz: 8, height: 15 },
    { x: -38, z: -104, rx: 7, rz: 4, height: 7 },
  ];
  for (let cz = -terrain.half; cz <= terrain.half; cz++) {
    for (let cx = -terrain.half; cx <= terrain.half; cx++) {
      const hills = noise(cx * 0.06, cz * 0.06, 2) * 0.7;
      const north = stThomasNorthShore(cx);
      const south = stThomasSouthShore(cx);
      const halfWidth = (south - north) / 2;
      // Signed position across the island: -1 at the north shore, +1 at the south shore.
      const across = (cz - (north + south) / 2) / halfWidth;
      const edge = Math.abs(across) + noise(cx * 0.05 + 3.3, cz * 0.05 - 1.9, 3) * 0.1;
      const land = smoothstep(1.06, 0.97, edge);
      const seaFloor = -4 - 2.5 * smoothstep(1.06, 1.6, edge);
      // Steep slopes up from the north coast (gentler round Magens Bay) to the spine, then down to the harbour towns.
      const bay = gauss(cx, -3, 19);
      // Steep ground on the north coast (gentler round Magens Bay), a crest, then a steep south side down to the harbour towns.
      const cliff = smoothstep(-1, -0.7 + 0.35 * bay, across);
      const slope = smoothstep(-0.3, 0.8, across);
      const spine = (stThomasRidge(cx) - 1.4) * cliff * (1 - slope * 0.8);
      // Craggy detail on the mountainsides; the town's waterfront stays low and flat.
      const crags = 1 - Math.abs(noise(cx * 0.09 + 3.1, cz * 0.09, 3));
      const mountain = (spine + stThomasRelief(cx, cz)) * (1 + 0.22 * (crags * crags - 0.4));
      const shore = smoothstep(0, 7, south - cz) * smoothstep(0, 2, cz - north);
      const ground = 1.4 + mountain * Math.max(shore, hillSpurs(cx, cz)) + hills * land;
      let height = seaFloor + (ground - seaFloor) * land;
      for (const island of islands) {
        const distance = Math.hypot((cx - island.x) / island.rx, (cz - island.z) / island.rz) + noise(cx * 0.2, cz * 0.2) * 0.12;
        height = Math.max(height, -4 + (island.height + 4) * smoothstep(1.05, 0.6, distance));
      }
      terrain.heights[terrain.cornerIndex(cx, cz)] = height;
    }
  }
  for (let tz = -terrain.half; tz < terrain.half; tz++) {
    for (let tx = -terrain.half; tx < terrain.half; tx++) {
      const corners = terrain.tileCorners(tx, tz);
      const low = Math.min(...corners);
      const high = Math.max(...corners);
      const average = corners.reduce((sum, height) => sum + height, 0) / 4;
      let type: TerrainType = "grass";
      if (average < 0) type = "water";
      else if (low < DRY_HEIGHT + 0.9) type = "sand";
      else if (high - low > 2.4) type = "rock";
      else if (average > 27) type = "rock";
      else if (average > 5 && noise(tx * 0.07 - 2.1, tz * 0.07 + 6.4, 2) > -0.1) type = "jungle";
      else if (noise(tx * 0.14 + 5.1, tz * 0.14 + 8.3) > 0.3) type = "dirt";
      terrain.types[terrain.tileIndex(tx, tz)] = terrainTypes.indexOf(type);
    }
  }
  return terrain;
}

const stPalace = { tx: -2, tz: -17 };

const sjMorro = sanJuanTile(578, 388);
const sjCristobal = sanJuanTile(938, 436);
/** La Fortaleza, on the bay side of the old city. */
const sjPalace = sanJuanTile(722, 482);
/** The harbour front by the cruise piers. */
const sjPiers = sanJuanTile(880, 485);

export const mapDefinitions: Record<MapId, MapDefinition> = {
  palmarico: {
    id: "palmarico",
    name: "Palmarico Island",
    size: "medium",
    blurb: "A volcanic Caribbean island of sandy rim, jungle and a rocky north-western massif.",
    origin: { tx: 0, tz: 0 },
    shoreProbes: [],
    landmarks: [],
    create: () => Terrain.generate(),
  },
  "old-san-juan": {
    id: "old-san-juan",
    name: "Old San Juan, Puerto Rico",
    size: "large",
    blurb: "The walled city on its islet at the mouth of San Juan Bay: Atlantic cliffs, El Morro and San Cristóbal on the north, the harbour front and La Puntilla on the south, with Isla Grande, Condado, Isla de Cabras and Cataño round the bay.",
    origin: { tx: sjPalace.tx, tz: sjPalace.tz },
    // Walk south from the old city to the harbour; the dock faces the water.
    shoreProbes: [{ tx: sjPiers.tx, tz: sjPiers.tz, dx: 0, dz: 1, rotation: 0 }],
    landmarks: [
      { type: "colonial-fort", tx: sjMorro.tx, tz: sjMorro.tz },
      { type: "colonial-fort", tx: sjCristobal.tx, tz: sjCristobal.tz },
    ],
    groves: 0.42,
    create: () => createSanJuan(),
  },
  "st-thomas": {
    id: "st-thomas",
    name: "St. Thomas, U.S. Virgin Islands",
    size: "medium",
    blurb: "Charlotte Amalie and its harbour on the south coast of St. Thomas, with the mountain spine behind, Magens Bay to the north and the cruise docks, Hassel Island and Water Island offshore. The island runs on past the east and west edges.",
    origin: { tx: stPalace.tx, tz: stPalace.tz },
    // Walk south from the palace to the harbour; the dock faces the water.
    shoreProbes: [{ tx: stPalace.tx, tz: stPalace.tz, dx: 0, dz: 1, rotation: 0 }],
    landmarks: [
      // Fort Christian on the waterfront and Fort Skytsborg (Blackbeard's Castle) on its hill.
      { type: "colonial-fort", tx: stPalace.tx - 8, tz: stPalace.tz + 12 },
      { type: "colonial-fort", tx: 15, tz: -22 },
    ],
    create: () => createStThomas(),
  },
};

export function isMapId(value: unknown): value is MapId {
  return typeof value === "string" && (mapIds as readonly string[]).includes(value);
}

/** A map's land, which never changes, with ore veins scattered by the seed. */
export function createMapTerrain(id: MapId, seed = defaultVeinSeed, minerals: MineralRichness = "normal"): Terrain {
  const terrain = mapDefinitions[id].create();
  if (id !== "palmarico") terrain.scatterVeins(seed, minerals);
  return terrain;
}
const defaultVeinSeed = 1959;
