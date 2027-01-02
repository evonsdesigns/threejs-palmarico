import { buildingProducedGood, buildings, farmCropProduction, type GameSnapshot, type PlacedBuilding } from "./game";
import type { Commodity } from "./inventory";
import type { CitizenNeeds } from "./citizen-needs";
import type { CitizenProfile } from "./citizen-profiles";
import { citizenAge } from "./citizen-profiles";
import { lifeRoll } from "./households";

/**
 * Food stocks and hunger. Farms, ranches and wharves fill their own pantries with meals
 * each month; markets restock from the nearest producers. Meals spoil. Everyone eats one
 * meal a month, out or at home; whoever finds none left goes without and is soon hungry:
 * their health falls, they blame El Presidente, and after a few hungry months they may starve.
 * Rates are Palmarico estimates.
 */
export const producerPantry = 40;
export const marketPantry = 80;
/** Share of stored meals that survives each month. */
export const keepRate = 0.8;
/** Food satisfaction below this counts as a hungry month. */
export const hungerLevel = 15;
export const hungerHealthLoss = 8;
/** Food satisfaction lost by going a month without a meal, on top of ordinary appetite. */
export const missedMealLoss = 22;
/** Respect each hungry month costs, and the most it can. */
export const hungerRespect = 10;
export const maxHungerRespect = 40;
/** A famine is in the making when new food feeds no more than this share of the island and little is stored. */
export const alarmingSupply = 0.7;
/** And it is over once new food feeds this share again. */
export const recoveredSupply = 0.9;
export const alarmingStore = 0.25;
/** Settlers land with full stomachs; their first harvests may take this long. */
export const settlingMonths = 6;
/** Hungry months before starvation can kill. */
export const starvationGrace = 2;

export type FoodStocks = Record<number, number>;

/** Food taken from a producer to a market in a month. */
export interface FoodDelivery { from: number; to: number; good: Commodity; meals: number }

export interface FoodReport {
  produced: number;
  eaten: number;
  stored: number;
  /** Citizens who found nothing to eat this month. */
  unfed: number;
  hungry: number;
  starved: number;
  /** Food is so short that the palace should be alarmed. */
  famine: boolean;
}

/** Whether the month was one of famine, given whether the last one was. */
export function isFamine(report: Omit<FoodReport, "famine">, population: number, month: number, already: boolean): boolean {
  return report.starved > 0 || month >= 1950 * 12 + settlingMonths
    && report.produced < population * (already ? recoveredSupply : alarmingSupply) && report.stored < population * alarmingStore;
}

export const emptyFoodReport: FoodReport = { produced: 0, eaten: 0, stored: 0, unfed: 0, hungry: 0, starved: 0, famine: false };

/** Meals a building produces this month at its current output. */
export function mealsProduced(building: PlacedBuilding, productivity: number): number {
  const food = building.type === "farm" ? farmCropProduction[building.crop ?? "corn"].food : buildings.find((item) => item.id === building.type)!.food;
  return food * productivity;
}

export function isPantry(building: PlacedBuilding): boolean {
  return building.type === "market" || (mealsProduced(building, 1) > 0 && building.type !== "palace");
}

/** The pantry a meal served here comes from: a restaurant's cooks buy theirs from the nearest with any left. */
export function pantryFor(state: Pick<GameSnapshot, "placed" | "foodStocks">, building: PlacedBuilding & { id: number }): number | null {
  if (isPantry(building)) return (state.foodStocks[building.id] ?? 0) >= 1 ? building.id : null;
  let pantry: number | null = null;
  let nearest = Infinity;
  for (const other of state.placed) {
    if (!((state.foodStocks[other.id] ?? 0) >= 1)) continue;
    const distance = Math.hypot(other.x - building.x, other.z - building.z);
    if (distance < nearest) { pantry = other.id; nearest = distance; }
  }
  return pantry;
}

export function pantryLimit(building: PlacedBuilding): number {
  return building.type === "market" ? marketPantry : producerPantry;
}

