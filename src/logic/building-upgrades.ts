import type { BuildingType, MineResource, PlacedBuilding } from "./game";

/**
 * Paid industry upgrades from the original's building reference. Prices follow the manual
 * where it is legible; effects are its figures where readable and Palmarico estimates
 * otherwise. Upgrades marked with `power` add that load in MW and work only while the
 * building is powered.
 */
export interface UpgradeDefinition {
  id: string;
  building: BuildingType[];
  name: string;
  cost: number;
  /** Extra electricity the upgrade draws (MW); it does nothing without power. */
  power?: number;
  /** Output multiplier while working, optionally only for some mine resources. */
  output?: number;
  resources?: MineResource[];
  /** Job satisfaction added for the building's workers. */
  satisfaction?: number;
  /** Share of its pollution the building still makes. */
  pollution?: number;
  /** Logging camps: forest regrowth multiplier. */
  regrowth?: number;
  description: string;
}

export const upgradeDefinitions: readonly UpgradeDefinition[] = [
  { id: "toolshop", building: ["logging-camp"], name: "Toolshop", cost: 1500, output: 1.4, description: "Sharper tools cut each tree 40% faster (+40% output)." },
  { id: "horticulture-station", building: ["logging-camp"], name: "Horticulture Station", cost: 2000, regrowth: 2, description: "Cut areas regrow twice as fast." },
  { id: "crusher", building: ["mine"], name: "Crusher", cost: 1500, power: 5, output: 1.15, resources: ["iron"], description: "+15% iron per load. Needs 5 MW." },
  { id: "screener", building: ["mine"], name: "Screener", cost: 3000, power: 10, output: 1.1, resources: ["bauxite", "gold"], description: "+10% bauxite and gold per load. Needs 10 MW." },
  { id: "smokehouse", building: ["ranch"], name: "Smokehouse", cost: 2000, output: 1.2, description: "Smoked meat sells for 20% more (+20% output value)." },
  { id: "skylights", building: ["cigar-factory", "jewelry-factory"], name: "Skylights", cost: 3000, satisfaction: 15, description: "A brighter workshop: +15 job satisfaction." },
  { id: "jewelers-guild", building: ["jewelry-factory"], name: "Jeweler's Guild", cost: 5000, output: 1.1, description: "Shared training: +10% output (estimate)." },
  { id: "finishing-shop", building: ["jewelry-factory"], name: "Finishing Shop", cost: 16000, power: 10, output: 1.3, description: "Polishing and engraving: +30% output (estimate). Needs 10 MW." },
  { id: "mulching-machinery", building: ["lumber-mill", "furniture-factory"], name: "Mulching Machinery", cost: 10000, power: 15, output: 1.2, description: "+20% worker production. Needs 15 MW." },
  { id: "flash-freezer", building: ["cannery"], name: "Flash Freezer", cost: 3500, power: 10, output: 1.2, description: "Frozen goods keep their value: +20% output (estimate). Needs 10 MW." },
];

export const upgradeIds = upgradeDefinitions.map((upgrade) => upgrade.id);

export function upgradesFor(type: BuildingType): UpgradeDefinition[] {
  return upgradeDefinitions.filter((upgrade) => upgrade.building.includes(type));
}

export function upgradeById(id: string): UpgradeDefinition | undefined {
  return upgradeDefinitions.find((upgrade) => upgrade.id === id);
}

function installed(building: Pick<PlacedBuilding, "upgrades">): UpgradeDefinition[] {
  return (building.upgrades ?? []).flatMap((id) => upgradeById(id) ?? []);
}

/** Extra MW drawn by a building's powered upgrades. */
export function upgradePowerDemand(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((sum, upgrade) => sum + (upgrade.power ?? 0), 0);
}

/** Output multiplier from installed upgrades; powered ones need `powered`. */
export function upgradeOutput(building: Pick<PlacedBuilding, "upgrades" | "mineResource">, powered: boolean): number {
  return installed(building).reduce((product, upgrade) => {
    if (!upgrade.output || (upgrade.power && !powered)) return product;
    if (upgrade.resources && !upgrade.resources.includes(building.mineResource ?? "gold")) return product;
    return product * upgrade.output;
  }, 1);
}

export function upgradeSatisfaction(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((sum, upgrade) => sum + (upgrade.satisfaction ?? 0), 0);
}

/** Share of the usual pollution left after filters. */
export function upgradePollution(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((product, upgrade) => product * (upgrade.pollution ?? 1), 1);
}

export function upgradeRegrowth(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((product, upgrade) => product * (upgrade.regrowth ?? 1), 1);
}
