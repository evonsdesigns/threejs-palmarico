import type { MineResource } from "./game";

/**
 * Small ore veins scattered across the island, away from the rocky massif: a lowland
 * mine sited on one finds a rich deposit of the vein's mineral. Counts, sizes and
 * mineral odds are Palmarico estimates.
 */
export interface OreVein {
  /** Centre in tile coordinates. */
  x: number;
  z: number;
  /** Reach in tiles; strength fades to nothing at the edge. */
  radius: number;
  resource: MineResource;
  /** 0–1. */
  richness: number;
}

/** Veins per 10,000 tiles of island. */
export const veinDensity = 3.5;
const minimumSpacing = 14;
const veinTypes: readonly TerrainKind[] = ["grass", "dirt", "jungle", "sand"];
type TerrainKind = "water" | "sand" | "grass" | "jungle" | "dirt" | "rock";

/** Iron is common, bauxite a little less, gold rare. */
export function veinResource(roll: number): MineResource {
  return roll < 0.45 ? "iron" : roll < 0.85 ? "bauxite" : "gold";
}

/**
 * Picks vein sites on open land with a seeded random source. `tileType` and `height`
 * describe the island; candidates on rock, water or the shoreline are skipped.
 */
export function generateVeins(random: () => number, size: number, tileType: (tx: number, tz: number) => TerrainKind | null,
  height: (tx: number, tz: number) => number, density = veinDensity): OreVein[] {
  const half = size / 2;
  const target = Math.round(size * size * density / 10000);
  const veins: OreVein[] = [];
  for (let attempt = 0; attempt < target * 40 && veins.length < target; attempt++) {
    const x = Math.floor((random() * 2 - 1) * half);
    const z = Math.floor((random() * 2 - 1) * half);
    const resource = veinResource(random());
    const radius = 1.5 + random() * 1.5;
    const richness = Math.round((0.6 + random() * 0.4) * 100) / 100;
    const type = tileType(x, z);
    if (!type || !veinTypes.includes(type) || height(x, z) < 1.5) continue;
    if (veins.some((vein) => Math.hypot(vein.x - x, vein.z - z) < minimumSpacing)) continue;
    veins.push({ x: x + 0.5, z: z + 0.5, radius, resource, richness });
  }
  return veins;
}

/** The strongest vein under a tile, with strength 0–1, or null. */
export function veinAt(veins: readonly OreVein[], tx: number, tz: number): { resource: MineResource; strength: number } | null {
  let best: { resource: MineResource; strength: number } | null = null;
  for (const vein of veins) {
    const distance = Math.hypot(tx + 0.5 - vein.x, tz + 0.5 - vein.z);
    if (distance >= vein.radius + 0.5) continue;
    const strength = vein.richness * Math.min(1, 1 - (distance - 0.5) / (vein.radius + 0.5) + 0.3);
    if (!best || strength > best.strength) best = { resource: vein.resource, strength: Math.round(Math.min(1, strength) * 100) / 100 };
  }
  return best;
}
