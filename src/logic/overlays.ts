import { isPlant } from "./landscaping";
import { definitionOf as definition } from "./building-form";
import { buildingUpkeep, upkeepScale, type BuildingType, type FarmCrop, type GameSnapshot, type PlacedBuilding } from "./game";
import { buildingEffects } from "./building-effects";
import { GRID_TILE_SIZE } from "./grid";
import { citizenNeedIds, citizenServiceNeeds } from "./citizen-needs";
import { policeCoverage } from "./crime";
import { crimeSources, factoryPollution, neighborhoodAtPoint, neighborhoodRadius, policing, policingRadius } from "./neighborhood";
import { plainRain } from "./climate";
import { cropTileScore, oreTileScore, type TileSample } from "./resources";

/**
 * Info overlays: each turns a spot on the island into a 0–1 score where 1 is good
 * (green) and 0 poor (red), so players can see where to build. Scales are Palmarico
 * estimates matched to the underlying effects.
 */
export const overlayIds = ["crime", "pollution", "beauty", "liberty", "police", "services", "jobs", "profit", "soil", "rain", "ore"] as const;
export type OverlayId = typeof overlayIds[number];

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export const overlayDetails: Record<OverlayId, { label: string; legend: string }> = {
  crime: { label: "Crime", legend: "Green is safe; red is where robberies are likely (crime from rowdy or crowded buildings, less nearby police)." },
  pollution: { label: "Pollution", legend: "Green is clean air; red is near mines, factories and power plants." },
  beauty: { label: "Beauty", legend: "Green is near fountains, statues and nature; red has nothing pleasant nearby." },
  liberty: { label: "Liberty", legend: "Green is free; red is watched by police, soldiers and prisons." },
  police: { label: "Police coverage", legend: "Green is where staffed police solve most robberies; red has no police nearby." },
  services: { label: "Services", legend: "Green is within easy reach of staffed food, health, religion and entertainment; red lacks them." },
  jobs: { label: "Jobs", legend: "Green has more nearby jobs than residents to fill them; red has many residents and few jobs." },
  profit: { label: "Profit", legend: "Each building's monthly income minus upkeep and wages: green earns, yellow breaks even, red loses money." },
  soil: { label: "Soil", legend: "How well each tile suits the farm crop selected in the build menu." },
  rain: { label: "Rain", legend: "Green is wet, facing the wind; red is dry, behind the hills." },
  ore: { label: "Ore", legend: "Promise for mining: rocky high ground, and small veins scattered across the lowlands." },
};

type OverlayState = Pick<GameSnapshot, "placed" | "buildingOperation"> & Partial<Pick<GameSnapshot, "buildingIncome" | "buildingPayroll" | "wind" | "population" | "employmentMode">>;

/** Distance within which a service counts as fully in reach, and beyond which it does not count. */
export const serviceReach = { full: 40, none: 160 };
/** Radius used to compare nearby jobs with nearby residents. */
export const jobRadius = 90;
/** Monthly profit that shows as fully green (or, negative, fully red). */
export const profitScale = 300;

const providerCache = new WeakMap<object, PlacedBuilding[][]>();

/** Operating providers for each citizen need, cached per snapshot. */
function providers(state: OverlayState): PlacedBuilding[][] {
  let cached = providerCache.get(state.buildingOperation);
  if (!cached) {
    cached = citizenNeedIds.map((need) => state.placed.filter((building, index) => !building.underConstruction
      && state.buildingOperation[index] > 0 && citizenServiceNeeds(building).includes(need)));
    providerCache.set(state.buildingOperation, cached);
  }
  return cached;
}

export function serviceScore(state: OverlayState, x: number, z: number): number {
  const lists = providers(state);
  return lists.reduce((sum, list) => {
    const nearest = Math.min(...list.map((building) => Math.hypot(building.x - x, building.z - z)));
    return sum + (1 - clamp01((nearest - serviceReach.full) / (serviceReach.none - serviceReach.full)));
  }, 0) / lists.length;
}

export function jobScore(state: OverlayState, x: number, z: number): number {
  let jobs = 0;
  let homes = 0;
  state.placed.forEach((building) => {
    if (building.underConstruction || Math.hypot(building.x - x, building.z - z) > jobRadius) return;
    const item = definition(building);
    jobs += item.jobs;
    homes += item.housing;
  });
  if (!jobs && !homes) return 0.5;
  return clamp01(jobs / (jobs + homes));
}

