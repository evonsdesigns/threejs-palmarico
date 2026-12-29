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

/** Relations below which a power's gunboats appear offshore, and at which they leave again. */
export const gunboatRelations = 20;
export const gunboatRelief = 25;
/** With relations below this, a power that has patrolled for `invasionNotice` months lands its troops. */
export const invasionRelations = 10;
export const invasionNotice = 6;
/** The month each power's gunboats arrived, or null while the sea is clear. */
export type Gunboats = Record<Superpower, number | null>;

/**
 * Gunboats warn before an invasion. Russia only sends its navy to an island where it has
 * a base; a power is kept away by its rival's base (`shielded`).
 */
export function advanceGunboats(gunboats: Gunboats, relations: GameSnapshot["superpowers"], allies: readonly Superpower[], shielded: readonly Superpower[], month: number) {
  const next = { ...gunboats };
  const arrived: Superpower[] = [];
  const left: Superpower[] = [];
  let invader: Superpower | null = null;
  for (const power of ["us", "ussr"] as const) {
    const able = !shielded.includes(power) && (power === "us" || allies.includes("ussr"));
    if (next[power] === null) {
      if (able && relations[power] < gunboatRelations) { next[power] = month; arrived.push(power); }
    } else if (!able || relations[power] >= gunboatRelief) { next[power] = null; left.push(power); }
    else if (relations[power] < invasionRelations && month - next[power]! >= invasionNotice) invader ??= power;
  }
  return { gunboats: next, arrived, left, invader };
}

/** What a power with a base on the island may ask of El Presidente. */
export const demandKinds = ["praise", "shun", "garrison", "works"] as const;
export type DemandKind = typeof demandKinds[number];
export interface Demand { power: Superpower; kind: DemandKind; until: number; target: number }
export const demandMonths = 18;
/** Monthly chance an ally asks for something. */
export const demandChance = 0.035;
export const demandReward = 8;
export const demandPenalty = 10;
/** Share of the rent left after each demand refused or failed. */
export const rentAfterRefusal = 0.75;
export const baseRent = 1000 / 12;

const worksFor: Record<Superpower, readonly BuildingType[]> = {
  us: ["cigar-factory", "rum-distillery", "lumber-mill", "cannery", "jewelry-factory", "furniture-factory"],
  ussr: ["tenement", "apartment"],
};
type DemandState = Pick<GameSnapshot, "placed" | "superpowers" | "edictCooldowns">;
const rivalOf = (power: Superpower): Superpower => power === "us" ? "ussr" : "us";
const built = (state: Pick<GameSnapshot, "placed">, types: readonly BuildingType[]) => state.placed.filter((building) => !building.underConstruction && !building.ally && types.includes(building.type)).length;

/** Turns two rolls into a demand the island could meet. */
export function newDemand(power: Superpower, state: DemandState, month: number, roll: number): Demand {
  const kinds: DemandKind[] = ["garrison", "works"];
  if (built(state, ["diplomatic-ministry"]) && (state.edictCooldowns.praise ?? 0) <= month) kinds.push("praise");
  if (state.superpowers[rivalOf(power)] > 35) kinds.push("shun");
  const kind = kinds[Math.min(kinds.length - 1, Math.floor(roll * kinds.length))];
  const target = kind === "garrison" ? built(state, ["guard-station", "army-base"]) + 1 : kind === "works" ? built(state, worksFor[power]) + 1
    : kind === "shun" ? Math.round(state.superpowers[rivalOf(power)] - 10) : month;
  return { power, kind, until: month + demandMonths, target };
}

export function demandText(demand: Demand): string {
  const who = demand.power === "us" ? "Washington" : "Moscow";
  const rival = demand.power === "us" ? "Moscow" : "Washington";
  return demand.kind === "praise" ? `${who} wants a public speech of praise`
    : demand.kind === "shun" ? `${who} wants relations with ${rival} down to ${demand.target}`
    : demand.kind === "garrison" ? `${who} wants another guard station or army base`
    : `${who} wants another ${demand.power === "us" ? "factory" : "tenement or apartment block"}`;
}

export function demandMet(demand: Demand, state: DemandState): boolean {
  // A speech sets the shared praise cooldown; `issueEdict` settles that demand itself.
  return demand.kind === "shun" ? state.superpowers[rivalOf(demand.power)] <= demand.target
    : demand.kind === "garrison" ? built(state, ["guard-station", "army-base"]) >= demand.target
    : demand.kind === "works" ? built(state, worksFor[demand.power]) >= demand.target : false;
}

/** Monthly rent lost to demands that were refused. */
export function rentLost(cuts: Record<Superpower, number>, allies: readonly Superpower[]): number {
  return allies.reduce((sum, power) => sum + baseRent * (1 - rentAfterRefusal ** cuts[power]), 0);
}
