/**
 * The island's weather. A steady wind blows one way all year: slopes that face it are
 * rained on, land behind the hills stays drier, and smoke drifts with it. Water drains
 * off high and sloping ground and stands on low flats. Palmarico estimates.
 */
export interface Climate { rain: number; drainage: number }

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Rain on open, flat ground, 0–1. */
export const plainRain = 0.6;
/** World units smoke is carried downwind. */
export const smokeDrift = 14;
/** Tiles upwind that can stand between a spot and the rain. */
const shadowReach = 60;

/** The bearing (radians) the wind blows toward, fixed by the map seed. */
export function windForSeed(seed: number): number {
  const value = Math.sin(seed * 91.17 + 4.3) * 43758.5453;
  return Math.round((value - Math.floor(value)) * 16) * Math.PI / 8;
}

/** Trade winds come from the east on the real Caribbean maps. */
export const tradeWind = Math.PI;

export function windVector(wind: number): { x: number; z: number } {
  return { x: Math.cos(wind), z: Math.sin(wind) };
}

/** Rain and drainage at a tile, from the shape of the land around it. `height` is null off the map. */
export function climateAt(height: (tx: number, tz: number) => number | null, tx: number, tz: number, wind: number): Climate {
  const here = height(tx, tz) ?? 0;
  const { x, z } = windVector(wind);
  let ridge = 0;
  for (let step = 4; step <= shadowReach; step += 4) {
    const upwind = height(Math.round(tx - x * step), Math.round(tz - z * step));
    // Nearer hills cast a drier shadow.
    if (upwind !== null) ridge = Math.max(ridge, (upwind - here) * (1 - step / (shadowReach * 1.5)));
  }
  const behind = height(Math.round(tx + x * 6), Math.round(tz + z * 6)) ?? 0;
  const before = height(Math.round(tx - x * 6), Math.round(tz - z * 6)) ?? 0;
  const lift = Math.max(0, behind) - Math.max(0, before);
  const slope = Math.max(...[[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dz]) => Math.abs((height(tx + dx, tz + dz) ?? here) - here)));
  return {
    rain: Math.round(clamp01(plainRain + 0.35 * Math.max(-0.4, Math.min(1, lift / 5)) - 0.45 * clamp01(ridge / 9) + 0.1 * clamp01(here / 12)) * 100) / 100,
    drainage: Math.round(clamp01(0.25 + 0.4 * clamp01(here / 10) + 0.35 * clamp01(slope / 1.5)) * 100) / 100,
  };
}
