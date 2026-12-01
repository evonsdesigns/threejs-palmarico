import type { BuildingType, PlacedBuilding } from "./game";

/**
 * Working conditions for laborers, from the manual: industries start as a Sweat shop;
 * Easy-does-it lowers output but improves job satisfaction. Construction offices can be
 * set too (teamsters have their own work modes). Rates are Palmarico estimates.
 */
export const workConditions = ["sweatshop", "easy"] as const;
export type WorkCondition = typeof workConditions[number];

export const workConditionDetails: Record<WorkCondition, { name: string; output: number; satisfaction: number; description: string }> = {
  sweatshop: { name: "Sweat shop", output: 1, satisfaction: 0, description: "Full output; workers put up with it." },
  easy: { name: "Easy-does-it", output: 0.8, satisfaction: 15, description: "20% less output, but workers are happier with the job (+15 job satisfaction)." },
};

const laborTypes: ReadonlySet<BuildingType> = new Set<BuildingType>([
  "farm", "ranch", "mine", "logging-camp", "fishermans-wharf", "construction-office",
  "cigar-factory", "rum-distillery", "lumber-mill", "furniture-factory", "cannery", "jewelry-factory",
]);

/** Whether a building's working conditions can be set. */
export function hasWorkConditions(type: BuildingType): boolean {
  return laborTypes.has(type);
}

export function workConditionOf(building: Pick<PlacedBuilding, "type" | "workConditions">): WorkCondition {
  return hasWorkConditions(building.type) ? building.workConditions ?? "sweatshop" : "sweatshop";
}

/** Output share under the building's conditions (1 for buildings without them). */
export function workConditionOutput(building: Pick<PlacedBuilding, "type" | "workConditions">): number {
  return workConditionDetails[workConditionOf(building)].output;
}

/** Job satisfaction bonus for the building's workers. */
export function workConditionSatisfaction(building: Pick<PlacedBuilding, "type" | "workConditions">): number {
  return workConditionDetails[workConditionOf(building)].satisfaction;
}
