import type { BuildingType } from "./game";
import type { FactionId, IslandModifiers } from "./island";

/**
 * El Presidente's dossier: one background, one rise to power, up to two traits and up to
 * two flaws, chosen before the island starts. Each choice adds documented, permanent
 * modifiers: faction respect, superpower relations, approval, liberty, crime and
 * economic output. Flaws are pure drawbacks, but each one brings $1,500 of campaign
 * money to the starting treasury. All values are Palmarico estimates.
 */
export interface LeaderEffect {
  factions?: Partial<Record<FactionId, number>>;
  us?: number;
  ussr?: number;
  approval?: number;
  liberty?: number;
  crime?: number;
  tourism?: number;
  /** Monthly income added to (or taken from) the treasury. */
  income?: number;
  /** Multipliers. */
  tourismIncome?: number;
  exportPrice?: number;
  cost?: number;
  education?: number;
  factoryUpkeep?: number;
  crimeRate?: number;
  productivity?: number;
  protest?: number;
  rebels?: number;
  /** Output of particular production buildings. */
  output?: Partial<Record<BuildingType, number>>;
}

export interface LeaderOption {
  label: string;
  summary: string;
  effect: LeaderEffect;
}

export const backgrounds = {
  planter: { label: "Sugar planter's heir", summary: "Farms and ranches +15% output; capitalists +5, communists −5.", effect: { output: { farm: 1.15, ranch: 1.15 }, factions: { capitalists: 5, communists: -5 } } },
  organizer: { label: "Dockworkers' organizer", summary: "Communists +10, capitalists −10; USSR +10, US −10.", effect: { factions: { communists: 10, capitalists: -10 }, ussr: 10, us: -10 } },
  engineer: { label: "Mining engineer", summary: "Mines and logging camps +20% output; environmentalists −10.", effect: { output: { mine: 1.2, "logging-camp": 1.2 }, factions: { environmentalists: -10 } } },
  hotelier: { label: "Seaside hotelier", summary: "Tourism rating +5 and tourism income +15%; nationalists −5.", effect: { tourism: 5, tourismIncome: 1.15, factions: { nationalists: -5 } } },
  colonel: { label: "Army colonel", summary: "Militarists +15, intellectuals −10; liberty −5.", effect: { factions: { militarists: 15, intellectuals: -10 }, liberty: -5 } },
  seminarian: { label: "Former seminarian", summary: "Religious +15, intellectuals −5.", effect: { factions: { religious: 15, intellectuals: -5 } } },
  professor: { label: "Law professor", summary: "Schools teach 25% faster; intellectuals +10, militarists −5.", effect: { education: 1.25, factions: { intellectuals: 10, militarists: -5 } } },
} as const satisfies Record<string, LeaderOption>;

export const rises = {
  landslide: { label: "Won a landslide election", summary: "Approval +5 and liberty +5; loyalists −5.", effect: { approval: 5, liberty: 5, factions: { loyalists: -5 } } },
  coup: { label: "Seized power in a coup", summary: "Militarists +10; liberty −10, more rebels.", effect: { factions: { militarists: 10 }, liberty: -10, rebels: 0.02 } },
  usChoice: { label: "Installed by Washington", summary: "US +20, USSR −15; nationalists −10.", effect: { us: 20, ussr: -15, factions: { nationalists: -10 } } },
  sovietChoice: { label: "Installed by Moscow", summary: "USSR +20, US −15; nationalists −10.", effect: { ussr: 20, us: -15, factions: { nationalists: -10 } } },
  uprising: { label: "Led a popular uprising", summary: "Communists and nationalists +10, capitalists −15.", effect: { factions: { communists: 10, nationalists: 10, capitalists: -15 } } },
  heir: { label: "Inherited the office", summary: "Loyalists +15; approval −5.", effect: { factions: { loyalists: 15 }, approval: -5 } },
} as const satisfies Record<string, LeaderOption>;

export const traits = {
  charismatic: { label: "Charismatic", summary: "Approval +5.", effect: { approval: 5 } },
  negotiator: { label: "Shrewd negotiator", summary: "Export prices +10%.", effect: { exportPrice: 1.1 } },
  frugal: { label: "Frugal", summary: "Construction costs −10%.", effect: { cost: 0.9 } },
  industrialist: { label: "Industrialist", summary: "Factory upkeep −15%; capitalists +5.", effect: { factoryUpkeep: 0.85, factions: { capitalists: 5 } } },
  diplomat: { label: "Diplomat", summary: "US and USSR +10.", effect: { us: 10, ussr: 10 } },
  lawman: { label: "Former police chief", summary: "Crime −20%; liberty −3.", effect: { crimeRate: 0.8, liberty: -3 } },
  naturalist: { label: "Naturalist", summary: "Environmentalists +15; tourism rating +2.", effect: { factions: { environmentalists: 15 }, tourism: 2 } },
} as const satisfies Record<string, LeaderOption>;

export const flaws = {
  gambler: { label: "Gambler", summary: "Loses $60 of state money a month at the tables.", effect: { income: -60 } },
  hotTempered: { label: "Hot-tempered", summary: "Protests and rebel recruiting more likely; intellectuals −10.", effect: { protest: 15, factions: { intellectuals: -10 } } },
  paranoid: { label: "Paranoid", summary: "Liberty −8; militarists +5.", effect: { liberty: -8, factions: { militarists: 5 } } },
  drinker: { label: "Heavy drinker", summary: "Religious −10; productivity −5%.", effect: { factions: { religious: -10 }, productivity: 0.95 } },
  liar: { label: "Compulsive liar", summary: "Intellectuals −10; US and USSR −5.", effect: { factions: { intellectuals: -10 }, us: -5, ussr: -5 } },
  xenophobe: { label: "Distrusts foreigners", summary: "Nationalists +10; tourism rating −5; US and USSR −10.", effect: { factions: { nationalists: 10 }, tourism: -5, us: -10, ussr: -10 } },
} as const satisfies Record<string, LeaderOption>;

