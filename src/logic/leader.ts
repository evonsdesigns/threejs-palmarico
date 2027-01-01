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
  /** Output of every factory. */
  industry?: number;
  /** Price multipliers for particular exports and buildings. */
  goods?: Record<string, number>;
  buildings?: Partial<Record<BuildingType, number>>;
  military?: number;
  entertainment?: number;
  /** One-time additions to the starting treasury and to the buildings given free. */
  funds?: number;
  grants?: readonly BuildingType[];
  democracy?: number;
  fraud?: number;
  pollution?: number;
  church?: number;
  policeLiberty?: number;
  edictCost?: number;
  /** Sports complex quality multiplier; pull on wealthy tourists; extra share of spring breakers. */
  sports?: number;
  wealthyTourists?: number;
  springBreakers?: number;
  wageCap?: number;
  women?: number;
  unschooled?: number;
  noColleges?: true;
  honest?: true;
  cowardly?: true;
}

const factories = ["cigar-factory", "rum-distillery", "lumber-mill", "cannery", "jewelry-factory", "furniture-factory"] as const satisfies readonly BuildingType[];

export interface LeaderOption {
  label: string;
  /** Something the numbers do not say. */
  note?: string;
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
  boston: { label: "Studied in Boston", summary: "Schools teach 20% faster; US +15, USSR −10.", effect: { education: 1.2, us: 15, ussr: -10 } },
  moscow: { label: "Studied in Moscow", summary: "Schools teach 10% faster; communists +10; USSR +15, US −10.", effect: { education: 1.1, factions: { communists: 10 }, ussr: 15, us: -10 } },
  smallholder: { label: "Village farmer", summary: "Farms +20% output; communists +5, intellectuals −5.", effect: { output: { farm: 1.2 }, factions: { communists: 5, intellectuals: -5 } } },
  parish: { label: "Theology teacher", summary: "Schools teach 10% faster and crime −10%; religious and intellectuals +5.", effect: { education: 1.1, crimeRate: 0.9, factions: { religious: 5, intellectuals: 5 } } },
  neighbor: { label: "One of the people", summary: "Communists +15, religious −5.", effect: { factions: { communists: 15, religious: -5 } } },
  distiller: { label: "Rum baron", summary: "Rum sells for 50% more; capitalists +5, religious −10.", effect: { goods: { rum: 1.5, "spiced-rum": 1.5 }, factions: { capitalists: 5, religious: -10 } } },
  novelist: { label: "Radical novelist", summary: "Schools teach 15% faster; communists and intellectuals +8, capitalists −10.", effect: { education: 1.15, factions: { communists: 8, intellectuals: 8, capitalists: -10 } } },
  favorite: { label: "Born lucky", summary: "Approval +5; intellectuals −10.", effect: { approval: 5, factions: { intellectuals: -10 } } },
  striver: { label: "Shoeshine to shareholder", summary: "Factories +10% output; capitalists +10; US +5.", effect: { industry: 1.1, factions: { capitalists: 10 }, us: 5 } },
  heiress: { label: "Heir to a fortune", summary: "$2,000 to start; tourism rating +3; capitalists +10, communists −10.", effect: { funds: 2000, tourism: 3, factions: { capitalists: 10, communists: -10 } } },
  commissioner: { label: "Police commissioner", summary: "Crime −40%; militarists +5; liberty −5.", effect: { crimeRate: 0.6, factions: { militarists: 5 }, liberty: -5 } },
  developer: { label: "Property developer", summary: "Construction costs −20% but pollution +50%; capitalists +10, environmentalists −15.", effect: { cost: 0.8, pollution: 1.5, factions: { capitalists: 10, environmentalists: -15 } } },
  botanist: { label: "Botanist", summary: "Pollution −40%, construction costs +10%; environmentalists +15, intellectuals +5.", effect: { pollution: 0.6, cost: 1.1, factions: { environmentalists: 15, intellectuals: 5 } } },
  crooner: { label: "Bolero star", summary: "Entertainment and tourism income +10%.", effect: { entertainment: 10, tourismIncome: 1.1 } },
  professor: { label: "Law professor", summary: "Schools teach 25% faster; intellectuals +10, militarists −5.", effect: { education: 1.25, factions: { intellectuals: 10, militarists: -5 } } },
  travel: { label: "Budget travel agent", summary: "Tourism rating +20; entertainment +10.", effect: { tourism: 20, entertainment: 10 } },
} as const satisfies Record<string, LeaderOption>;

