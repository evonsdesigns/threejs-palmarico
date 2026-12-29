import type { BuildingType, PlacedBuilding } from "./game";

/**
 * Plants: cheap one-tile greenery set down at once by hand. They need no upkeep, never
 * stand in anyone's way and give up their ground to any building put there. Each adds a
 * little beauty, and a bed of a hundred flowers is not a hundred times as lovely as one.
 */
export const plantTypes = ["flowers", "hedgerow", "shrubs", "shade-tree", "palm-tree"] as const satisfies readonly BuildingType[];
export type PlantType = typeof plantTypes[number];
export const plantBeauty: Record<PlantType, number> = { flowers: 0.5, hedgerow: 0.4, shrubs: 0.5, "shade-tree": 0.8, "palm-tree": 0.9 };

const plants: ReadonlySet<BuildingType> = new Set(plantTypes);
export function isPlant(type: BuildingType): type is PlantType {
  return plants.has(type);
}

/** Most beauty planting alone can bring to the whole island, and to one spot. */
export const maxIslandPlanting = 10;
export const maxLocalPlanting = 5;
/** Adds up planting with diminishing returns towards `most`. */
export function plantingBeauty(sum: number, most: number): number {
  return most * (1 - Math.exp(-sum / most));
}

export function islandPlanting(placed: readonly Pick<PlacedBuilding, "type">[]): number {
  return plantingBeauty(placed.reduce((sum, item) => sum + (isPlant(item.type) ? plantBeauty[item.type] / 2 : 0), 0), maxIslandPlanting);
}
