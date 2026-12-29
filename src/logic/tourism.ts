import { buildingEffects } from "./building-effects";
import type { BuildingType, GameSnapshot } from "./game";
import { lifeRoll } from "./households";
import { neighborhoodOf, neighborhoodRadius } from "./neighborhood";
import { hasCircumstance } from "./rules";
import { firstClassFee, hasPolicy, policyQuality } from "./building-policies";

/**
 * Individual tourists. Each visitor has an origin, a wealth class, a budget and a length
 * of stay. They arrive through a staffed Dock or Airport only when a room of their class
 * is free, pay for the room each month, visit attractions they can afford until those
 * are full, and leave with a satisfaction that shapes the island's reputation and so
 * future arrivals. All rates, budgets and fees are Palmarico estimates.
 */
export const touristClasses = ["budget", "middle", "luxury"] as const;
export type TouristClass = typeof touristClasses[number];

export interface Tourist {
  id: number;
  origin: string;
  touristClass: TouristClass;
  budget: number;
  arrivedAt: number;
  leavesAt: number;
  lodgingId: number;
  gateway: "dock" | "airport";
  spent: number;
  satisfaction: number;
  /** Attractions visited, most recent last (building IDs, at most 10). */
  visits?: number[];
}

export interface TourismFlow {
  arrivals: { touristId: number; from: number; to: number }[];
  /** Guests checking out and walking back to the Dock or Airport they came through. */
  departures: { touristId: number; from: number; to: number }[];
  visits: { touristId: number; from: number; to: number }[];
  turnedAway: number;
  departed: number;
  revenue: number;
}

export const emptyTourismFlow: TourismFlow = { arrivals: [], departures: [], visits: [], turnedAway: 0, departed: 0, revenue: 0 };
export const startingReputation = 60;

const origins = ["New York", "Miami", "Toronto", "London", "Madrid", "Paris", "Berlin", "Caracas", "Mexico City", "Rome", "Montreal", "Chicago"];
const budgets: Record<TouristClass, [number, number]> = { budget: [150, 260], middle: [420, 720], luxury: [1200, 2600] };
const feeFactor: Record<TouristClass, number> = { budget: 0.6, middle: 1, luxury: 2 };
/** Rooms each class will take, best first. */
const lodgingChoices: Record<TouristClass, BuildingType[]> = {
  budget: ["cheap-motel", "bungalow", "hotel"],
  middle: ["hotel", "bungalow", "beach-villa", "cheap-motel"],
  luxury: ["luxury-hotel", "beach-villa", "hotel"],
};
export const attractionTypes: BuildingType[] = ["beach-site", "pool", "spa", "tennis-court", "miniature-golf", "marina", "scenic-outlook", "nature-preserve",
  "archaeological-site", "colonial-fort", "el-prez-home", "souvenir-shop", "duty-free-shop", "casino", "nightclub", "cabaret", "conservatory", "gourmet-restaurant"];
/** Arrivals a staffed gateway can bring per month at full rating and reputation. */
export const gatewayTourists = { dock: 3, airport: 8 };

export function attractionFee(type: BuildingType, touristClass: TouristClass): number {
  return Math.max(2, Math.round((buildingEffects[type].quality ?? 50) / 5 * feeFactor[touristClass]));
}

export function touristClassLabel(touristClass: TouristClass) {
  return touristClass === "budget" ? "budget traveler" : touristClass === "middle" ? "middle-class tourist" : "wealthy tourist";
}

type TourismState = Pick<GameSnapshot, "placed" | "buildingOperation" | "ratings" | "modifiers" | "visitors" | "tourismCredit" | "tourismReputation"> & Partial<Pick<GameSnapshot, "activeEdicts" | "rules">>;

/**
 * How active campaigns change who visits (estimates): the ad campaign brings more and
 * wealthier guests with bigger budgets; Spring Break brings more budget travelers on
 * short stays; Mardi Gras lets guests fit in a third attraction. Rating-based events
 * (Headliner, Games, World Geographic) work through the tourism rating.
 */
export function campaignEffects(activeEdicts: readonly { id: string }[] = []) {
  const active = (id: string) => activeEdicts.some((entry) => entry.id === id);
  const ad = active("tourism-ad-campaign");
  const spring = active("spring-break-package");
  return {
    arrivals: (ad ? 1.5 : 1) * (spring ? 1.3 : 1),
    budget: ad ? 1.5 : 1,
    /** Added to the class roll: positive shifts toward wealthy guests, negative toward budget ones. */
    wealth: (ad ? 0.15 : 0) - (spring ? 0.25 : 0),
    shortStays: spring,
    visits: active("mardi-gras") ? 3 : 2,
  };
}