export const rises = {
  landslide: { label: "Won a landslide election", summary: "Approval +5 and liberty +5; loyalists −5.", effect: { approval: 5, liberty: 5, factions: { loyalists: -5 } } },
  coup: { label: "Seized power in a coup", summary: "Militarists +10; liberty −10, more rebels; guard towers and armories −25%. Few expect elections.", effect: { factions: { militarists: 10 }, liberty: -10, rebels: 0.02, buildings: { "guard-station": 0.75, armory: 0.75 }, democracy: 10 } },
  usChoice: { label: "Installed by Washington", summary: "US +20, USSR −15; $80 a month from Washington; nationalists −10, liberty −10. Few expect elections.", effect: { income: 80, liberty: -10, democracy: 25, us: 20, ussr: -15, factions: { nationalists: -10 } } },
  sovietChoice: { label: "Installed by Moscow", summary: "USSR +20, US −15; soldiers 20% stronger; nationalists −10, liberty −10. Few expect elections.", effect: { military: 1.2, liberty: -10, democracy: 15, ussr: 20, us: -15, factions: { nationalists: -10 } } },
  uprising: { label: "Led a popular uprising", summary: "Communists and nationalists +10, capitalists −15.", effect: { factions: { communists: 10, nationalists: 10, capitalists: -15 } } },
  workersRevolt: { label: "Led a workers' revolution", summary: "Farms +10% output; communists +10; USSR +15, US −10. Few expect elections.", effect: { output: { farm: 1.1 }, factions: { communists: 10 }, ussr: 15, us: -10, democracy: 20 } },
  ownersRevolt: { label: "Led a landowners' revolt", summary: "Factories +10% output; capitalists +10; US +15, USSR −10. Few expect elections.", effect: { industry: 1.1, factions: { capitalists: 10 }, us: 15, ussr: -10, democracy: 30 } },
  socialist: { label: "Elected on a socialist ticket", summary: "Liberty +10; communists +10; USSR +5. Voters expect regular elections.", effect: { liberty: 10, factions: { communists: 10 }, ussr: 5, democracy: 75 } },
  hardliner: { label: "Elected on law and order", summary: "Liberty +5, crime −15%; militarists +10.", effect: { liberty: 5, crimeRate: 0.85, factions: { militarists: 10 }, democracy: 60 } },
  business: { label: "Elected as the business candidate", summary: "Factories +15% output; liberty +10; US +5. Voters expect frequent elections.", effect: { industry: 1.15, liberty: 10, us: 5, factions: { capitalists: 5 }, democracy: 95 } },
  hearth: { label: "Elected on hearth and home", summary: "Liberty +5, tourism rating +3; religious +10.", effect: { liberty: 5, tourism: 3, factions: { religious: 10 }, democracy: 70 } },
  anointed: { label: "Blessed by the bishops", summary: "Churches and cathedrals −25%; religious +15. Few expect elections.", effect: { buildings: { church: 0.75, cathedral: 0.75 }, factions: { religious: 15 }, democracy: 25 } },
  bought: { label: "Bought the election", summary: "Rigging finds 10 more points for half the scandal; intellectuals −5.", effect: { fraud: 10, factions: { intellectuals: -5 }, democracy: 30 } },
  heir: { label: "Inherited the office", summary: "Loyalists +15; approval −5. Few expect elections.", effect: { factions: { loyalists: 15 }, approval: -5, democracy: 30 } },
  buyout: { label: "Bought in by a hotel chain", summary: "Tourism rating +30; a free Hotel; capitalists +10, environmentalists +5; US +15; liberty +10.", effect: { tourism: 30, liberty: 10, us: 15, factions: { capitalists: 10, environmentalists: 5 }, grants: ["hotel"], democracy: 50 } },
} as const satisfies Record<string, LeaderOption>;

