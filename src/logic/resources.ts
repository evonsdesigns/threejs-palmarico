import { farmCropProduction, farmCrops, mineResourcePrices, mineResources, type FarmCrop, type MineResource, type PlacedBuilding } from "./game";
import type { TerrainType } from "./terrain";
import { upgradeRegrowth } from "./building-upgrades";
import { hasPolicy } from "./building-policies";

/**
 * Natural resources behind production: soil suited to each crop, mineral reserves that
 * run out, nearby timber that is felled and regrows, fishing grounds and ranch herds.
 * Preferences, reserves and rates are Palmarico estimates; the strategy guide only
 * says crops suit different land, mines depend on deposits and logging uses trees.
 */
export interface TileSample {
  type: TerrainType;
  height: number;
  /** A scattered ore vein under this tile, if any. */
  ore?: { resource: MineResource; strength: number } | null;
  /** Rainfall and drainage 0–1, where surveyed. */
  rain?: number;
  drainage?: number;
}

/** Survey taken when a resource building is placed; stored on the building. */
export interface SiteSurvey {
  soil?: Partial<Record<FarmCrop, number>>;
  deposit?: Partial<Record<MineResource, number>>;
  timber?: number;
  fishing?: number;
  rain?: number;
}

/** Months a farm produces nothing after its crop changes. */
export const cropChangeMonths = 3;
/** Months a freshly sown crop takes to look fully grown in the fields. */
export const cropGrowMonths = 3;

/** Fields sown this month: the crop grows in and the first harvest waits until it is grown. */
export function sowFields(month: number): { sownAt: number; cropReadyAt: number } {
  return { sownAt: month, cropReadyAt: month + cropGrowMonths };
}

/**
 * How grown a farm's crop looks, in visible stages 0 (bare tilled soil), 1/3, 2/3 and 1.
 * A farm still under construction has bare fields; farms without a sowing date
 * (developer showcase, older islands) show a full crop.
 */
export function cropGrowthStage(building: Pick<PlacedBuilding, "sownAt" | "underConstruction">, month: number): number {
  if (building.underConstruction) return 0;
  if (building.sownAt === undefined) return 1;
  const growth = Math.max(0, Math.min(1, (month - building.sownAt) / cropGrowMonths));
  return Math.floor(growth * 3 + 1e-9) / 3;
}
/** Trees felled per load of logs. */
export const treesPerLoad = 2;
/**
 * Logging camp harvest modes from the manual: clear-cutting takes every tree near the
 * camp; selective harvest takes only some, so loggers walk further and produce less, but
 * the forest (and its beauty) lasts much longer. Shares are Palmarico estimates.
 */
export const harvestModes = ["clear-cut", "selective"] as const;
export type HarvestMode = typeof harvestModes[number];
export const harvestModeDetails: Record<HarvestMode, { name: string; output: number; felling: number; description: string }> = {
  "clear-cut": { name: "Clear-cut", output: 1, felling: 1, description: "Fells every tree near the camp; full output." },
  selective: { name: "Selective harvest", output: 0.7, felling: 0.5, description: "Takes only mature trees: 30% less output, but half as many trees felled per load." },
};
export function harvestModeOf(building: Pick<PlacedBuilding, "type" | "harvestMode">): HarvestMode {
  return building.type === "logging-camp" ? building.harvestMode ?? "clear-cut" : "clear-cut";
}
/** Months a felled tree takes on average to grow back around a logging camp, before any Horticulture Station. */
export const regrowthMonths = 48;
export const timberRadius = 40;
export const startingLivestock = 6;
export const herdCapacity = 20;
/** Monthly herd growth while the ranch is staffed. */
export const herdGrowth = 0.15;

const cropTerrain: Record<FarmCrop, Partial<Record<TerrainType, number>>> = {
  corn: { grass: 1, dirt: 0.8, jungle: 0.6, sand: 0.3 },
  pineapple: { sand: 0.9, grass: 0.8, jungle: 0.5, dirt: 0.5 },
  coffee: { jungle: 0.8, grass: 0.7, dirt: 0.5, sand: 0.2 },
  sugar: { jungle: 0.9, grass: 0.8, dirt: 0.5, sand: 0.4 },
  tobacco: { grass: 0.9, dirt: 0.8, jungle: 0.5, sand: 0.3 },
  papaya: { jungle: 0.9, grass: 0.7, sand: 0.5, dirt: 0.4 },
  bananas: { jungle: 1, grass: 0.7, sand: 0.4, dirt: 0.4 },
};