export type BackgroundId = keyof typeof backgrounds;
export type RiseId = keyof typeof rises;
export type TraitId = keyof typeof traits;
export type FlawId = keyof typeof flaws;

export interface Leader {
  background: BackgroundId;
  rise: RiseId;
  traits: TraitId[];
  flaws: FlawId[];
}

export const maxTraits = 2;
export const maxFlaws = 2;
export const flawFunding = 1500;

export const backgroundIds = Object.keys(backgrounds) as BackgroundId[];
export const riseIds = Object.keys(rises) as RiseId[];
export const traitIds = Object.keys(traits) as TraitId[];
export const flawIds = Object.keys(flaws) as FlawId[];

export function leaderOptions(leader: Leader): LeaderOption[] {
  return [backgrounds[leader.background], rises[leader.rise], ...leader.traits.map((id) => traits[id]), ...leader.flaws.map((id) => flaws[id])];
}

/** One-time change to U.S. and Soviet relations when the reign begins. */
export function leaderRelations(leader: Leader): { us: number; ussr: number } {
  const total = { us: 0, ussr: 0 };
  for (const { effect } of leaderOptions(leader) as { effect: LeaderEffect }[]) {
    total.us += effect.us ?? 0;
    total.ussr += effect.ussr ?? 0;
  }
  return total;
}

/**
 * Adds a dossier's lasting effects to island modifiers: offsets add, rates multiply.
 * Superpower relations are a one-time shift (`leaderRelations`), not a monthly drift.
 */
export function applyLeader(base: IslandModifiers, leader: Leader): IslandModifiers {
  const result: IslandModifiers = {
    ...base,
    superpowerAdjustments: { ...base.superpowerAdjustments },
    factionAdjustments: { ...base.factionAdjustments },
    outputMultipliers: { ...base.outputMultipliers },
  };
  for (const { effect } of leaderOptions(leader) as { effect: LeaderEffect }[]) {
    for (const [faction, value] of Object.entries(effect.factions ?? {})) {
      result.factionAdjustments[faction as FactionId] = (result.factionAdjustments[faction as FactionId] ?? 0) + (value ?? 0);
    }
    result.approvalModifier += effect.approval ?? 0;
    result.libertyModifier += effect.liberty ?? 0;
    result.crimeModifier += effect.crime ?? 0;
    result.tourismModifier += effect.tourism ?? 0;
    result.monthlyIncome += effect.income ?? 0;
    result.protestChanceModifier += effect.protest ?? 0;
    result.rebelsModifier += effect.rebels ?? 0;
    result.tourismIncomeMultiplier *= effect.tourismIncome ?? 1;
    result.exportPriceMultiplier *= effect.exportPrice ?? 1;
    result.costMultiplier *= effect.cost ?? 1;
    result.educationMultiplier *= effect.education ?? 1;
    result.factoryUpkeepMultiplier *= effect.factoryUpkeep ?? 1;
    result.crimeMultiplier *= effect.crimeRate ?? 1;
    result.productivityMultiplier *= effect.productivity ?? 1;
    for (const [type, value] of Object.entries(effect.output ?? {})) {
      result.outputMultipliers![type as BuildingType] = (result.outputMultipliers![type as BuildingType] ?? 1) * (value ?? 1);
    }
  }
  return result;
}

/** Why a dossier is invalid, or null. */
export function leaderProblem(leader: Leader): string | null {
  if (!backgroundIds.includes(leader.background)) return "Choose a background.";
  if (!riseIds.includes(leader.rise)) return "Choose how you rose to power.";
  if (leader.traits.length > maxTraits || new Set(leader.traits).size !== leader.traits.length || leader.traits.some((id) => !traitIds.includes(id))) return `Choose up to ${maxTraits} different traits.`;
  if (leader.flaws.length > maxFlaws || new Set(leader.flaws).size !== leader.flaws.length || leader.flaws.some((id) => !flawIds.includes(id))) return `Choose up to ${maxFlaws} different flaws.`;
  return null;
}

/** Net faction respect from a dossier, for the summary. */
export function leaderFactionTotals(leader: Leader): Partial<Record<FactionId, number>> {
  const totals: Partial<Record<FactionId, number>> = {};
  for (const { effect } of leaderOptions(leader) as { effect: LeaderEffect }[]) {
    for (const [faction, value] of Object.entries(effect.factions ?? {})) totals[faction as FactionId] = (totals[faction as FactionId] ?? 0) + (value ?? 0);
  }
  return totals;
}

/** Reads a dossier from URL parameters; null when no background is chosen. */
export function parseLeader(params: URLSearchParams): Leader | null {
  const background = params.get("background") as BackgroundId | null;
  if (!background || !backgroundIds.includes(background)) return null;
  const rise = params.get("rise") as RiseId | null;
  const list = (key: string) => (params.get(key) ?? "").split(",").filter(Boolean);
  const leader: Leader = {
    background, rise: rise && riseIds.includes(rise) ? rise : "landslide",
    traits: [...new Set(list("traits") as TraitId[])].filter((id) => traitIds.includes(id)).slice(0, maxTraits),
    flaws: [...new Set(list("flaws") as FlawId[])].filter((id) => flawIds.includes(id)).slice(0, maxFlaws),
  };
  return leader;
}

export function leaderParams(leader: Leader, params: URLSearchParams) {
  params.set("background", leader.background);
  params.set("rise", leader.rise);
  if (leader.traits.length) params.set("traits", leader.traits.join(","));
  if (leader.flaws.length) params.set("flaws", leader.flaws.join(","));
}