export const traits = {
  charismatic: { label: "Charismatic", summary: "Approval +5; state broadcasts persuade half as well again.", note: "State broadcasts persuade more", effect: { approval: 5 } },
  negotiator: { label: "Shrewd negotiator", summary: "Export prices +10%.", effect: { exportPrice: 1.1 } },
  frugal: { label: "Frugal", summary: "Construction costs −10%.", effect: { cost: 0.9 } },
  industrialist: { label: "Industrialist", summary: "Factory upkeep −15%; capitalists +5.", effect: { factoryUpkeep: 0.85, factions: { capitalists: 5 } } },
  diplomat: { label: "Diplomat", summary: "US and USSR +10; a free Diplomatic Ministry and someone to staff it.", effect: { us: 10, ussr: 10, grants: ["diplomatic-ministry"] } },
  lawman: { label: "Former police chief", summary: "Crime −20%; liberty −3.", effect: { crimeRate: 0.8, liberty: -3 } },
  naturalist: { label: "Naturalist", summary: "Environmentalists +15; tourism rating +2.", effect: { factions: { environmentalists: 15 }, tourism: 2 } },
  tireless: { label: "Tireless", summary: "Everyone works 10% faster.", effect: { productivity: 1.1 } },
  financier: { label: "Financial wizard", summary: "Factories +20% output; banks and shops −25%; capitalists +5.", effect: { industry: 1.2, buildings: { bank: 0.75, "souvenir-shop": 0.75, "duty-free-shop": 0.75 }, factions: { capitalists: 5 } } },
  gardener: { label: "Keen gardener", summary: "Pollution halved, factories −10% output; environmentalists +10.", effect: { pollution: 0.5, industry: 0.9, factions: { environmentalists: 10 } } },
  organized: { label: "Runs a tight office", summary: "Schools teach 10% faster; construction costs −10%.", effect: { education: 1.1, cost: 0.9 } },
  warm: { label: "Good listener", summary: "Approval +8; intellectuals −8.", effect: { approval: 8, factions: { intellectuals: -8 } } },
  incorruptible: { label: "Incorruptible", summary: "Crime −30%; religious and intellectuals +10; no Swiss account.", effect: { crimeRate: 0.7, factions: { religious: 10, intellectuals: 10 }, honest: true } },
  bookish: { label: "Bookish", summary: "Schools teach 30% faster.", effect: { education: 1.3 } },
  athletic: { label: "Athletic", summary: "Sports complexes cost 20% less and please half as much again; militarists +5, intellectuals −5.", effect: { sports: 1.5, buildings: { "sports-complex": 0.8 }, factions: { militarists: 5, intellectuals: -5 } } },
  traveled: { label: "Well-traveled", summary: "Tourism rating +10 and wealthier tourists; capitalists +10, intellectuals +5.", effect: { tourism: 10, wealthyTourists: 0.1, factions: { capitalists: 10, intellectuals: 5 } } },
  sociable: { label: "Life of the party", summary: "Tourism rating +10 and more spring breakers; crime +10%; communists +5.", effect: { tourism: 10, springBreakers: 0.15, crimeRate: 1.1, factions: { communists: 5 } } },
} as const satisfies Record<string, LeaderOption>;

