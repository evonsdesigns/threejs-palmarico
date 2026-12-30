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
  /** Mines: the output multiplier for each resource it helps. */
  outputs?: Partial<Record<MineResource, number>>;
  /** Raw material used per load made. */
  input?: number;
  /** What the factory makes instead (see `productFor` in inventory.ts), and what the change does to its price. */
  value?: number;
  /** How fast the staff gain experience. */
  experience?: number;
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
  { id: "crusher", building: ["mine"], name: "Crusher", cost: 1500, power: 5, outputs: { iron: 1.15, bauxite: 1.3 }, description: "+15% iron, +30% bauxite. Needs 5 MW." },
  { id: "screener", building: ["mine"], name: "Screener", cost: 3000, power: 10, outputs: { iron: 1.1, bauxite: 1.1, gold: 1.2 }, description: "+10% iron and bauxite, +20% gold. Needs 10 MW." },
  { id: "separator", building: ["mine"], name: "Magnetic Separator", cost: 5000, power: 10, outputs: { iron: 1.4 }, description: "+40% iron. Needs 10 MW." },
  { id: "smokehouse", building: ["ranch"], name: "Smokehouse", cost: 2000, output: 1.2, description: "Smoked meat sells for 20% more (+20% output value)." },
  { id: "skylights", building: ["cigar-factory", "jewelry-factory"], name: "Skylights", cost: 3000, satisfaction: 15, description: "A brighter workshop: +15 job satisfaction." },
  { id: "jewelers-guild", building: ["jewelry-factory"], name: "Jeweler's Guild", cost: 5000, experience: 1.5, description: "Jewelers learn the trade 50% faster." },
  { id: "finishing-shop", building: ["jewelry-factory"], name: "Finishing Shop", cost: 16000, power: 10, value: 1.2, description: "Makes fine jewelry, worth 20% more. Needs 10 MW." },
  { id: "mulching-machinery", building: ["lumber-mill", "rum-distillery"], name: "Mulching Machinery", cost: 10000, power: 15, output: 1.2, description: "+20% worker production. Needs 15 MW." },
  { id: "flash-freezer", building: ["cannery"], name: "Flash Freezer", cost: 3500, power: 10, value: 1.25, description: "Turns coffee into freeze-dried coffee, worth 25% more. Needs 10 MW." },
  { id: "packing-house", building: ["cannery"], name: "Packing House", cost: 3000, output: 1.25, description: "+25% output." },
  { id: "climate-control", building: ["cigar-factory"], name: "Climate Control", cost: 4000, power: 10, input: 0.8, description: "20% less tobacco per load of cigars. Needs 10 MW." },
  { id: "auto-roller", building: ["cigar-factory"], name: "Auto-Roller", cost: 6000, power: 10, output: 1.5, value: 0.9, description: "+50% output, but machine-rolled cigars sell for 10% less. Needs 10 MW." },
  { id: "flavoring-facility", building: ["rum-distillery"], name: "Flavoring Facility", cost: 5000, power: 5, value: 1.2, description: "Makes spiced rum, worth 20% more. Needs 5 MW." },
  { id: "power-saw", building: ["lumber-mill"], name: "Power Saw", cost: 4000, power: 10, output: 1.3, description: "+30% output. Needs 10 MW." },
  { id: "log-debarker", building: ["lumber-mill"], name: "Log Debarker", cost: 2500, output: 1.25, input: 1.1, description: "+25% output, using 10% more logs." },
  { id: "sawdust-burner", building: ["lumber-mill"], name: "Sawdust Burner", cost: 1500, pollution: 0.5, description: "Halves the mill's pollution." },
  { id: "exhaust-fans", building: ["furniture-factory"], name: "Exhaust Fans", cost: 5000, power: 5, satisfaction: 15, description: "Clears the sawdust: +15 job satisfaction. Needs 5 MW." },
  { id: "machining-center", building: ["furniture-factory"], name: "Machining Center", cost: 8000, power: 15, output: 1.4, description: "+40% output. Needs 15 MW." },
  { id: "enhanced-terminal", building: ["airport"], name: "Enhanced Terminal", cost: 6000, description: "25% more tourists, who arrive in a better mood." },
  { id: "control-tower", building: ["airport"], name: "Control Tower", cost: 8000, power: 10, description: "50% more tourists. Needs 10 MW." },
  { id: "trucks", building: ["teamsters-office", "construction-office"], name: "Trucks", cost: 2500, description: "Teamsters carry 60% more; builders drive to their sites. Fastest on roads." },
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
    if (upgrade.power && !powered) return product;
    return product * (upgrade.output ?? 1) * (upgrade.outputs?.[building.mineResource ?? "gold"] ?? 1);
  }, 1);
}

export function upgradeSatisfaction(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((sum, upgrade) => sum + (upgrade.satisfaction ?? 0), 0);
}

/** Price multiplier of the product an upgrade makes. */
export function upgradeValue(id: string): number {
  return upgradeById(id)?.value ?? 1;
}

/** Raw material a factory uses per load it makes. */
export function upgradeInput(building: Pick<PlacedBuilding, "upgrades">, powered: boolean): number {
  return installed(building).reduce((product, upgrade) => upgrade.power && !powered ? product : product * (upgrade.input ?? 1), 1);
}

export function upgradeExperience(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((product, upgrade) => product * (upgrade.experience ?? 1), 1);
}

/** Whether an upgrade is installed and has the power it needs. */
export function upgradeWorks(building: Pick<PlacedBuilding, "upgrades">, id: string, powered: boolean): boolean {
  return Boolean(building.upgrades?.includes(id)) && (powered || !upgradeById(id)?.power);
}

/** Share of the usual pollution left after filters. */
export function upgradePollution(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((product, upgrade) => product * (upgrade.pollution ?? 1), 1);
}

export function upgradeRegrowth(building: Pick<PlacedBuilding, "upgrades">): number {
  return installed(building).reduce((product, upgrade) => product * (upgrade.regrowth ?? 1), 1);
}
