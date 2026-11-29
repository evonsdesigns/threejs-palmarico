import { buildings, planCitizenAssignments, type BuildingDefinition, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { buildingWage } from "./employment";
import { households } from "./households";
import { homeDesirability } from "./neighborhood";

/**
 * Housing market: rent, quality and affordability.
 *
 * Quality, default rents and the affordability rule are Palmarico estimates; the
 * references describe settable rent and better homes for wealthier residents but
 * give no formulas.
 */
export const housingModes = ["capacity", "market"] as const;
export type HousingMode = typeof housingModes[number];

export const housingQuality: Partial<Record<BuildingType, number>> = {
  shack: 15, bunkhouse: 20, tenement: 25, "country-house": 45, house: 50, apartment: 55, condominium: 70, "luxury-house": 90,
};
export const defaultRents: Partial<Record<BuildingType, number>> = {
  shack: 0, bunkhouse: 1, tenement: 2, "country-house": 3, house: 4, apartment: 5, condominium: 8, "luxury-house": 15,
};
export const maxRent = 30;
/** Households spend up to this share of monthly wages on rent... */
export const rentShareOfWages = 0.3;
/** ...plus savings spread over this many months. */
export const savingsMonths = 12;

export const maintenanceModes = ["low", "normal", "high"] as const;
export type MaintenanceMode = typeof maintenanceModes[number];
export const maintenanceDetails: Record<MaintenanceMode, { name: string; quality: number; upkeep: number }> = {
  low: { name: "Minimal upkeep", quality: -10, upkeep: 0.5 },
  normal: { name: "Normal upkeep", quality: 0, upkeep: 1 },
  high: { name: "Well kept", quality: 10, upkeep: 1.75 },
};
/** Modern amenities: a one-time upgrade costing half the home's price. */
export const amenityQuality = 15;
export const amenityUpkeep = 1.25;
export const amenityCostShare = 0.5;

export function isHome(type: BuildingType): boolean {
  return housingQuality[type] !== undefined;
}

/** Effective quality after maintenance and upgrades, 0-100. Shacks cannot be improved. */
export function homeQuality(building: Pick<PlacedBuilding, "type" | "maintenance" | "amenities">): number {
  const base = housingQuality[building.type] ?? 0;
  if (building.type === "shack") return base;
  const quality = base + maintenanceDetails[building.maintenance ?? "normal"].quality + (building.amenities ? amenityQuality : 0);
  return Math.max(0, Math.min(100, quality));
}

/** Upkeep multiplier from a home's maintenance and amenities. */
export function homeUpkeepMultiplier(building: Pick<PlacedBuilding, "type" | "maintenance" | "amenities">): number {
  if (!isHome(building.type) || building.type === "shack") return 1;
  return maintenanceDetails[building.maintenance ?? "normal"].upkeep * (building.amenities ? amenityUpkeep : 1);
}

export function buildingRent(building: Pick<PlacedBuilding, "type" | "rent">): number {
  return building.type === "shack" ? 0 : building.rent ?? defaultRents[building.type] ?? 0;
}

type MarketState = Pick<GameSnapshot, "housingMode" | "lifeMode" | "citizenIds" | "citizenProfiles" | "citizenWorkplaces" | "placed" | "buildingOperation">;

/** Resident-index household groups with the rent each can afford, for market housing. */
export function housingMarket(state: MarketState): { groups: number[][]; budgets: number[]; desirability: number[] } | undefined {
  if (state.housingMode !== "market") return undefined;
  const indices = new Map(state.citizenIds.map((id, index) => [id, index]));
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const groups = state.lifeMode === "families" ? households(state) : state.citizenIds.map((id) => [id]);
  return {
    groups: groups.map((group) => group.map((id) => indices.get(id)!)),
    budgets: groups.map((group) => householdBudget(state, group, sites)),
    desirability: state.placed.map((building, index) => isHome(building.type) ? homeDesirability(state, index) : 0),
  };
}

/** Monthly rent a household can afford: a share of wages plus a slice of savings. */
export function householdBudget(state: Pick<GameSnapshot, "citizenProfiles" | "citizenWorkplaces">, members: readonly number[],
  sites: ReadonlyMap<number, PlacedBuilding>): number {
  let wages = 0;
  let savings = 0;
  for (const id of members) {
    const workplace = state.citizenWorkplaces[id];
    const building = workplace === null || workplace === undefined ? undefined : sites.get(workplace);
    if (building) wages += buildingWage(building);
    savings += state.citizenProfiles[id].wealth;
  }
  return wages * rentShareOfWages + savings / savingsMonths;
}

/**
 * Richest households choose first: the best home with room for all members whose rent
 * they can afford, else a free shack, else shacks split across members. Unhoused
 * residents are left undefined (the scene builds shacks for them).
 */
export function marketHomes(placed: readonly PlacedBuilding[], defs: readonly BuildingDefinition[], population: number,
  groups: readonly (readonly number[])[], budgets: readonly number[], desirability?: readonly number[]) {
  const appeal = (index: number) => desirability?.[index] ?? homeQuality(placed[index]);
  const homes: (number | undefined)[] = Array.from({ length: population }, () => undefined);
  const free = new Map<number, number>();
  const rented = placed.flatMap((building, index) => !building.underConstruction && building.type !== "shack" && defs[index].housing ? [index] : [])
    .sort((a, b) => appeal(b) - appeal(a) || a - b);
  const shacks = placed.flatMap((building, index) => building.type === "shack" ? [index] : []);
  for (const index of [...rented, ...shacks]) free.set(index, defs[index].housing);
  const order = groups.map((_, index) => index).sort((a, b) => budgets[b] - budgets[a] || a - b);
  for (const position of order) {
    const group = groups[position];
    const home = rented.find((index) => free.get(index)! >= group.length && buildingRent(placed[index]) <= budgets[position] + 1e-9)
      ?? shacks.find((index) => free.get(index)! >= group.length);
    if (home !== undefined) {
      group.forEach((resident) => { homes[resident] = home; });
      free.set(home, free.get(home)! - group.length);
      continue;
    }
    for (const resident of group) {
      const shack = shacks.find((index) => free.get(index)! > 0);
      if (shack === undefined) break;
      homes[resident] = shack;
      free.set(shack, free.get(shack)! - 1);
    }
  }
  return homes;
}

/** Residents with no home of their own (sleeping at the palace); the scene builds shacks for them. */
export function shelterShortfall(state: Pick<GameSnapshot, "housing" | "population" | "housingMode" | "placed">, homes: readonly (number | null)[]): number {
  if (state.housingMode !== "market") return Math.max(0, state.population - state.housing);
  return homes.filter((home) => home === null || !isHome(state.placed[home].type)).length;
}

/** Personal housing satisfaction from home quality; null on capacity-only islands. */
export function housingSatisfaction(state: Pick<GameSnapshot, "housingMode" | "placed">, home: number | null): number | null {
  if (state.housingMode !== "market") return null;
  if (home === null) return 0;
  return isHome(state.placed[home].type) ? homeQuality(state.placed[home]) : 0;
}

export function housingName(type: BuildingType) {
  return buildings.find((item) => item.id === type)!.name;
}

const homeCache = new WeakMap<GameSnapshot, Map<number, number | null>>();

/** A citizen's housing satisfaction, planning homes once per snapshot. */
export function citizenHousingSatisfaction(state: GameSnapshot, citizenId: number): number | null {
  if (state.housingMode !== "market") return null;
  return housingSatisfaction(state, citizenHome(state, citizenId));
}

/** A citizen's planned home index, planning once per snapshot. */
export function citizenHome(state: GameSnapshot, citizenId: number): number | null {
  let homes = homeCache.get(state);
  if (!homes) {
    const plans = planCitizenAssignments(state);
    homes = new Map(state.citizenIds.map((id, index) => [id, plans[index].home]));
    homeCache.set(state, homes);
  }
  return homes.get(citizenId) ?? null;
}