const poorHomes: ReadonlySet<BuildingType> = new Set<BuildingType>(["shack", "rubble", "tenement", "bunkhouse"]);
/** What guests make of the view: beauty and clean air against slums and other hotels crowding in (−25 to +10). */
export function lodgingSurroundings(state: Pick<GameSnapshot, "placed" | "buildingOperation">, index: number): number {
  const lodging = state.placed[index];
  const area = neighborhoodOf(state, index);
  const near = (reach: number, matches: (type: BuildingType) => boolean) => state.placed.filter((building, other) => other !== index
    && matches(building.type) && Math.hypot(building.x - lodging.x, building.z - lodging.z) < reach).length;
  const slums = Math.min(15, near(neighborhoodRadius, (type) => poorHomes.has(type)) * 3);
  const crowd = Math.min(8, Math.max(0, near(neighborhoodRadius, (type) => (buildingEffects[type].beds ?? 0) > 0) - 2) * 2);
  return Math.round(Math.max(-25, Math.min(10, area.environment - slums - crowd)));
}

export interface TourismMonth {
  visitors: Tourist[];
  credit: number;
  reputation: number;
  flow: TourismFlow;
  receipts: Record<number, number>;
}

export function advanceTourism(state: TourismState, month: number, nextId: () => number): TourismMonth {
  const operating = (index: number) => (state.buildingOperation[index] ?? 0) > 0 && !state.placed[index].underConstruction;
  const indexById = new Map(state.placed.map((building, index) => [building.id, index]));
  const receipts: Record<number, number> = {};
  const earn = (buildingId: number, amount: number) => { receipts[buildingId] = (receipts[buildingId] ?? 0) + amount; };
  const flow: TourismFlow = { arrivals: [], departures: [], visits: [], turnedAway: 0, departed: 0, revenue: 0 };
  // With individual tourists, campaigns change demand and budgets rather than prices.
  const multiplier = 1;
  const campaign = campaignEffects(state.activeEdicts);

  // 1. Departures, and reputation from how their stay went.
  const leaving = state.visitors.filter((tourist) => tourist.leavesAt <= month || !indexById.has(tourist.lodgingId));
  let reputation = state.tourismReputation;
  if (leaving.length) {
    const average = leaving.reduce((sum, tourist) => sum + tourist.satisfaction, 0) / leaving.length;
    reputation = Math.round((reputation * 0.75 + average * 0.25) * 10) / 10;
  }
  flow.departed = leaving.length;
  // Departing guests walk from their lodging back to the nearest gateway of the kind they came through.
  for (const tourist of leaving) {
    const lodging = state.placed[indexById.get(tourist.lodgingId) ?? -1];
    if (!lodging) continue;
    const exits = state.placed.filter((building) => building.type === tourist.gateway && !building.underConstruction);
    const exit = (exits.length ? exits : state.placed.filter((building) => building.type === "dock" || building.type === "airport"))
      .sort((a, b) => Math.hypot(a.x - lodging.x, a.z - lodging.z) - Math.hypot(b.x - lodging.x, b.z - lodging.z))[0];
    if (exit) flow.departures.push({ touristId: tourist.id, from: lodging.id, to: exit.id });
  }
  let visitors = state.visitors.filter((tourist) => !leaving.includes(tourist));

  // 2. Arrivals through staffed gateways, only when a room of their class is free.
  const gateways = state.placed.flatMap((building, index) => (building.type === "dock" || building.type === "airport") && operating(index) && !hasPolicy(building, "freight") ? [index] : []);
  const capacity = gateways.reduce((sum, index) => sum + gatewayTourists[state.placed[index].type as "dock" | "airport"] * state.buildingOperation[index] * (hasPolicy(state.placed[index], "first-class") ? 0.6 : 1), 0);
  let credit = state.tourismCredit + capacity * (state.ratings.tourism / 100) * Math.max(0.3, reputation / startingReputation) * campaign.arrivals * (hasCircumstance(state, "farAway") ? 0.5 : 1);
  const occupancy = new Map<number, number>();
  for (const tourist of visitors) occupancy.set(tourist.lodgingId, (occupancy.get(tourist.lodgingId) ?? 0) + 1);
  const rooms = (index: number) => Math.floor((buildingEffects[state.placed[index].type].beds ?? 0) * state.buildingOperation[index]) - (occupancy.get(state.placed[index].id) ?? 0);
  while (credit >= 1 && gateways.length) {
    credit -= 1;
    const id = nextId();
    const gateway = gateways[Math.floor(lifeRoll(month, id, 32) * gateways.length)];
    const firstClass = hasPolicy(state.placed[gateway], "first-class");
    const roll = Math.max(0, Math.min(0.999, lifeRoll(month, id, 31) + campaign.wealth + (firstClass ? 0.35 : 0)));
    const viaAirport = state.placed[gateway].type === "airport";
    const touristClass: TouristClass = roll < (viaAirport ? 0.25 : 0.5) ? "budget" : roll < (viaAirport ? 0.75 : 0.9) ? "middle" : "luxury";
    const lodging = lodgingChoices[touristClass].flatMap((type) => state.placed.flatMap((building, index) => building.type === type && operating(index) && rooms(index) > 0 ? [index] : []))[0];
    if (lodging === undefined) { flow.turnedAway++; continue; }
    const [low, high] = budgets[touristClass];
    const tourist: Tourist = {
      id, origin: origins[Math.floor(lifeRoll(month, id, 33) * origins.length)], touristClass,
      budget: Math.round((low + (high - low) * lifeRoll(month, id, 34)) * campaign.budget), arrivedAt: month,
      leavesAt: month + 1 + (campaign.shortStays ? 0 : Math.floor(lifeRoll(month, id, 35) * 3)), lodgingId: state.placed[lodging].id,
      gateway: viaAirport ? "airport" : "dock", spent: 0, satisfaction: buildingEffects[state.placed[lodging].type].quality ?? 50,
    };
    occupancy.set(tourist.lodgingId, (occupancy.get(tourist.lodgingId) ?? 0) + 1);
    if (firstClass) {
      tourist.budget -= firstClassFee;
      tourist.spent += firstClassFee;
      earn(state.placed[gateway].id, firstClassFee);
    }
    visitors.push(tourist);
    flow.arrivals.push({ touristId: id, from: state.placed[gateway].id, to: tourist.lodgingId });
  }

  // 3. A month of their holiday: pay for the room, then visit what they can afford.
  const seats = new Map<number, number>();
  state.placed.forEach((building, index) => {
    if (attractionTypes.includes(building.type) && operating(index)) seats.set(building.id, Math.ceil((buildingEffects[building.type].capacity ?? 8) * state.buildingOperation[index] * 2));
  });
  visitors = visitors.map((tourist) => {
    const lodgingIndex = indexById.get(tourist.lodgingId)!;
    const visits = [...(tourist.visits ?? [])];
    const lodging = state.placed[lodgingIndex];
    let budget = tourist.budget;
    let spent = tourist.spent;
    const rate = Math.round((buildingEffects[lodging.type].bedRate ?? 0) * multiplier);
    const scores = [operating(lodgingIndex) ? Math.max(0, Math.min(100, (buildingEffects[lodging.type].quality ?? 50) + lodgingSurroundings(state, lodgingIndex))) : 10];
    if (rate <= budget && operating(lodgingIndex)) {
      budget -= rate;
      spent += rate;
      earn(lodging.id, rate);
    }
    const options = state.placed.flatMap((building) => (seats.get(building.id) ?? 0) > 0 && !(tourist.touristClass === "budget" && hasPolicy(building, "formal")) && attractionFee(building.type, tourist.touristClass) <= budget ? [building] : [])
      .sort((a, b) => (buildingEffects[b.type].quality ?? 50) - (buildingEffects[a.type].quality ?? 50)
        || Math.hypot(a.x - lodging.x, a.z - lodging.z) - Math.hypot(b.x - lodging.x, b.z - lodging.z));
    let visited = 0;
    for (const attraction of options) {
      if (visited >= campaign.visits) break;
      const fee = Math.round(attractionFee(attraction.type, tourist.touristClass) * multiplier);
      if (fee > budget || (seats.get(attraction.id) ?? 0) <= 0) continue;
      budget -= fee;
      spent += fee;
      earn(attraction.id, fee);
      seats.set(attraction.id, seats.get(attraction.id)! - 1);
      scores.push(Math.min(100, (buildingEffects[attraction.type].quality ?? 50) + policyQuality(attraction)));
      flow.visits.push({ touristId: tourist.id, from: lodging.id, to: attraction.id });
      visits.push(attraction.id);
      visited++;
    }
    if (!visited) scores.push(25);
    const month_ = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    const satisfaction = Math.round((tourist.arrivedAt === month ? month_ : tourist.satisfaction * 0.5 + month_ * 0.5));
    return { ...tourist, budget, spent, satisfaction, visits: visits.slice(-10) };
  });
  flow.revenue = Object.values(receipts).reduce((sum, amount) => sum + amount, 0);
  return { visitors, credit, reputation, flow, receipts };
}

export function personalTourism(state: Pick<GameSnapshot, "housingMode">): boolean {
  return state.housingMode === "market";
}
