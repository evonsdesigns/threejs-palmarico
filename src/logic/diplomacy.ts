import type { BuildingType, GameSnapshot } from "./game";
import type { IslandModifiers } from "./island";
import { factoryProducts, harvestedGood, productFor, type Commodity } from "./inventory";

/**
 * Foreign aid and alliances. Aid arrives as twelve monthly payments that stop while
 * relations with the donor are poor, plus experts who settle on the island; trade
 * delegations may grant a free building; alliances station a foreign base. Amounts are
 * Palmarico estimates.
 */
export type Superpower = "us" | "ussr";

export interface AidProgram {
  donor: Superpower;
  until: number;
  monthly: number;
}

export const aidMonths = 12;
export const aidMonthly = 250;
/** Donor relations below this suspend payments for the month. */
export const aidRelationFloor = 35;
export const aidExperts: Record<Superpower, { count: number; education: "college" | "none"; label: string }> = {
  us: { count: 2, education: "college", label: "two American-trained engineers" },
  ussr: { count: 4, education: "none", label: "four Soviet laborers" },
};
/** Buildings a trade delegation may grant for free. */
export const delegationGrants: Record<Superpower, BuildingType> = { us: "clinic", ussr: "high-school" };
/** Relations lost each month with the superpower you are not allied with. */
export const rivalDrift = 1;
export const superpowerNames: Record<Superpower, string> = { us: "U.S.", ussr: "Soviet" };

/** What a trade delegation brought home: a better price for one export, or (with no good) cheaper construction. */
export interface TradeDeal {
  power: Superpower;
  good: Commodity | null;
  /** Price multiplier: export price for a good, construction cost otherwise. */
  factor: number;
  until: number;
}
export const dealMonths = 36;
export const subsidyFactor = 0.85;

/** Export price multiplier a power agrees to: 1.15 with cold relations up to 1.65 with an ally. */
export function dealFactor(relations: number): number {
  return Math.round((1.15 + 0.5 * Math.max(0, Math.min(100, relations)) / 100) * 100) / 100;
}

/** Goods the island makes, which a delegation can bargain over; sugar for an island that makes nothing yet. */
export function tradableGoods(state: Pick<GameSnapshot, "placed" | "powered">): Commodity[] {
  const goods = new Set<Commodity>();
  state.placed.forEach((building, index) => {
    if (building.underConstruction) return;
    if (factoryProducts[building.type]) goods.add(productFor(building, building.type === "cannery" ? "pineapple" : "logs", Boolean(state.powered[index]))!);
    const raw = harvestedGood(building);
    if (raw && raw !== "corn") goods.add(raw);
  });
  return goods.size ? [...goods] : ["sugar"];
}

/** Applies the trade deals still running to the island's prices. */
export function applyDeals(modifiers: IslandModifiers, deals: readonly TradeDeal[], month: number): IslandModifiers {
  const running = deals.filter((deal) => deal.until > month);
  if (!running.length) return modifiers;
  const goodPrices = { ...modifiers.goodPrices };
  let costMultiplier = modifiers.costMultiplier;
  for (const deal of running) {
    if (deal.good) goodPrices[deal.good] = (goodPrices[deal.good] ?? 1) * deal.factor;
    else costMultiplier *= deal.factor;
  }
  return { ...modifiers, goodPrices, costMultiplier };
}

export function newAidProgram(donor: Superpower, month: number): AidProgram {
  return { donor, until: month + aidMonths, monthly: aidMonthly };
}

/** This month's aid payments and the programs still running afterward. */
export function aidPayments(programs: readonly AidProgram[], superpowers: GameSnapshot["superpowers"], month: number) {
  let paid = 0;
  const suspended: Superpower[] = [];
  for (const program of programs) {
    if (program.until <= month) continue;
    if (superpowers[program.donor] < aidRelationFloor) suspended.push(program.donor);
    else paid += program.monthly;
  }
  return { paid, suspended, remaining: programs.filter((program) => program.until > month + 1) };
}

/** The power an active alliance edict ties the island to, if any. */
export function alliances(state: Pick<GameSnapshot, "activeEdicts">): Superpower[] {
  return (["us", "ussr"] as const).filter((power) => state.activeEdicts.some((entry) => entry.id === `${power}-alliance`));
}
