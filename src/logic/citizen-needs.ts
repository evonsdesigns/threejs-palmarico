import { effectOf } from "./building-form";
import { farmCropProduction, restaurantQuality, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { currentMonthIndex } from "./edicts";
import { servicePrice } from "./services";
import { pantryFor } from "./food";
import { formalWealth, isExclusive, policyQuality } from "./building-policies";

export const citizenNeedIds = ["food", "health", "religion", "entertainment"] as const;
export type CitizenNeed = typeof citizenNeedIds[number];
export interface CitizenNeeds {
  levels: Record<CitizenNeed, number>;
  lastVisits: Partial<Record<CitizenNeed, { month: number; buildingIndex: number | null; buildingId: number; buildingType: BuildingType }>>;
}
export interface CitizenServiceEvent {
  type: "service";
  citizenId: number;
  buildingIndex: number;
  need: CitizenNeed;
}

export const citizenNeedLabels: Record<CitizenNeed, string> = {
  food: "Food", health: "Health care", religion: "Religion", entertainment: "Entertainment",
};
const decay: Record<CitizenNeed, number> = { food: 4, health: 1, religion: 1.5, entertainment: 1.5 };
const importance: Record<CitizenNeed, number> = { food: 0.35, health: 0.25, religion: 0.2, entertainment: 0.2 };
const services: Partial<Record<BuildingType, readonly CitizenNeed[]>> = {
  farm: ["food"], ranch: ["food"], "fishermans-wharf": ["food"], market: ["food"],
  clinic: ["health"], hospital: ["health"], church: ["religion"], cathedral: ["religion"],
  restaurant: ["food", "entertainment"], "gourmet-restaurant": ["food", "entertainment"],
  pub: ["entertainment"], cabaret: ["entertainment"], "movie-theater": ["entertainment"],
  nightclub: ["entertainment"], casino: ["entertainment"], conservatory: ["entertainment"],
  "sports-complex": ["entertainment"], "duty-free-shop": ["entertainment"], "souvenir-shop": ["entertainment"],
};
const serviceLookups = new WeakMap<GameSnapshot, {
  citizenIndices: Map<number, number>;
  detained: Set<number>;
  providers: number[];
  /** Markets open with food to sell. */
  markets: number[];
}>();

function serviceLookup(state: GameSnapshot) {
  let lookup = serviceLookups.get(state);
  if (!lookup) {
    lookup = {
      citizenIndices: new Map(state.citizenIds.map((id, index) => [id, index])),
      detained: new Set(state.prisoners.map((entry) => entry.citizenId)),
      providers: state.placed.flatMap((building, index) =>
        citizenServiceNeeds(building).length && state.buildingOperation[index] > 0 ? [index] : []),
      markets: state.placed.flatMap((building, index) => building.type === "market" && state.buildingOperation[index] > 0
        && (state.housingMode !== "market" || (state.foodStocks?.[building.id] ?? 0) >= 1) ? [index] : []),
    };
    serviceLookups.set(state, lookup);
  }
  return lookup;
}

export function createCitizenNeeds(): CitizenNeeds {
  return { levels: { food: 80, health: 80, religion: 80, entertainment: 80 }, lastVisits: {} };
}

export function decayCitizenNeeds(needs: CitizenNeeds, foodConsumptionMultiplier: number, healthMultiplier = 1, churchMultiplier = 1): CitizenNeeds {
  return {
    ...needs,
    levels: {
      food: Math.max(0, needs.levels.food - decay.food * foodConsumptionMultiplier),
      health: Math.max(0, needs.levels.health - decay.health * healthMultiplier),
      religion: Math.max(0, needs.levels.religion - decay.religion * churchMultiplier),
      entertainment: Math.max(0, needs.levels.entertainment - decay.entertainment),
    },
  };
}

export function citizenWellbeing(needs: CitizenNeeds): number {
  return citizenNeedIds.reduce((sum, need) => sum + needs.levels[need] * importance[need], 0);
}

export function citizenServiceNeeds(building: PlacedBuilding): readonly CitizenNeed[] {
  if (building.type === "farm" && farmCropProduction[building.crop ?? "corn"].food === 0) return [];
  return services[building.type] ?? [];
}

export function buildingServiceQuality(state: GameSnapshot, buildingIndex: number, minimumQuality = 0): number {
  const building = state.placed[buildingIndex];
  if (!building) return 0;
  const base = building.type === "restaurant" ? restaurantQuality(building.tableSetting)
    : (effectOf(building).quality ?? 55) * (building.type === "sports-complex" ? state.modifiers.sportsQuality ?? 1 : 1);
  const quality = Math.max(base, minimumQuality);
  return Math.max(0, Math.min(100, quality + policyQuality(building) + state.buildingSkill[buildingIndex]));
}

/** Quality a varied larder adds to markets and restaurants: 4 for each food beyond the first, at most 12. */
export function dietBonus(state: Pick<GameSnapshot, "placed" | "buildingOperation">): number {
  const foods = new Set(state.placed.flatMap((building, index) => building.underConstruction || !(state.buildingOperation[index] > 0) ? []
    : building.type === "farm" && farmCropProduction[building.crop ?? "corn"].food > 0 ? [building.crop ?? "corn"]
    : building.type === "ranch" ? ["meat"] : building.type === "fishermans-wharf" ? ["fish"] : []));
  return Math.min(12, Math.max(0, foods.size - 1) * 4);
}

export function citizenServiceQuality(state: GameSnapshot, buildingIndex: number, need: CitizenNeed): number {
  const building = state.placed[buildingIndex];
  if (!building || !citizenServiceNeeds(building).includes(need)) return 0;
  const quality = buildingServiceQuality(state, buildingIndex, need === "food" ? state.modifiers.foodQuality : 0);
  return need === "food" && building.type !== "farm" && building.type !== "ranch" && building.type !== "fishermans-wharf"
    ? Math.min(100, quality + dietBonus(state)) : quality;
}

/**
 * How satisfied a visit leaves someone: even a plain clinic or pub sees to most of what
 * they came for, and quality makes up the rest.
 */
export function visitSatisfaction(state: GameSnapshot, buildingIndex: number, need: CitizenNeed): number {
  const quality = citizenServiceQuality(state, buildingIndex, need);
  return quality > 0 ? 50 + quality / 2 : 0;
}

/**
 * Seats: how many visitors fit inside at once at current staffing. There are no queues
 * or monthly caps; a visitor who finds every seat taken goes somewhere else.
 */
export function citizenServiceCapacity(state: GameSnapshot, buildingIndex: number): number {
  const building = state.placed[buildingIndex];
  if (!building || !citizenServiceNeeds(building).length) return 0;
  const capacity = effectOf(building).capacity ?? (building.type === "market" ? 40 : 16);
  return Math.ceil(capacity * state.buildingOperation[buildingIndex]);
}

export function citizenServiceBlock(state: GameSnapshot, citizenId: number, buildingIndex: number, need: CitizenNeed): string | null {
  const lookup = serviceLookup(state);
  if (!lookup.citizenIndices.has(citizenId)) return "This citizen has left the island.";
  if (lookup.detained.has(citizenId)) return "Detained citizens cannot visit services.";
  const building = state.placed[buildingIndex];
  if (!building || !citizenServiceNeeds(building).includes(need)) return "This building cannot meet that need.";
  if (!(state.buildingOperation[buildingIndex] > 0)) return "Service unavailable: the building is closed, unstaffed or without required electricity.";
  if (need === "food" && state.food <= 0) return "No food is being produced for this service.";
  if (need === "food" && state.housingMode === "market" && pantryFor(state, building) === null) return "No food left here.";
  if (building.type === "pub" && building.dressCode === "upscale"
    && lookup.citizenIndices.get(citizenId)! >= Math.floor(state.population / 2)) return "This citizen cannot enter an upscale pub.";
  if (isExclusive(building) && (state.citizenProfiles[citizenId]?.wealth ?? 0) < formalWealth && state.citizenProfiles[citizenId]?.education !== "college") return "This citizen is turned away at the door.";
  const price = servicePrice(state, building);
  if (price > (state.citizenProfiles[citizenId]?.wealth ?? 0)) return `This citizen cannot afford the $${price} visit.`;
  const needs = state.citizenNeeds[citizenId];
  if (needs.lastVisits[need]?.month === currentMonthIndex(state)) return "This need has already been served this month.";
  if (visitSatisfaction(state, buildingIndex, need) <= needs.levels[need]) return "This service cannot improve the citizen's current satisfaction.";
  return null;
}

export function citizenServiceNeed(state: GameSnapshot, citizenId: number, buildingIndex: number): CitizenNeed | null {
  const building = state.placed[buildingIndex];
  if (!building) return null;
  const needs = state.citizenNeeds[citizenId];
  if (!needs) return null;
  let chosen: CitizenNeed | null = null;
  let best = 0;
  for (const need of citizenServiceNeeds(building)) {
    if (citizenServiceBlock(state, citizenId, buildingIndex, need)) continue;
    const benefit = (visitSatisfaction(state, buildingIndex, need) - needs.levels[need]) * importance[need];
    if (benefit > best) { best = benefit; chosen = need; }
  }
  return chosen;
}

/** People leave their work for a need that has fallen below this. */
export const pressingNeed = 50;
/** Already out, they see to every other need below this before heading home. */
export const outingNeed = 70;

/** People with a market this near leave the farms, ranches and wharves that supply it alone. */
export const marketReach = 180;

/** The best service to visit next; `below` keeps to needs that have fallen under that level. */
export function chooseCitizenService(state: GameSnapshot, citizenId: number, origin: { x: number; z: number }, excluded: ReadonlySet<number> = new Set(), below = Infinity): number | null {
  const lookup = serviceLookup(state);
  if (!lookup.citizenIndices.has(citizenId) || lookup.detained.has(citizenId)) return null;
  const marketNear = lookup.markets.some((index) => !excluded.has(index)
    && Math.hypot(state.placed[index].x - origin.x, state.placed[index].z - origin.z) <= marketReach);
  let chosen: number | null = null;
  let best = 0;
  for (const index of lookup.providers) {
    const building = state.placed[index];
    if (excluded.has(index) || marketNear && (building.type === "farm" || building.type === "ranch" || building.type === "fishermans-wharf")) continue;
    const need = citizenServiceNeed(state, citizenId, index);
    if (need === null || state.citizenNeeds[citizenId].levels[need] >= below) continue;
    const benefit = (visitSatisfaction(state, index, need) - state.citizenNeeds[citizenId].levels[need]) * importance[need];
    const score = benefit / (1 + Math.hypot(building.x - origin.x, building.z - origin.z) / 40);
    if (score > best) { best = score; chosen = index; }
  }
  return chosen;
}

/** Services whose absence lowers island approval; food has its own score. Palmarico estimates. */
export const neglectedServices = ["health", "religion", "entertainment"] as const;
/** Approval lost for each of those with no provision at all on a fully grown island. */
export const neglectPenalty = 10;
/** Citizens one seat can look after over a month, as visitors come and go. */
export const visitsPerSeat = 4;
/** Islands this size feel the full weight of neglect; a new colony feels a quarter of it. */
export const neglectFullAt = 60;

/**
 * Approval lost because the island does not provide for its people: for health care,
 * religion and entertainment, the share of the population the operating seats cannot look
 * after, times `neglectPenalty`. It grows with the island, so founders get time to build.
 */
export function serviceNeglect(placed: readonly PlacedBuilding[], operation: readonly number[], population: number): Record<typeof neglectedServices[number], number> {
  const ramp = Math.min(1, Math.max(0.25, population / neglectFullAt));
  const seats = { health: 0, religion: 0, entertainment: 0 };
  placed.forEach((building, index) => {
    if (building.underConstruction || !(operation[index] > 0)) return;
    const capacity = (effectOf(building).capacity ?? (building.type === "market" ? 40 : 16)) * operation[index];
    for (const need of citizenServiceNeeds(building)) if (need in seats) seats[need as keyof typeof seats] += capacity;
  });
  const penalty = (need: keyof typeof seats) => {
    const coverage = population ? Math.min(1, seats[need] * visitsPerSeat / population) : 1;
    return Math.round(neglectPenalty * (1 - coverage) * ramp * 10) / 10;
  };
  return { health: penalty("health"), religion: penalty("religion"), entertainment: penalty("entertainment") };
}