/** Profit score for tiles under a building; null elsewhere (left undrawn). */
export function profitScore(state: OverlayState, x: number, z: number): number | null {
  const index = state.placed.findIndex((building) => {
    const [width, depth] = definition(building).tiles;
    return Math.abs(building.x - x) <= (width + 1) * GRID_TILE_SIZE / 2 && Math.abs(building.z - z) <= (depth + 1) * GRID_TILE_SIZE / 2;
  });
  if (index < 0) return null;
  const building = state.placed[index];
  if (building.type === "road" || isPlant(building.type)) return null;
  const profit = (state.buildingIncome?.[index] ?? 0) - (building.underConstruction ? 0 : buildingUpkeep(building, upkeepScale({ population: state.population ?? 0, employmentMode: state.employmentMode ?? "pooled" }))) - (state.buildingPayroll?.[index] ?? 0);
  return clamp01(0.5 + profit / profitScale / 2);
}

export function overlayScore(id: OverlayId, state: OverlayState, x: number, z: number, tile: TileSample, crop: FarmCrop): number | null {
  switch (id) {
    case "services": return serviceScore(state, x, z);
    case "jobs": return jobScore(state, x, z);
    case "profit": return profitScore(state, x, z);
    case "soil": return cropTileScore(tile, crop);
    case "rain": return tile.rain ?? plainRain;
    case "ore": return oreTileScore(tile);
    case "police": return clamp01(policeCoverage(state, x, z) / 0.6);
    default: {
      const area = neighborhoodAtPoint(state, x, z);
      if (id === "crime") return 1 - clamp01(area.crime / 15);
      if (id === "pollution") return 1 - clamp01(area.pollution / 10);
      if (id === "beauty") return clamp01(0.35 + area.beauty / 12);
      return 1 - clamp01(-area.liberty / 12);
    }
  }
}

/** Red → yellow → green for a 0–1 score, as an RGB hex number. */
export function overlayColor(score: number): number {
  const t = clamp01(score);
  const red = t < 0.5 ? 0xe0 : Math.round(0xe0 - (t - 0.5) * 2 * (0xe0 - 0x4f));
  const green = t < 0.5 ? Math.round(0x52 + t * 2 * (0xc5 - 0x52)) : Math.round(0xc5 - (t - 0.5) * 2 * (0xc5 - 0xc3));
  const blue = t < 0.5 ? Math.round(0x3f + t * 2 * (0x47 - 0x3f)) : Math.round(0x47 + (t - 0.5) * 2 * (0x5a - 0x47));
  return (red << 16) | (green << 8) | blue;
}

export interface CoverageRing {
  /** World-unit radius around the building's centre. */
  radius: number;
  /** "good" reach (services, policing, power) or "bad" reach (crime, pollution). */
  tone: "good" | "bad";
  /** Dashed rings mark where an effect fades out. */
  dashed: boolean;
  label: string;
}

/**
 * The areas a building affects, drawn as rings while placing it: how far its service
 * is in easy reach and where that reach ends, police patrol range, power supply, and
 * how far its crime or pollution spoils nearby homes.
 */
export function coverageRings(type: BuildingType): CoverageRing[] {
  const rings: CoverageRing[] = [];
  if (citizenServiceNeeds({ type, x: 0, z: 0 }).length) {
    rings.push({ radius: serviceReach.full, tone: "good", dashed: false, label: "Easy reach" });
    rings.push({ radius: serviceReach.none, tone: "good", dashed: true, label: "Reach ends" });
  }
  if (policing[type]) rings.push({ radius: policingRadius, tone: "good", dashed: false, label: "Patrols" });
  if (type === "electric-power-plant") rings.push({ radius: 24 * GRID_TILE_SIZE, tone: "good", dashed: false, label: "Power supply" });
  if (type === "electric-substation") rings.push({ radius: 10 * GRID_TILE_SIZE, tone: "good", dashed: false, label: "Power supply" });
  if (crimeSources[type] || factoryPollution[type] || buildingEffects[type].pollution) {
    rings.push({ radius: neighborhoodRadius, tone: "bad", dashed: false, label: crimeSources[type] ? "Crime nearby" : "Pollution nearby" });
  }
  return rings;
}
