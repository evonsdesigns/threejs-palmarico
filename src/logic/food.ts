import { buildings, farmCropProduction, type GameSnapshot, type PlacedBuilding } from "./game";
import type { CitizenNeeds } from "./citizen-needs";
import type { CitizenProfile } from "./citizen-profiles";
import { citizenAge } from "./citizen-profiles";
import { lifeRoll } from "./households";

/**
 * Food stocks and hunger. Farms, ranches and wharves fill their own pantries with meals
 * each month; markets restock from the nearest producers. Meals spoil, and every
 * completed food visit eats one. Citizens whose food satisfaction stays very low go
 * hungry: their health falls faster, and after a few hungry months they may starve.
 * Rates are Palmarico estimates.
 */
export const producerPantry = 40;
export const marketPantry = 80;
/** Share of stored meals that survives each month. */
export const keepRate = 0.8;
/** Food satisfaction below this counts as a hungry month. */
export const hungerLevel = 15;
export const hungerHealthLoss = 8;
/** Hungry months before starvation can kill. */
export const starvationGrace = 2;

export type FoodStocks = Record<number, number>;

export interface FoodReport {
  produced: number;
  eaten: number;
  stored: number;
  hungry: number;
  starved: number;
}

export const emptyFoodReport: FoodReport = { produced: 0, eaten: 0, stored: 0, hungry: 0, starved: 0 };

/** Meals a building produces this month at its current output. */
export function mealsProduced(building: PlacedBuilding, productivity: number): number {
  const food = building.type === "farm" ? farmCropProduction[building.crop ?? "corn"].food : buildings.find((item) => item.id === building.type)!.food;
  return food * productivity;
}

export function isPantry(building: PlacedBuilding): boolean {
  return building.type === "market" || (mealsProduced(building, 1) > 0 && building.type !== "palace");
}

export function pantryLimit(building: PlacedBuilding): number {
  return building.type === "market" ? marketPantry : producerPantry;
}

/** Spoil, produce and restock markets for a month. */
export function restockPantries(state: Pick<GameSnapshot, "placed" | "buildingProductivity" | "buildingOperation" | "foodStocks">): { stocks: FoodStocks; produced: number } {
  const stocks: FoodStocks = {};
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
    }
  });
  return { stocks, produced: Math.round(produced * 10) / 10 };
}

export interface HungerMonth {
  citizenProfiles: Record<number, CitizenProfile>;
  citizenNeeds: Record<number, CitizenNeeds>;
  starved: number[];
  hungry: number;
  stocks: FoodStocks;
  /** Meals households took home from pantries without a market visit. */
  shopped: number;
}

/** Food satisfaction a meal bought from a pantry restores. */
export const shoppingQuality = 55;

/**
 * Tracks hungry months, lets hunger wear down health, and decides who starves: after the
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
  const stocked = state.placed.filter((building) => (stocks[building.id] ?? 0) >= 1);
  for (const id of state.citizenIds) {
    if (detained.has(id)) continue;
    // Households also shop: anyone very hungry without a food visit takes a meal from the nearest stocked pantry.
    if (needs[id].levels.food < hungerLevel + 10 && (needs[id].lastVisits.food?.month ?? -Infinity) < month - 1) {
      const home = homes.get(id) ?? { x: 0, z: 0 };
      const pantry = stocked.filter((building) => (stocks[building.id] ?? 0) >= 1)
        .sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0];
      if (pantry) {
        stocks[pantry.id] -= 1;
        shopped++;
        needs[id] = { ...needs[id], levels: { ...needs[id].levels, food: Math.max(needs[id].levels.food, shoppingQuality) } };
      }
    }
    const current = needs[id];
    const profile = profiles[id];
    if (current.levels.food >= hungerLevel) {
      if (profile.hunger) profiles[id] = { ...profile, hunger: 0 };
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
  return { citizenProfiles: profiles, citizenNeeds: needs, starved, hungry, stocks, shopped };
}