/** Spoil, produce and restock markets for a month. */
export function restockPantries(state: Pick<GameSnapshot, "placed" | "buildingProductivity" | "buildingOperation" | "foodStocks">): { stocks: FoodStocks; produced: number; deliveries: FoodDelivery[] } {
  const stocks: FoodStocks = {};
  const deliveries: FoodDelivery[] = [];
  let produced = 0;
  const living = new Map(state.placed.map((building, index) => [building.id, index]));
  for (const [id, meals] of Object.entries(state.foodStocks)) {
    if (living.has(Number(id))) stocks[Number(id)] = Math.floor(meals * keepRate * 10) / 10;
  }
  state.placed.forEach((building, index) => {
    if (building.underConstruction || building.type === "market") return;
    const meals = mealsProduced(building, state.buildingProductivity[index] ?? 0);
    if (meals <= 0) return;
    produced += meals;
    stocks[building.id] = Math.min(producerPantry, (stocks[building.id] ?? 0) + meals);
  });
  // Market sellers buy from the nearest producers until their pantry is full.
  state.placed.forEach((market, index) => {
    if (market.type !== "market" || market.underConstruction || !(state.buildingOperation[index] > 0)) return;
    const suppliers = state.placed.filter((building) => building.type !== "market" && (stocks[building.id] ?? 0) > 0)
      .sort((a, b) => Math.hypot(a.x - market.x, a.z - market.z) - Math.hypot(b.x - market.x, b.z - market.z));
    for (const supplier of suppliers) {
      const room = marketPantry - (stocks[market.id] ?? 0);
      if (room <= 0) break;
      const moved = Math.min(room, stocks[supplier.id]);
      stocks[supplier.id] -= moved;
      stocks[market.id] = (stocks[market.id] ?? 0) + moved;
      const good = supplier.type === "farm" ? supplier.crop ?? "corn" : buildingProducedGood(supplier);
      if (good && moved >= 1) deliveries.push({ from: supplier.id, to: market.id, good, meals: moved });
    }
  });
  return { stocks, produced: Math.round(produced * 10) / 10, deliveries };
}

export interface HungerMonth {
  citizenProfiles: Record<number, CitizenProfile>;
  citizenNeeds: Record<number, CitizenNeeds>;
  starved: number[];
  hungry: number;
  unfed: number;
  stocks: FoodStocks;
  /** Meals households took home from pantries without a market visit. */
  shopped: number;
}

/** Food satisfaction a meal bought from a pantry restores. */
export const shoppingQuality = 55;

/**
 * Feeds everyone who has not eaten out, hungriest first, each from the nearest pantry with
 * anything left. Then tracks hungry months, lets hunger wear down health, and decides who starves: after the
 * grace months the monthly risk is 15% per extra hungry month (+10% for children and
 * elders), at most 60%.
 */
export function advanceHunger(state: Pick<GameSnapshot, "citizenIds" | "citizenProfiles" | "citizenNeeds" | "prisoners" | "month" | "year" | "placed">,
  month: number, pantries: FoodStocks = {}, homes: ReadonlyMap<number, { x: number; z: number }> = new Map()): HungerMonth {
  const profiles = { ...state.citizenProfiles };
  const needs = { ...state.citizenNeeds };
  const stocks = { ...pantries };
  const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
  const starved: number[] = [];
  let hungry = 0;
  let shopped = 0;
  let unfed = 0;
  const stocked = state.placed.filter((building) => (stocks[building.id] ?? 0) >= 1);
  const queue = [...state.citizenIds].sort((a, b) => needs[a].levels.food - needs[b].levels.food || a - b);
  for (const id of queue) {
    if (detained.has(id)) continue;
    if ((needs[id].lastVisits.food?.month ?? -Infinity) < month - 1) {
      const home = homes.get(id) ?? { x: 0, z: 0 };
      let pantry: typeof stocked[number] | null = null;
      let nearest = Infinity;
      for (const building of stocked) {
        const distance = Math.hypot(building.x - home.x, building.z - home.z);
        if (distance < nearest && stocks[building.id] >= 1) { pantry = building; nearest = distance; }
      }
      if (pantry) {
        stocks[pantry.id] -= 1;
        shopped++;
        // A plain meal at home fills a stomach without delighting anyone.
        if (needs[id].levels.food < hungerLevel + 10) needs[id] = { ...needs[id], levels: { ...needs[id].levels, food: shoppingQuality } };
      } else {
        unfed++;
        needs[id] = { ...needs[id], levels: { ...needs[id].levels, food: Math.max(0, needs[id].levels.food - missedMealLoss) } };
      }
    }
    const current = needs[id];
    const profile = profiles[id];
    if (current.levels.food >= hungerLevel) {
      // One meal does not undo months of hunger.
      if (profile.hunger) profiles[id] = { ...profile, hunger: profile.hunger - 1 };
      continue;
    }
    hungry++;
    const months = (profile.hunger ?? 0) + 1;
    profiles[id] = { ...profile, hunger: months };
    needs[id] = { ...current, levels: { ...current.levels, health: Math.max(0, current.levels.health - hungerHealthLoss) } };
    if (months > starvationGrace) {
      const age = citizenAge(profile, month);
      const risk = Math.min(0.6, 0.15 * (months - starvationGrace) + (age < 12 || age >= 65 ? 0.1 : 0));
      if (lifeRoll(month, id, 41) < risk) starved.push(id);
    }
  }
  return { citizenProfiles: profiles, citizenNeeds: needs, starved, hungry, unfed, stocks, shopped };
}