export const flaws = {
  gambler: { label: "Gambler", summary: "Loses $60 of state money a month at the tables.", effect: { income: -60 } },
  hotTempered: { label: "Hot-tempered", summary: "Protests and rebel recruiting more likely; intellectuals −10.", effect: { protest: 15, factions: { intellectuals: -10 } } },
  paranoid: { label: "Paranoid", summary: "Liberty −8, and police cost it half as much again; militarists +5.", effect: { liberty: -8, policeLiberty: 1.5, factions: { militarists: 5 } } },
  drinker: { label: "Heavy drinker", summary: "Religious −10; productivity −5%.", effect: { factions: { religious: -10 }, productivity: 0.95 } },
  liar: { label: "Compulsive liar", summary: "Intellectuals −10; US and USSR −5.", effect: { factions: { intellectuals: -10 }, us: -5, ussr: -5 } },
  xenophobe: { label: "Distrusts foreigners", summary: "Nationalists +10; tourism rating −5; US and USSR −10.", effect: { factions: { nationalists: 10 }, tourism: -5, us: -10, ussr: -10 } },
  lightFingered: { label: "Light-fingered", summary: "Factories −10% output; $40 a month goes missing; capitalists and religious −8.", effect: { industry: 0.9, income: -40, factions: { capitalists: -8, religious: -8 } } },
  philanderer: { label: "Philanderer", summary: "Women's respect −10; religious −10.", effect: { women: -10, factions: { religious: -10 } } },
  homely: { label: "Unfortunate looks", summary: "Approval −5; tourism rating −8.", effect: { approval: -5, tourism: -8 } },
  indigestion: { label: "Notorious indigestion", summary: "US −10, USSR −5; the palace guard wants $40 a month more.", effect: { us: -10, ussr: -5, income: -40 } },
  timid: { label: "Timid", summary: "The palace falls to half as many rebels; militarists −5.", effect: { cowardly: true, factions: { militarists: -5 } } },
  dim: { label: "Dim", summary: "Schools teach half as fast; no colleges.", effect: { education: 0.5, noColleges: true } },
  pompous: { label: "Pompous", summary: "Edicts cost 30% more; US −10.", effect: { edictCost: 1.3, us: -10 } },
  hotMic: { label: "Swears on air", summary: "Foreign papers pay $80 a month for the quotes; approval −5; US and USSR −15.", effect: { income: 80, approval: -5, us: -15, ussr: -15 } },
  miser: { label: "Miser", summary: "Nobody earns more than $12 a month; construction costs −5%; communists −10.", effect: { wageCap: 12, cost: 0.95, factions: { communists: -10 } } },
  zealot: { label: "Zealot", summary: "People need church half as often again; religious +5, intellectuals −20.", effect: { church: 1.5, factions: { religious: 5, intellectuals: -20 } } },
  crowdPleaser: { label: "Panders to the crowd", summary: "Unschooled citizens' respect +8; intellectuals −20; US and USSR −10.", effect: { unschooled: 8, factions: { intellectuals: -20 }, us: -10, ussr: -10 } },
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

/** One-time money and free buildings, beyond the campaign money flaws bring. */
export function leaderFunds(leader: Leader): number {
  return (leaderOptions(leader) as { effect: LeaderEffect }[]).reduce((sum, { effect }) => sum + (effect.funds ?? 0), 0);
}
export function leaderGrants(leader: Leader): BuildingType[] {
  return (leaderOptions(leader) as { effect: LeaderEffect }[]).flatMap(({ effect }) => effect.grants ?? []);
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
    goodPrices: { ...base.goodPrices },
    buildingCosts: { ...base.buildingCosts },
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
    result.militaryMultiplier *= effect.military ?? 1;
    result.entertainmentModifier += effect.entertainment ?? 0;
    // Optional modifiers stay absent unless a choice sets them.
    if (effect.pollution !== undefined) result.pollutionMultiplier = (result.pollutionMultiplier ?? 1) * effect.pollution;
    if (effect.church !== undefined) result.churchNeed = (result.churchNeed ?? 1) * effect.church;
    if (effect.policeLiberty !== undefined) result.policeLiberty = (result.policeLiberty ?? 1) * effect.policeLiberty;
    if (effect.edictCost !== undefined) result.edictCostMultiplier = (result.edictCostMultiplier ?? 1) * effect.edictCost;
    if (effect.sports !== undefined) result.sportsQuality = (result.sportsQuality ?? 1) * effect.sports;
    if (effect.wealthyTourists !== undefined) result.wealthyTourists = effect.wealthyTourists;
    if (effect.springBreakers !== undefined) result.springBreakers = effect.springBreakers;
    if (effect.wageCap !== undefined) result.wageCap = effect.wageCap;
    if (effect.women !== undefined) result.womensRespect = effect.women;
    if (effect.unschooled !== undefined) result.unschooledRespect = effect.unschooled;
    if (effect.democracy !== undefined) result.democracy = effect.democracy;
    if (effect.fraud !== undefined) result.fraud = effect.fraud;
    if (effect.noColleges) result.noColleges = true;
    if (effect.honest) result.honest = true;
    if (effect.cowardly) result.cowardly = true;
    for (const [good, value] of Object.entries(effect.goods ?? {})) result.goodPrices![good] = (result.goodPrices![good] ?? 1) * value;
    for (const [type, value] of Object.entries(effect.buildings ?? {})) result.buildingCosts![type as BuildingType] = (result.buildingCosts![type as BuildingType] ?? 1) * (value ?? 1);
    const output = { ...(effect.industry ? Object.fromEntries(factories.map((type) => [type, effect.industry])) : {}), ...effect.output };
    for (const [type, value] of Object.entries(output)) {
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

const factionLabels: Record<FactionId, string> = {
  communists: "Communist Faction", capitalists: "Capitalist Faction", religious: "Religious Faction", intellectuals: "Intellectual Faction",
  militarists: "Militarist Faction", environmentalists: "Environmentalist Faction", nationalists: "Nationalist Faction", loyalists: "Loyalist Faction",
};
const buildingLabels: Partial<Record<BuildingType, string>> = {
  farm: "Farm", ranch: "Ranch", mine: "Mine", "logging-camp": "Logging", "guard-station": "Guard Station", armory: "Armory", church: "Church", cathedral: "Cathedral",
  bank: "Bank", "souvenir-shop": "Souvenir Shop", "duty-free-shop": "Duty-Free Shop", "sports-complex": "Sports Complex",
};
const offsets = { approval: "Overall Respect", us: "Relations With USA", ussr: "Relations With USSR", liberty: "Liberty", crime: "Crime", tourism: "Tourism Rating",
  entertainment: "Entertainment", women: "Women's Respect", unschooled: "Respect of the Unschooled", protest: "Protests", fraud: "Rigged Votes" } as const;
const rates = { productivity: "Overall Productivity", industry: "Factory Productivity", education: "Education", military: "Soldiers' Strength", exportPrice: "Export Prices",
  tourismIncome: "Tourism Income", cost: "Construction Costs", factoryUpkeep: "Factory Upkeep", crimeRate: "Crime", pollution: "Pollution", church: "Need for Church",
  policeLiberty: "Liberty Lost to Police", edictCost: "Edict Costs", sports: "Sports Quality" } as const;

export interface EffectRow { label: string; value?: string }

/** How often voters expect an election, in words. */
export function democracyExpectations(democracy: number): string {
  return democracy < 20 ? "Very Low" : democracy < 40 ? "Low" : democracy <= 60 ? "Normal" : democracy <= 80 ? "High" : "Very High";
}

/** What one choice, or a whole dossier, comes to: one line for each thing it changes. */
export function effectRows(options: readonly LeaderOption[]): EffectRow[] {
  const rows: EffectRow[] = [];
  const signed = (value: number) => `${value > 0 ? "+" : "\u2212"}${Math.abs(Math.round(value))}%`;
  const effects = options.map((option) => option.effect);
  const sum = (label: string, values: (number | undefined)[]) => {
    const total = values.reduce<number>((all, value) => all + (value ?? 0), 0);
    if (total) rows.push({ label, value: signed(total) });
  };
  const rate = (label: string, values: (number | undefined)[]) => {
    const total = (values.reduce<number>((all, value) => all * (value ?? 1), 1) - 1) * 100;
    if (Math.round(total)) rows.push({ label, value: signed(total) });
  };
  const keys = <Key extends string>(pick: (effect: LeaderEffect) => Partial<Record<Key, number>> | undefined) =>
    [...new Set(effects.flatMap((effect) => Object.keys(pick(effect) ?? {}) as Key[]))];
  const democracy = [...effects].reverse().find((effect) => effect.democracy !== undefined)?.democracy;
  if (democracy !== undefined) rows.push({ label: "Democracy Expectations", value: democracyExpectations(democracy) });
  for (const key of Object.keys(offsets) as (keyof typeof offsets)[]) {
    sum(offsets[key], effects.map((effect) => effect[key]));
    if (key === "approval") for (const id of keys((effect) => effect.factions)) sum(factionLabels[id], effects.map((effect) => effect.factions?.[id]));
  }
  for (const key of Object.keys(rates) as (keyof typeof rates)[]) rate(rates[key], effects.map((effect) => effect[key]));
  for (const type of keys((effect) => effect.output)) rate(`${buildingLabels[type] ?? type} Productivity`, effects.map((effect) => effect.output?.[type]));
  for (const type of keys((effect) => effect.buildings)) rate(`${buildingLabels[type] ?? type} Cost`, effects.map((effect) => effect.buildings?.[type]));
  if (effects.some((effect) => effect.goods?.rum)) rate("Rum Prices", effects.map((effect) => effect.goods?.rum));
  const income = effects.reduce((total, effect) => total + (effect.income ?? 0), 0);
  if (income) rows.push({ label: income > 0 ? "Monthly Income" : "Monthly Losses", value: `$${Math.abs(income)}` });
  const funds = effects.reduce((total, effect) => total + (effect.funds ?? 0), 0);
  if (funds) rows.push({ label: "Starting Funds", value: `+$${funds.toLocaleString("en")}` });
  const notes = new Set<string>();
  options.forEach(({ effect, note }) => {
    if (note) notes.add(note);
    if ((effect.rebels ?? 0) > 0) notes.add("More Rebels");
    if (effect.wealthyTourists) notes.add("Wealthier Tourists");
    if (effect.springBreakers) notes.add("More Spring Breakers");
    if (effect.wageCap) notes.add(`Nobody Earns Over $${effect.wageCap} a Month`);
    if (effect.noColleges) notes.add("No Colleges");
    if (effect.honest) notes.add("No Swiss Account");
    if (effect.cowardly) notes.add("Palace Falls to Half as Many Rebels");
    effect.grants?.forEach((type) => notes.add(type === "hotel" ? "Free Hotel" : "Free Diplomatic Ministry"));
  });
  notes.forEach((label) => rows.push({ label }));
  return rows;
}
