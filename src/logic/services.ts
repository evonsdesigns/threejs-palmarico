import type { BuildingType, GameSnapshot, PlacedBuilding } from "./game";

/**
 * Prices for paid service visits. Food markets, clinics, hospitals and churches stay
 * free; entertainment and restaurants charge per completed visit. Defaults are
 * Palmarico estimates sized to monthly wages of $6–$12.
 */
export const defaultServicePrices: Partial<Record<BuildingType, number>> = {
  pub: 1, restaurant: 2, "gourmet-restaurant": 4, cabaret: 3, "movie-theater": 2, nightclub: 3,
  casino: 5, conservatory: 3, "sports-complex": 2, "souvenir-shop": 2, "duty-free-shop": 3,
};
export const maxServicePrice = 10;

export function chargesForVisits(type: BuildingType): boolean {
  return defaultServicePrices[type] !== undefined;
}

/** Price a citizen pays per completed visit; zero when paid services are off. */
export function servicePrice(state: Pick<GameSnapshot, "paidServices">, building: Pick<PlacedBuilding, "type" | "price">): number {
  if (!state.paidServices || !chargesForVisits(building.type)) return 0;
  return building.price ?? defaultServicePrices[building.type] ?? 0;
}
