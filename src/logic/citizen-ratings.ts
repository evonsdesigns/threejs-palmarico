import { citizenStatus } from "./citizens";
import type { GameSnapshot } from "./game";
import { happinessCategories, happinessLabels, type HappinessCategory } from "./happiness";

/**
 * Info-mode citizen ratings: the manual's info mode puts a colored arrow over every
 * citizen for one happiness factor, greener the more pleased they are. Palmarico adds
 * overall happiness and respect for El Presidente to the nine factors.
 */
export const citizenRatingIds = ["happiness", "respect", ...happinessCategories] as const;
export type CitizenRatingId = typeof citizenRatingIds[number];

export const citizenRatingLabels: Record<CitizenRatingId, string> = {
  happiness: "Happiness", respect: "Respect", ...happinessLabels,
};

/** At or above this a citizen counts as pleased; below `unhappyBelow` as unhappy. */
export const pleasedAt = 60;
export const unhappyBelow = 40;

/** A citizen's 0–100 rating, or null when the factor does not apply (a child's job, a prisoner's liberty…). */
export function citizenRating(state: GameSnapshot, citizenId: number, rating: CitizenRatingId): number | null {
  const status = citizenStatus(state, citizenId);
  if (!status) return null;
  if (rating === "happiness") return status.happiness;
  if (rating === "respect") return status.respect;
  return status.satisfaction[rating as HappinessCategory] ?? null;
}

/** Arrow color from red (0) through yellow (50) to green (100). */
export function ratingColor(value: number): number {
  const t = Math.max(0, Math.min(1, value / 100));
  const red = t < 0.5 ? 0xd8 : Math.round(0xd8 - (t - 0.5) * 2 * (0xd8 - 0x3c));
  const green = t < 0.5 ? Math.round(0x3c + t * 2 * (0xc0 - 0x3c)) : Math.round(0xc0 - (t - 0.5) * 2 * (0xc0 - 0xa8));
  const blue = t < 0.5 ? 0x34 : Math.round(0x34 + (t - 0.5) * 2 * (0x5a - 0x34));
  return (red << 16) | (green << 8) | blue;
}

export interface RatingSummary {
  rated: number;
  average: number | null;
  pleased: number;
  neutral: number;
  unhappy: number;
  /** Rated citizens, least pleased first. */
  lowest: { citizenId: number; value: number }[];
}

const cache = new WeakMap<GameSnapshot, Map<CitizenRatingId, Map<number, number | null>>>();

/** Every citizen's rating for one factor, computed once per snapshot. */
export function citizenRatings(state: GameSnapshot, rating: CitizenRatingId): Map<number, number | null> {
  let byRating = cache.get(state);
  if (!byRating) cache.set(state, byRating = new Map());
  let values = byRating.get(rating);
  if (!values) {
    values = new Map(state.citizenIds.map((id) => [id, citizenRating(state, id, rating)]));
    byRating.set(rating, values);
  }
  return values;
}

export function ratingSummary(state: GameSnapshot, rating: CitizenRatingId): RatingSummary {
  const entries = [...citizenRatings(state, rating)].flatMap(([citizenId, value]) => value === null ? [] : [{ citizenId, value }]);
  const lowest = [...entries].sort((a, b) => a.value - b.value || a.citizenId - b.citizenId);
  return {
    rated: entries.length,
    average: entries.length ? Math.round(entries.reduce((sum, entry) => sum + entry.value, 0) / entries.length) : null,
    pleased: entries.filter((entry) => entry.value >= pleasedAt).length,
    neutral: entries.filter((entry) => entry.value >= unhappyBelow && entry.value < pleasedAt).length,
    unhappy: entries.filter((entry) => entry.value < unhappyBelow).length,
    lowest,
  };
}
