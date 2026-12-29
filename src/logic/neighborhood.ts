import { isPlant, maxLocalPlanting, plantBeauty, plantingBeauty } from "./landscaping";
import { effectOf } from "./building-form";
import type { BuildingType, GameSnapshot, PlacedBuilding } from "./game";
import { homeQuality } from "./housing";
import { smokeDrift, windVector } from "./climate";
import { policyCrime, trainingFactor } from "./building-policies";
import { basePollution, pollutionFactor } from "./pollution";

/**
 * What a home's surroundings feel like: crime from rowdy or crowded buildings minus
 * nearby policing, beauty minus pollution, and the loss of liberty from security
 * buildings next door. The strategy guide notes crime and pollution radiate about ten
 * shack lengths; the weights and radii here are Palmarico estimates.
 */
export const neighborhoodRadius = 40;
export const policingRadius = 60;

export const crimeSources: Partial<Record<BuildingType, number>> = {
  shack: 2, bunkhouse: 3, tenement: 8, pub: 4, cabaret: 4, nightclub: 6, casino: 8, dock: 3,
};
export const factoryPollution: Partial<Record<BuildingType, number>> = {
  "rum-distillery": 6, "cigar-factory": 5, cannery: 6, "lumber-mill": 5, "furniture-factory": 4, "jewelry-factory": 3,
};
export const policing: Partial<Record<BuildingType, number>> = { "police-station": 25, "guard-station": 6, "army-base": 10 };
const securityPressure: Partial<Record<BuildingType, number>> = {
  "police-station": 10, "guard-station": 5, "army-base": 12, prison: 6, armory: 4,
};

export interface Neighborhood {
  crime: number;
  pollution: number;
  beauty: number;
  /** Beauty minus pollution. */
  environment: number;
  /** Negative when security buildings watch the street. */
  liberty: number;
}

type Area = Pick<GameSnapshot, "placed" | "buildingOperation"> & Partial<Pick<GameSnapshot, "wind">>;

/** Beauty lost beside pasture grazed down to dirt. */
const overgrazed = 5;
const falloff = (distance: number, radius: number) => Math.max(0, 1 - distance / radius);

export function neighborhoodAt(state: Area, index: number): Neighborhood {
  const home = state.placed[index];
  return neighborhoodAtPoint(state, home.x, home.z, index);
}

/** The same measures at any spot on the island (used by the info overlays). `exclude` skips one building. */
export function neighborhoodAtPoint(state: Area, x: number, z: number, exclude = -1): Neighborhood {
  const home = { x, z };
  const index = exclude;
  let crime = 0;
  let police = 0;
  let pollution = 0;
  let beauty = 0;
  let planting = 0;
  let pressure = 0;
  const wind = state.wind === null || state.wind === undefined ? { x: 0, z: 0 } : windVector(state.wind);
  state.placed.forEach((building, other) => {
    if (other === index || building.underConstruction || building.type === "road") return;
    const distance = Math.hypot(building.x - home.x, building.z - home.z);
    const near = falloff(distance, neighborhoodRadius);
    const operating = state.buildingOperation[other] ?? 0;
    // Smoke settles downwind of its source.
    const smoke = falloff(Math.hypot(building.x + wind.x * smokeDrift - home.x, building.z + wind.z * smokeDrift - home.z), neighborhoodRadius);
    pollution += (basePollution(building) + (factoryPollution[building.type] ?? 0) * pollutionFactor(building) * operating) * smoke;
    if (near > 0) {
      crime += Math.max(0, (crimeSources[building.type] ?? 0) + policyCrime(building) * operating) * near;
      if (isPlant(building.type)) planting += plantBeauty[building.type] * near;
      else beauty += ((effectOf(building).beauty ?? 0) - overgrazed * (1 - (building.pasture ?? 1))) * near;
      pressure += (building.development === "dungeon" ? 6 : securityPressure[building.type] ?? 0) * near * (building.type === "prison" ? 1 : operating * trainingFactor(building));
    }
    police += (policing[building.type] ?? 0) * trainingFactor(building) * falloff(distance, policingRadius) * operating;
  });
  beauty += plantingBeauty(planting, maxLocalPlanting);
  crime = Math.max(0, crime - police);
  const round = (value: number) => Math.round(value * 10) / 10;
  return { crime: round(crime), pollution: round(pollution), beauty: round(beauty), environment: round(beauty - pollution), liberty: pressure > 0 ? -round(pressure) : 0 };
}

// Keyed by the building and operation arrays, which are replaced whenever either changes.
const cache = new WeakMap<object, WeakMap<object, Map<number, Neighborhood>>>();

/** Neighborhood of a home, cached per buildings-and-operation pair. */
export function neighborhoodOf(state: Area, index: number): Neighborhood {
  let byOperation = cache.get(state.placed);
  if (!byOperation) cache.set(state.placed, byOperation = new WeakMap());
  let byIndex = byOperation.get(state.buildingOperation);
  if (!byIndex) byOperation.set(state.buildingOperation, byIndex = new Map());
  let result = byIndex.get(index);
  if (!result) byIndex.set(index, result = neighborhoodAt(state, index));
  return result;
}

/** Respect change from living here, bounded to ±8. */
/** Respect change from a home's surroundings, scaled by personal safety/environment/liberty priorities when given. */
export function neighborhoodAdjustment(area: Neighborhood, weights?: { safety: number; environment: number; liberty: number }): number {
  const limit = weights ? 10 : 8;
  return Math.max(-limit, Math.min(limit, -area.crime * 0.25 * (weights?.safety ?? 1) + area.environment * 0.2 * (weights?.environment ?? 1)
    + area.liberty * 0.15 * (weights?.liberty ?? 1)));
}

/** How attractive a home is to households choosing where to live. */
export function homeDesirability(state: Area, index: number, building: PlacedBuilding = state.placed[index]): number {
  const area = neighborhoodOf(state, index);
  return homeQuality(building) + area.environment * 0.5 - area.crime * 0.5 + area.liberty * 0.2;
}
