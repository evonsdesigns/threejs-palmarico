import { buildings, type BuildingDefinition, type BuildingType, type PlacedBuilding } from "./game";
import { buildingEffects, type BuildingEffect } from "./building-effects";
import { hasPolicy } from "./building-policies";

/**
 * Buildings whose jobs, rooms and visitors depend on what has been made of them: the
 * Colonial Fort's one permanent development, and a condominium let to tourists. Everything
 * that counts workers, homes, beds or seats asks here rather than reading the type.
 */
export const developmentIds = ["museum", "dungeon", "dig"] as const;
export type DevelopmentId = typeof developmentIds[number];
export interface Development {
  name: string;
  cost: number;
  summary: string;
  definition: Partial<BuildingDefinition>;
  effect: BuildingEffect;
}
export const developments: Record<DevelopmentId, Development> = {
  museum: { name: "Museum", cost: 2500, summary: "3 teachers show 12 visitors around (quality 55)", definition: { name: "Fort Museum", jobs: 3, upkeep: 25 }, effect: { capacity: 12, quality: 55, attraction: 8, education: "high-school" } },
  dungeon: { name: "Dungeon", cost: 2000, summary: "3 soldiers guard 9 cells; allows Capture", definition: { name: "Fort Dungeon", jobs: 3, upkeep: 25 }, effect: { capacity: 0 } },
  dig: { name: "Artifact Dig", cost: 1500, summary: "2 professors dig for 6 visitors (quality 45)", definition: { name: "Fort Dig", jobs: 2, upkeep: 20 }, effect: { capacity: 6, quality: 45, attraction: 5, education: "college" } },
};
export const dungeonCells = 9;

type Formed = Pick<PlacedBuilding, "type" | "policy" | "development">;
const definitions = new Map<string, BuildingDefinition>();
const timeShareEffect: BuildingEffect = { beds: 8, bedRate: 110, quality: 70, attraction: 1 };

export function isTimeShare(building: Pick<PlacedBuilding, "type" | "policy">): boolean {
  return building.type === "condominium" && hasPolicy(building, "time-share");
}

const sites = new WeakMap<object, Map<number, unknown>>();
/** The building with an ID, looked up once for each list of buildings. */
export function siteOf<T extends { id: number }>(placed: readonly T[], id: number): T | undefined {
  let known = sites.get(placed);
  if (!known) sites.set(placed, known = new Map(placed.map((building) => [building.id, building])));
  return known.get(id) as T | undefined;
}

export function definitionOf(building: Formed): BuildingDefinition {
  const form = building.development ?? (isTimeShare(building) ? "time-share" : "");
  const key = form ? `${building.type}:${form}` : building.type;
  let definition = definitions.get(key);
  if (!definition) {
    const base = buildings.find((item) => item.id === building.type)!;
    definition = building.development ? { ...base, ...developments[building.development].definition, description: `${developments[building.development].summary}.` }
      : form ? { ...base, housing: 0, jobs: 2 } : base;
    definitions.set(key, definition);
  }
  return definition;
}

export function effectOf(building: Formed): BuildingEffect {
  if (building.development) {
    const { effect } = developments[building.development];
    return building.development === "dig" && hasPolicy(building, "auction") ? { ...effect, capacity: 0, attraction: 0 } : effect;
  }
  return isTimeShare(building) ? timeShareEffect : buildingEffects[building.type];
}

export const lodgingTypes: BuildingType[] = ["hotel", "luxury-hotel", "cheap-motel", "beach-villa", "bungalow"];
