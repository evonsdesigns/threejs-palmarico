import { buildings, planCitizenAssignments, type BuildingDefinition, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { buildingWage } from "./employment";
import { households } from "./households";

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

export function isHome(type: BuildingType): boolean {
  return housingQuality[type] !== undefined;
}

export function buildingRent(building: Pick<PlacedBuilding, "type" | "rent">): number {
  return building.type === "shack" ? 0 : building.rent ?? defaultRents[building.type] ?? 0;
}

type MarketState = Pick<GameSnapshot, "housingMode" | "lifeMode" | "citizenIds" | "citizenProfiles" | "citizenWorkplaces" | "placed">;

/** Resident-index household groups with the rent each can afford, for market housing. */
export function housingMarket(state: MarketState): { groups: number[][]; budgets: number[] } | undefined {
  if (state.housingMode !== "market") return undefined;
  const indices = new Map(state.citizenIds.map((id, index) => [id, index]));
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const groups = state.lifeMode === "families" ? households(state) : state.citizenIds.map((id) => [id]);
  return {
    groups: groups.map((group) => group.map((id) => indices.get(id)!)),
    budgets: groups.map((group) => householdBudget(state, group, sites)),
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
  groups: readonly (readonly number[])[], budgets: readonly number[]) {
  const homes: (number | undefined)[] = Array.from({ length: population }, () => undefined);
  const free = new Map<number, number>();
  const rented = placed.flatMap((building, index) => !building.underConstruction && building.type !== "shack" && defs[index].housing ? [index] : [])
    .sort((a, b) => (housingQuality[placed[b].type] ?? 0) - (housingQuality[placed[a].type] ?? 0) || a - b);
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
  return housingQuality[state.placed[home].type] ?? 0;
}

export function housingName(type: BuildingType) {
  return buildings.find((item) => item.id === type)!.name;
}

const homeCache = new WeakMap<GameSnapshot, Map<number, number | null>>();

/** A citizen's housing satisfaction, planning homes once per snapshot. */
export function citizenHousingSatisfaction(state: GameSnapshot, citizenId: number): number | null {
  if (state.housingMode !== "market") return null;
  let homes = homeCache.get(state);
  if (!homes) {
    const plans = planCitizenAssignments(state);
    homes = new Map(state.citizenIds.map((id, index) => [id, plans[index].home]));
    homeCache.set(state, homes);
  }
  return housingSatisfaction(state, homes.get(citizenId) ?? null);
}
