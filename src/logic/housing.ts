import { definitionOf } from "./building-form";
import { buildings, planCitizenAssignments, type BuildingDefinition, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { citizenWage } from "./employment";
import { households } from "./households";
import { homeDesirability, neighborhoodOf } from "./neighborhood";
import { homeAffiliation, type HomeAffiliation } from "./politics";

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

type MarketState = Pick<GameSnapshot, "housingMode" | "lifeMode" | "citizenIds" | "citizenProfiles" | "citizenWorkplaces" | "placed" | "buildingOperation" | "month" | "year">;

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
    if (building) wages += citizenWage(state.citizenProfiles[id], building);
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

/** Appeal lost per world unit between a home and its household's workplaces, and the most it can cost. */
const commuteCost = 0.08;
const maxCommute = 20;
/** Appeal lost when the rent takes all a household can spare. */
const rentCost = 10;
/** Appeal gained by living beside what the household believes in, fading out over this distance. */
const affiliationPull = 15;
const affiliationReach = 160;
const affiliationPlaces: Partial<Record<HomeAffiliation, ReadonlySet<BuildingType>>> = {
  religious: new Set<BuildingType>(["church", "cathedral"]),
  intellectuals: new Set<BuildingType>(["high-school", "college"]),
  militarists: new Set<BuildingType>(["army-base", "guard-station"]),
};

/**
 * What one household makes of a home: its quality and surroundings, less the rent and the
 * walk to work, plus what its adults believe in: a church nearby for the devout, a beautiful
 * spot for environmentalists. All weights are estimates.
 */
function householdAppeal(state: MarketState, members: readonly number[], budget: number, desirability: readonly number[],
  sites: ReadonlyMap<number, PlacedBuilding>): (index: number) => number {
  const workplaces = members.flatMap((id) => sites.get(state.citizenWorkplaces[id] ?? -1) ?? []);
  const places: PlacedBuilding[][] = [];
  let green = 0;
  let believers = 0;
  for (const id of members) {
    const faction = homeAffiliation(state, id);
    if (!faction) continue;
    believers++;
    if (faction === "environmentalists") green++;
    else places.push(state.placed.filter((building) => !building.underConstruction && affiliationPlaces[faction]!.has(building.type)));
  }
  const known = new Map<number, number>();
  return (index) => {
    let appeal = known.get(index);
    if (appeal !== undefined) return appeal;
    const home = state.placed[index];
    const distance = (place: PlacedBuilding) => Math.hypot(place.x - home.x, place.z - home.z);
    appeal = desirability[index];
    const rent = buildingRent(home);
    if (rent > 0) appeal -= rentCost * Math.min(1, rent / Math.max(budget, 1));
    if (workplaces.length) appeal -= Math.min(maxCommute, commuteCost * workplaces.reduce((sum, place) => sum + distance(place), 0) / workplaces.length);
    if (believers) {
      const pull = places.reduce((sum, near) => sum + Math.max(0, 1 - Math.min(...near.map(distance)) / affiliationReach), 0) * affiliationPull;
      const beauty = green ? green * Math.max(-affiliationPull, Math.min(affiliationPull, neighborhoodOf(state, index).environment)) : 0;
      appeal += (pull + beauty) / believers;
    }
    known.set(index, appeal);
    return appeal;
  };
}

/** A household in a rented home moves only for one this much more appealing (shack dwellers take any better home). */
export const upgradeMargin = 8;

/**
 * Who lives where, by citizen ID (building ID, or null for nobody's home). Homes are kept:
 * a household stays in the home it moved into until it is torn down or overfull, or the
 * household can no longer afford the rent. With `upgrade` (the monthly look at the market)
 * households that can afford a home that suits them clearly better, with room for them, move,
 * richest first. Newcomers and anyone without a home take the one they like best, then a
 * free shack, then shacks split across members; whoever is left waits for a new shack.
 */
export function settleHomes(state: MarketState & Partial<Pick<GameSnapshot, "citizenHomes">>, options: { upgrade: boolean }): Record<number, number | null> {
  const market = housingMarket(state);
  const result: Record<number, number | null> = Object.fromEntries(state.citizenIds.map((id) => [id, null]));
  if (!market) return result;
  const defs = state.placed.map(definitionOf);
  const indexById = new Map(state.placed.map((building, index) => [building.id, index]));
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const free = new Map<number, number>();
  state.placed.forEach((building, index) => {
    if (!building.underConstruction && isHome(building.type) && defs[index].housing > 0) free.set(index, defs[index].housing);
  });
  const rented = [...free.keys()].filter((index) => state.placed[index].type !== "shack");
  const shacks = [...free.keys()].filter((index) => state.placed[index].type === "shack");
  const groups = market.groups.map((group) => group.map((resident) => state.citizenIds[resident]));
  const affordable = (index: number, budget: number) => buildingRent(state.placed[index]) <= budget + 1e-9;
  /** The home a household likes best among those with room that it can afford. */
  const favourite = (group: number, among: readonly number[], accept: (index: number, appeal: (index: number) => number) => boolean = () => true) => {
    const appeal = householdAppeal(state, groups[group], market.budgets[group], market.desirability, sites);
    let best: number | undefined;
    for (const index of among) {
      if (free.get(index)! < groups[group].length || !affordable(index, market.budgets[group]) || !accept(index, appeal)) continue;
      if (best === undefined || appeal(index) > appeal(best)) best = index;
    }
    return best;
  };
  const homeOf = new Map<number, number>();
  const moveIn = (group: number, index: number) => {
    homeOf.set(group, index);
    free.set(index, free.get(index)! - groups[group].length);
  };
  const previous = (group: number) => {
    for (const id of groups[group]) {
      const buildingId = state.citizenHomes?.[id];
      const index = buildingId === null || buildingId === undefined ? undefined : indexById.get(buildingId);
      if (index !== undefined && free.has(index)) return index;
    }
    return undefined;
  };
  // Long-standing households (lowest citizen IDs) hold on to their homes first.
  const seniority = groups.map((_, index) => index).sort((a, b) => Math.min(...groups[a]) - Math.min(...groups[b]));
  const seeking: number[] = [];
  const fallback = new Map<number, number>();
  for (const group of seniority) {
    const home = previous(group);
    if (home === undefined) { seeking.push(group); continue; }
    if (free.get(home)! >= groups[group].length && affordable(home, market.budgets[group])) moveIn(group, home);
    else {
      if (affordable(home, market.budgets[group])) fallback.set(group, home);
      seeking.push(group);
    }
  }
  const byBudget = (a: number, b: number) => market.budgets[b] - market.budgets[a] || a - b;
  if (options.upgrade) {
    for (const group of [...homeOf.keys()].sort(byBudget)) {
      const current = homeOf.get(group)!;
      const size = groups[group].length;
      // Anyone in a shack takes a better rented home; others move only for a clear step up.
      const shack = state.placed[current].type === "shack";
      const better = favourite(group, rented, (index, appeal) => index !== current
        && (shack ? market.desirability[index] > market.desirability[current] : appeal(index) >= appeal(current) + upgradeMargin));
      if (better === undefined) continue;
      free.set(current, free.get(current)! + size);
      moveIn(group, better);
    }
  }
  for (const group of seeking.sort(byBudget)) {
    const home = favourite(group, rented) ?? favourite(group, shacks);
    if (home !== undefined) { moveIn(group, home); continue; }
    // No home fits everyone: as many as fit stay in the old home, the rest spread over shacks.
    const kept = fallback.get(group);
    for (const id of groups[group]) {
      const room = kept !== undefined && free.get(kept)! > 0 ? kept : shacks.find((index) => free.get(index)! > 0);
      if (room === undefined) break;
      result[id] = state.placed[room].id;
      free.set(room, free.get(room)! - 1);
    }
  }
  for (const [group, index] of homeOf) for (const id of groups[group]) result[id] = state.placed[index].id;
  return result;
}

/** Resident-indexed home building indices from `citizenHomes`, for market islands that track them. */
export function ownedHomes(state: Pick<GameSnapshot, "housingMode" | "citizenIds" | "placed"> & Partial<Pick<GameSnapshot, "citizenHomes">>): (number | undefined)[] | undefined {
  if (state.housingMode !== "market" || !state.citizenHomes) return undefined;
  const indexById = new Map(state.placed.map((building, index) => [building.id, index]));
  return state.citizenIds.map((id) => {
    const buildingId = state.citizenHomes![id];
    return buildingId === null || buildingId === undefined ? undefined : indexById.get(buildingId);
  });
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
