import { buildingEffects } from "./building-effects";
import { hasPolicy } from "./building-policies";
import { upgradePollution } from "./building-upgrades";
import type { PlacedBuilding } from "./game";

/** Share of its usual smoke a building puts out, given its fuel and filters. */
export function pollutionFactor(building: Pick<PlacedBuilding, "type" | "policy" | "upgrades">): number {
  return (hasPolicy(building, "gas") ? 0.4 : hasPolicy(building, "clean-waste") ? 0 : 1) * upgradePollution(building);
}

export function basePollution(building: Pick<PlacedBuilding, "type" | "policy" | "upgrades">): number {
  return (buildingEffects[building.type].pollution ?? 0) * pollutionFactor(building);
}