/** The rain each crop thrives in, and whether it wants its roots dry (positive) or wet (negative). */
export const cropClimate: Record<FarmCrop, { rain: readonly [number, number]; drainage: number }> = {
  corn: { rain: [0.3, 0.85], drainage: 0 },
  pineapple: { rain: [0.5, 0.85], drainage: 0.2 },
  coffee: { rain: [0.6, 1], drainage: 0.2 },
  sugar: { rain: [0.6, 1], drainage: -0.2 },
  tobacco: { rain: [0.55, 0.9], drainage: 0 },
  papaya: { rain: [0.35, 0.7], drainage: 0.1 },
  bananas: { rain: [0.65, 1], drainage: 0 },
};

/** Score lost to too much or too little rain, and won or lost to drainage. */
export function climateFit(tile: Pick<TileSample, "rain" | "drainage">, crop: FarmCrop): number {
  const wants = cropClimate[crop];
  const [low, high] = wants.rain;
  const off = tile.rain === undefined ? 0 : Math.max(0, low - tile.rain, tile.rain - high);
  return -Math.min(0.5, off * 1.5) + (tile.drainage === undefined ? 0 : (tile.drainage - 0.45) * wants.drainage);
}

/** The crop grown only for sale that earns most on this soil. */
export function bestExportCrop(soil: Partial<Record<FarmCrop, number>>): FarmCrop {
  const worth = (crop: FarmCrop) => (0.5 + (soil[crop] ?? 0)) * farmCropProduction[crop].revenue;
  return farmCrops.filter((crop) => farmCropProduction[crop].food === 0).reduce((best, crop) => worth(crop) > worth(best) ? crop : best);
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const round2 = (value: number) => Math.round(value * 100) / 100;
const round4 = (value: number) => Math.round(value * 10000) / 10000;

/** How well one tile suits a crop, 0–1: terrain preference, with coffee liking hills and others lowland. */
export function cropTileScore(tile: TileSample, crop: FarmCrop): number {
  if (tile.type === "water" || tile.type === "rock" || tile.height <= 0.6) return 0;
  const base = cropTerrain[crop][tile.type] ?? 0;
  const altitude = crop === "coffee" ? 0.3 * clamp01((tile.height - 4) / 8) : -0.2 * clamp01((tile.height - 6) / 8);
  return clamp01(base + altitude + (base > 0 ? climateFit(tile, crop) : 0));
}

/** How promising one tile is for mining, 0–1: rock and altitude, or a scattered vein. */
export function oreTileScore(tile: TileSample): number {
  if (tile.type === "water") return 0;
  const ground = clamp01((tile.type === "rock" ? 0.6 : 0.1) + clamp01(tile.height / 12) * 0.4);
  return tile.ore ? Math.max(ground, clamp01(0.45 + tile.ore.strength * 0.55)) : ground;
}

/** Suitability 0–1 of the surveyed land for each crop: the average tile score, unusable tiles counting as zero. */
export function soilSuitability(tiles: readonly TileSample[]): Record<FarmCrop, number> {
  return Object.fromEntries(farmCrops.map((crop) => [crop,
    tiles.length ? round2(tiles.reduce((sum, tile) => sum + cropTileScore(tile, crop), 0) / tiles.length) : 0])) as Record<FarmCrop, number>;
}

/** Deterministic 0–1 noise for a position and salt. */
function noise(x: number, z: number, salt: number) {
  const value = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Mineral reserves in loads, richer on rocky high ground. Gold is the rarest. A scattered
 * vein in the survey adds a rich seam of its own mineral, even on low ground: enough to keep
 * a mine busy for decades.
 */
export function mineralDeposit(tiles: readonly TileSample[], x: number, z: number): Record<MineResource, number> {
  const rock = tiles.filter((tile) => tile.type === "rock").length / Math.max(1, tiles.length);
  const height = clamp01(tiles.reduce((sum, tile) => sum + tile.height, 0) / Math.max(1, tiles.length) / 12);
  const richness = clamp01(0.04 + rock * 0.6 + height * 0.3);
  const scale: Record<MineResource, number> = { gold: 300, iron: 600, bauxite: 540 };
  return Object.fromEntries(mineResources.map((resource, salt) => {
    const chance = noise(x, z, salt + 1);
    const ground = scale[resource] * richness * (resource === "gold" ? chance * chance : 0.4 + chance * 0.6);
    const vein = tiles.reduce((sum, tile) => sum + (tile.ore?.resource === resource ? tile.ore.strength : 0), 0) / Math.max(1, tiles.length);
    return [resource, Math.round(ground + scale[resource] * 1.2 * clamp01(vein * 8))];
  })) as Record<MineResource, number>;
}

/** The mineral worth most in this ground. */
export function richestMineral(deposit: Partial<Record<MineResource, number>>): MineResource {
  const worth = (resource: MineResource) => (deposit[resource] ?? 0) * mineResourcePrices[resource];
  return mineResources.reduce((best, resource) => worth(resource) > worth(best) ? resource : best);
}

/** Fishing ground quality 0.5–1.5 from the share and depth of water in front of a wharf. */
export function fishingQuality(tiles: readonly TileSample[]): number {
  const water = tiles.filter((tile) => tile.height < 0);
  if (!tiles.length) return 1;
  const depth = water.reduce((sum, tile) => sum + Math.min(6, -tile.height), 0) / Math.max(1, water.length) / 6;
  return round2(0.5 + water.length / tiles.length * 0.6 + depth * 0.4);
}

/**
 * Production multiplier from a building's site: soil for its crop (0.5–1.5) and any
 * crop-change delay, remaining ore, remaining timber, fishing grounds, herd size.
 * Buildings without a survey (developer showcase, tests) produce at the base rate.
 */
export function siteYield(building: PlacedBuilding, month: number): number {
  switch (building.type) {
    case "farm":
      if (building.cropReadyAt !== undefined && month < building.cropReadyAt) return 0;
      return (building.soil ? 0.5 + (building.soil[building.crop ?? "corn"] ?? 0) : 1) * (1 - (building.fieldTrees ?? 0));
    case "mine":
      return !building.deposit ? 1 : (building.deposit[building.mineResource ?? "gold"] ?? 0) > 0 ? 1 : 0;
    case "logging-camp":
      return (building.timber === undefined ? 1 : Math.min(1, building.timber / treesPerLoad)) * harvestModeDetails[harvestModeOf(building)].output;
    case "fishermans-wharf":
      return building.fishing ?? 1;
    case "ranch":
      return (building.livestock === undefined ? 1 : Math.min(1.5, building.livestock / 12)) * grazing(building.pasture);
    default:
      return 1;
  }
}

/** Herd output on pasture this lush (0–1): even bare ground feeds a third of it. */
export function grazing(pasture: number | undefined): number {
  return pasture === undefined ? 1 : 1 / 3 + pasture * 2 / 3;
}

/**
 * Next month's pasture: a full herd grazes it down faster than it grows back, and rain
 * brings it back. Goats crop less and do as well on dry ground.
 */
export function nextPasture(building: Pick<PlacedBuilding, "type" | "policy" | "pasture" | "rain" | "livestock">): number {
  const goats = hasPolicy(building, "goats");
  const pasture = building.pasture ?? 1;
  const rain = goats ? Math.max(0.6, building.rain ?? 0.6) : building.rain ?? 0.6;
  const eaten = (building.livestock ?? 0) / herdCapacity * (goats ? 0.012 : 0.022);
  return round2(clamp01(pasture - eaten * (0.3 + 0.7 * pasture) + 0.04 * rain * (1 - pasture)));
}

/** How far each young tree around a logging camp has grown (0–1), oldest first. One never recorded is taken to have trees of every age. */
export function saplingsOf(camp: Pick<PlacedBuilding, "timber" | "timberCapacity" | "saplings">): readonly number[] {
  if (camp.saplings) return camp.saplings;
  const count = Math.floor((camp.timberCapacity ?? 0) - (camp.timber ?? 0));
  return Array.from({ length: Math.max(0, count) }, (_, i) => round4((count - i - 1) / count));
}

/** How many of the oldest young trees have come of age between two records of the same camp. */
export function maturedSaplings(before: readonly number[], after: readonly number[]): number {
  for (let matured = Math.max(0, before.length - after.length); matured < before.length; matured++) {
    if (before.slice(matured).every((grown, i) => after[i] >= grown)) return matured;
  }
  return before.length;
}

export interface ResourceMonth<T extends PlacedBuilding> {
  placed: T[];
  notices: string[];
}

/**
 * Monthly resource changes: mines draw down ore, logging camps fell trees which slowly
 * regrow, and staffed ranches grow their herds. `productivity` is last month's output.
 */
export function advanceResources<T extends PlacedBuilding>(placed: readonly T[], productivity: readonly number[], operation: readonly number[]): ResourceMonth<T> {
  const notices: string[] = [];
  let changed = false;
  const next = placed.map((building, index): T => {
    if (building.underConstruction) return building;
    const output = productivity[index] ?? 0;
    if (building.type === "mine" && building.deposit && output > 0) {
      const resource = building.mineResource ?? "gold";
      const remaining = building.deposit[resource] ?? 0;
      if (remaining <= 0) return building;
      const left = Math.max(0, round2(remaining - output));
      if (left <= 0) notices.push(`A mine has exhausted its ${resource}. Switch resources or demolish it.`);
      changed = true;
      return { ...building, deposit: { ...building.deposit, [resource]: left } };
    }
    if (building.type === "logging-camp" && building.timber !== undefined) {
      const felled = Math.min(building.timber, output * treesPerLoad * harvestModeDetails[harvestModeOf(building)].felling);
      const stand = building.timberCapacity ?? building.timber;
      // Older trees shade the younger, which grow slower: a stand felled at once does not all come back at once.
      const young = saplingsOf(building).map((grown, i, all) => round4(grown + (1.5 - (i + 0.5) / all.length) * upgradeRegrowth(building) / regrowthMonths));
      const saplings = young.filter((grown) => grown < 0.999);
      let timber = Math.min(stand, round2(building.timber - felled + young.length - saplings.length));
      // A sapling comes up for every tree felled.
      while (stand - timber - saplings.length >= 1) saplings.push(0);
      if (!saplings.length && felled === 0) timber = stand;
      if (timber === building.timber && !young.length && !saplings.length) return building;
      changed = true;
      return { ...building, timber, saplings };
    }
    if (building.type === "ranch" && building.livestock !== undefined) {
      const growing = (operation[index] ?? 0) > 0 && building.livestock < herdCapacity;
      const livestock = growing ? Math.min(herdCapacity, building.livestock + Math.max(1, Math.round(building.livestock * herdGrowth))) : building.livestock;
      const pasture = building.pasture === undefined ? undefined : nextPasture(building);
      if (!growing && pasture === building.pasture) return building;
      changed = true;
      return { ...building, livestock, ...(pasture === undefined ? {} : { pasture }) };
    }
    return building;
  });
  return { placed: changed ? next : placed as T[], notices };
}

/** Building fields recorded from a placement survey. */
export function surveyFields(type: PlacedBuilding["type"], survey: SiteSurvey | undefined): Partial<PlacedBuilding> {
  if (!survey) return {};
  switch (type) {
    case "farm": return survey.soil ? { soil: survey.soil } : {};
    case "mine": return survey.deposit ? { deposit: survey.deposit, mineResource: richestMineral(survey.deposit) } : {};
    case "logging-camp": return survey.timber !== undefined ? { timber: survey.timber, timberCapacity: survey.timber } : {};
    case "fishermans-wharf": return survey.fishing !== undefined ? { fishing: survey.fishing } : {};
    case "ranch": return { livestock: startingLivestock, ...(survey.rain === undefined ? {} : { pasture: 1, rain: survey.rain }) };
    default: return {};
  }
}
