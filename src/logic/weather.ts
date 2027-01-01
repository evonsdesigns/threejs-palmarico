import type { BuildingType, GameSnapshot, WorldBuilding } from "./game";
import { definitionOf } from "./building-form";
import { lifeRoll } from "./households";
import { eventOdds, usualEvents } from "./rules";

/**
 * Passing weather, on top of the steady climate of `climate.ts`. Rain comes mostly from May to
 * November, drought in the dry months, and storms with the hurricane season. A new island is
 * given a random seed, so no two have the same years; islands without one have no weather.
 * Odds, damage and effects are Palmarico estimates.
 */
export const weatherKinds = ["rain", "drought", "storm", "hurricane"] as const;
export type WeatherKind = typeof weatherKinds[number];
export interface Weather {
  kind: WeatherKind;
  /** A hurricane is seen coming a month before it starts. */
  startsAt: number;
  until: number;
  /** Whether the wind has done its damage. */
  struck: boolean;
}

export const weatherLabels: Record<WeatherKind, string> = { rain: "Rain", drought: "Drought", storm: "Tropical storm", hurricane: "Hurricane" };

interface Season { months: readonly number[]; chance: number; otherwise: number; lasts: number }
/** Monthly odds in and out of season (months 1–12), tried worst first. */
export const seasons: Record<WeatherKind, Season> = {
  hurricane: { months: [8, 9, 10], chance: 0.03, otherwise: 0, lasts: 2 },
  storm: { months: [6, 7, 8, 9, 10, 11], chance: 0.05, otherwise: 0, lasts: 2 },
  drought: { months: [12, 1, 2, 3, 4], chance: 0.03, otherwise: 0, lasts: 4 },
  rain: { months: [5, 6, 7, 8, 9, 10, 11], chance: 0.18, otherwise: 0.05, lasts: 2 },
};
/** Settlers get this many months before anything worse than rain. */
export const calmMonths = 12;

/** What each kind of weather does to output. */
export const weatherOutput: Record<WeatherKind, Partial<Record<BuildingType, number>>> = {
  rain: { farm: 1.15, ranch: 1.1 },
  drought: { farm: 0.6, ranch: 0.75 },
  storm: { farm: 0.8, "fishermans-wharf": 0, "logging-camp": 0.7 },
  hurricane: { farm: 0.5, ranch: 0.7, "fishermans-wharf": 0, "logging-camp": 0.3 },
};
/** Share of the usual tourists who still come. */
export const weatherArrivals: Record<WeatherKind, number> = { rain: 1, drought: 1, storm: 0.4, hurricane: 0 };

type WeatherState = Pick<GameSnapshot, "weather" | "weatherSeed"> & Partial<Pick<GameSnapshot, "rules">>;

/** The weather over the island this month, if any. */
export function currentWeather(state: Partial<Pick<GameSnapshot, "weather">>, month: number): Weather | null {
  const { weather } = state;
  return weather && month >= weather.startsAt && month < weather.until ? weather : null;
}

/** Weather that sets in this month, for an island with clear skies. */
export function newWeather(state: WeatherState, month: number, founded: number): Weather | null {
  if (state.weatherSeed === null) return null;
  const calendar = month % 12 + 1;
  const odds = eventOdds[state.rules?.events ?? usualEvents];
  for (const [index, kind] of (["hurricane", "storm", "drought", "rain"] as const).entries()) {
    if (kind !== "rain" && month - founded < calmMonths) continue;
    const season = seasons[kind];
    if (lifeRoll(month, state.weatherSeed, 801 + index) >= odds * (season.months.includes(calendar) ? season.chance : season.otherwise)) continue;
    const startsAt = kind === "hurricane" ? month + 1 : month;
    return { kind, startsAt, until: startsAt + season.lasts, struck: false };
  }
  return null;
}

export const damageOdds: Record<"storm" | "hurricane", { shack: number; building: number; farm: number; most: number }> = {
  storm: { shack: 0.12, building: 0.05, farm: 0.1, most: 3 },
  hurricane: { shack: 0.45, building: 0.22, farm: 0.4, most: 8 },
};
/** Repairs cost this share of the building's price and take this long, or half with builders at work. */
export const repairShare = 0.1;
export const repairMonths = 4;

/** What the wind brings down: shacks flattened, crops lost and workplaces damaged, by building ID. */
export function stormDamage(placed: readonly WorldBuilding[], kind: "storm" | "hurricane", seed: number, month: number) {
  const odds = damageOdds[kind];
  const hit = (building: WorldBuilding, chance: number) => lifeRoll(month, building.id + seed % 100000, 811) < chance;
  const standing = placed.filter((building) => !building.underConstruction && !building.demolishing && !building.ally && building.repairedAt === undefined);
  return {
    shacks: standing.filter((building) => building.type === "shack" && hit(building, odds.shack)).map((building) => building.id),
    farms: standing.filter((building) => building.type === "farm" && building.sownAt !== undefined && hit(building, odds.farm)).map((building) => building.id),
    damaged: standing.filter((building) => building.type !== "farm" && building.type !== "palace" && definitionOf(building).jobs > 0 && hit(building, odds.building))
      .slice(0, odds.most).map((building) => building.id),
  };
}

export function repairCost(cost: number): number {
  return Math.round(cost * repairShare / 10) * 10;
}
