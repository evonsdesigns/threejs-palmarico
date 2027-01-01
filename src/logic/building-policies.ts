import type { BuildingType, PlacedBuilding } from "./game";
import type { DevelopmentId } from "./building-form";

/**
 * How a building is run. Each type here offers a few options; the first is the default
 * and is what a building without a `policy` does. Effects are Palmarico estimates.
 */
export interface PolicyOption {
  id: string;
  name: string;
  summary: string;
  /** Extra monthly upkeep. */
  upkeep?: number;
  /** Job satisfaction change for the staff. */
  satisfaction?: number;
}
export interface PolicySet { label: string; options: readonly PolicyOption[] }

const care: PolicySet = { label: "Care", options: [
  { id: "general", name: "General care", summary: "Treats whoever comes" },
  { id: "preventive", name: "Preventive care", summary: "People need a doctor half as often; visits are worth less" },
  { id: "maternity", name: "Maternity ward", summary: "Up to 50% more births; visits are worth less" },
  { id: "elder", name: "Elder care", summary: "Up to half as many deaths from old age; visits are worth less" },
] };
const schooling: PolicySet = { label: "Teaching", options: [
  { id: "secular", name: "Secular", summary: "Standard lessons" },
  { id: "parochial", name: "Church-run", summary: "Pleases the religious and feeds students' faith; intellectuals object" },
  { id: "military", name: "Cadet corps", summary: "Graduates start as trained soldiers; pleases militarists, not intellectuals" },
] };
const training: PolicySet = { label: "Training", options: [
  { id: "standard", name: "Standard drill", summary: "Ordinary patrols" },
  { id: "elite", name: "Special training", summary: "40% more effective; unhappier staff and less liberty", satisfaction: -15 },
] };
const door: PolicySet = { label: "Dress code", options: [
  { id: "casual", name: "Casual", summary: "Everyone welcome" },
  { id: "formal", name: "Formal", summary: "Better service; budget tourists and the poor are turned away" },
] };
const guide: PolicySet = { label: "Guide", options: [
  { id: "handout", name: "Typed handout", summary: "Plain but free" },
  { id: "brochure", name: "Color brochure", summary: "Better visits", upkeep: 10 },
] };
const rates: PolicySet = { label: "Rates", options: [
  { id: "standard", name: "Standard", summary: "The same rate all year" },
  { id: "automatic", name: "By demand", summary: "Half price when empty, full price when full" },
  { id: "premium", name: "Premium", summary: "Rooms cost half as much again; guests grumble" },
] };

export const buildingPolicies: Partial<Record<BuildingType, PolicySet>> = {
  newspaper: { label: "Edition", options: [
    { id: "free-press", name: "The Open Page", summary: "Uncensored news: readers feel freer" },
    { id: "classifieds", name: "Bargain Classifieds", summary: "Sells for about $1 a reader" },
    { id: "red-banner", name: "The Red Banner", summary: "Wins over and recruits communists" },
    { id: "ledger", name: "The Island Ledger", summary: "Wins over and recruits capitalists" },
    { id: "bugle", name: "The Bugle", summary: "Wins over and recruits militarists" },
    { id: "good-tidings", name: "Good Tidings", summary: "Wins over and recruits the religious" },
  ] },
  "radio-station": { label: "Program", options: [
    { id: "palace-hour", name: "The Palace Hour", summary: "Listeners respect you more" },
    { id: "open-mic", name: "Open Microphone", summary: "Listeners feel much freer" },
    { id: "pop-parade", name: "Pop Parade", summary: "About $2 a listener under 26" },
    { id: "folk-dance", name: "Folk Dance", summary: "About $1 a listener without schooling" },
    { id: "opera", name: "Opera Night", summary: "About $4 a college-educated listener" },
  ] },
  "tv-station": { label: "Program", options: [
    { id: "state-news", name: "State Television", summary: "Viewers respect you much more" },
    { id: "world-news", name: "World News", summary: "Viewers feel far freer" },
    { id: "classroom", name: "Classroom of the Air", summary: "Viewers gain job experience twice as fast" },
    { id: "comedy", name: "Comedy Hour", summary: "About $1 an adult viewer" },
    { id: "wrestling", name: "Masked Wrestling", summary: "About $3 a man without schooling" },
    { id: "serials", name: "Love and Hurricanes", summary: "About $2 a woman viewer" },
  ] },
  ranch: { label: "Herd", options: [
    { id: "cattle", name: "Cattle", summary: "Beef fetches more; hard on the pasture, and needs rain" },
    { id: "goats", name: "Goats", summary: "Cheaper meat; easy on the land, wet or dry" },
  ] },
  clinic: care, hospital: care,
  "high-school": schooling, college: schooling,
  prison: { label: "Regime", options: [
    { id: "cells", name: "Cells", summary: "Inmates serve their time" },
    { id: "labor", name: "Prison labor", summary: "Earns $8 an inmate a month; costs liberty" },
    { id: "rehabilitation", name: "Rehabilitation", summary: "Inmates resent you less and go free twice as soon", upkeep: 10 },
  ] },
  "police-station": training, "guard-station": training, palace: training,
  "fishermans-wharf": { label: "Waste", options: [
    { id: "dumped", name: "Back to the sea", summary: "Costs nothing; fouls the nearby beaches" },
    { id: "clean-waste", name: "Clean disposal", summary: "Keeps the beaches clean", upkeep: 10 },
  ] },
  dock: { label: "Traffic", options: [
    { id: "all", name: "All ships", summary: "Freighters and passengers" },
    { id: "freight", name: "Freighters only", summary: "No tourists land; loads 25% more cargo" },
    { id: "passengers", name: "Liners and yachts", summary: "More and wealthier tourists; no cargo" },
  ] },
  airport: { label: "Cabin", options: [
    { id: "economy", name: "Economy", summary: "Mostly budget and middle-class tourists" },
    { id: "first-class", name: "First class", summary: "Fewer but wealthier tourists, each paying a $20 fee" },
  ] },
  "electric-power-plant": { label: "Fuel", options: [
    { id: "coal", name: "Coal", summary: "Cheap and dirty" },
    { id: "gas", name: "Natural gas", summary: "60% less pollution; dearer", upkeep: 60 },
  ] },
  "diplomatic-ministry": { label: "Leaning", options: [
    { id: "neutral", name: "Neutral", summary: "Even-handed" },
    { id: "pro-us", name: "Pro-American", summary: "U.S. relations rise each month, Soviet relations slip" },
    { id: "pro-ussr", name: "Pro-Soviet", summary: "Soviet relations rise each month, U.S. relations slip" },
  ] },
  cabaret: door, nightclub: door, "gourmet-restaurant": door,
  pool: door, spa: door, "beach-site": door, "tennis-court": door, "miniature-golf": door,
  "scenic-outlook": guide, "archaeological-site": guide, "nature-preserve": guide, conservatory: guide,
  hotel: rates, "luxury-hotel": rates, "cheap-motel": rates, "beach-villa": rates, bungalow: rates,
  condominium: { label: "Tenants", options: [
    { id: "residents", name: "Residents", summary: "Homes for islanders" },
    { id: "time-share", name: "Tourist time-share", summary: "Two maids keep 8 rooms for tourists; residents move out" },
  ] },
  casino: { label: "Tables", options: [
    { id: "blackjack", name: "Blackjack", summary: "Everyone welcome" },
    { id: "slots", name: "Nickel slots", summary: "Cheaper and shabbier; draws petty crime" },
    { id: "baccarat", name: "Baccarat", summary: "Better and dearer; budget tourists and the poor are turned away" },
  ] },
  "movie-theater": { label: "Showing", options: [
    { id: "matinees", name: "Matinees", summary: "Whatever arrives on the boat" },
    { id: "premieres", name: "World premieres", summary: "A much better show", upkeep: 25 },
    { id: "blessed", name: "Films the bishop likes", summary: "Religious respect +10" },
    { id: "hollywood", name: "Hollywood classics", summary: "Capitalist respect +10" },
    { id: "epics", name: "Russian epics", summary: "Communist respect +10" },
    { id: "home-movies", name: "El Presidente's home movies", summary: "Moviegoers respect you more" },
  ] },
  "sports-complex": { label: "Crowd", options: [
    { id: "family", name: "Family day", summary: "Beer in moderation" },
    { id: "dry", name: "No alcohol", summary: "Duller, but a calmer neighborhood" },
    { id: "rowdy", name: "Rowdy", summary: "More fun; crime nearby" },
  ] },
  marina: { label: "Boats", options: [
    { id: "tours", name: "Boat tours", summary: "Around the bay and back" },
    { id: "charter", name: "Charter fishing", summary: "Better and dearer trips", upkeep: 50 },
  ] },
  "souvenir-shop": { label: "Stock", options: [
    { id: "shirts", name: "T-shirts", summary: "Cheap and cheerful" },
    { id: "crafts", name: "Arts and crafts", summary: "Better goods at better prices", upkeep: 15 },
  ] },
  "duty-free-shop": { label: "Allowance", options: [
    { id: "legal", name: "Legal limit", summary: "One bottle each" },
    { id: "unlimited", name: "No limit", summary: "Tourists spend more; smuggling breeds crime" },
  ] },
  "el-prez-home": { label: "Extras", options: [
    { id: "quiet", name: "Quiet shrine", summary: "Just the house" },
    { id: "loudspeakers", name: "Loudspeakers", summary: "Speeches all day: loyalist respect +10, liberty falls" },
    { id: "retirement", name: "Presidential retirement fund", summary: "Admissions go to your Swiss account" },
  ] },
};

/** Settings for each development of the Colonial Fort. */
export const developmentPolicies: Record<DevelopmentId, PolicySet> = {
  museum: guide,
  dungeon: { label: "Rations", options: [
    { id: "gruel", name: "Regular gruel", summary: "Three bowls a day" },
    { id: "thin", name: "Thin gruel", summary: "Saves $15 a month; costs liberty", upkeep: -15 },
  ] },
  dig: { label: "Finds", options: [
    { id: "display", name: "Display room", summary: "Visitors see the finds" },
    { id: "auction", name: "Private auction", summary: "Sells about $90 a month; no visitors, and intellectuals object" },
  ] },
};

export function policySetOf(building: Pick<PlacedBuilding, "type" | "development">): PolicySet | undefined {
  return building.development ? developmentPolicies[building.development] : buildingPolicies[building.type];
}

export const policyIds = [...new Set([...Object.values(buildingPolicies), ...Object.values(developmentPolicies)].flatMap((set) => set!.options.map((option) => option.id)))];

/** The policy in force, or null for buildings without any. */
export function policyOf(building: Pick<PlacedBuilding, "type" | "policy" | "development">): PolicyOption | null {
  const set = policySetOf(building);
  return set ? set.options.find((option) => option.id === building.policy) ?? set.options[0] : null;
}

export function hasPolicy(building: Pick<PlacedBuilding, "type" | "policy" | "development">, id: string): boolean {
  return building.policy === id ? policyOf(building)?.id === id : building.policy === undefined && policyOf(building)?.id === id;
}

/** Operating strength, in fully staffed buildings, of a type run under one policy. */
export function policyStrength(state: { placed: readonly PlacedBuilding[]; buildingOperation: readonly number[] }, types: readonly BuildingType[], id: string): number {
  return state.placed.reduce((sum, building, index) => sum + (types.includes(building.type) && !building.underConstruction && hasPolicy(building, id) ? state.buildingOperation[index] ?? 0 : 0), 0);
}

export const eliteTraining = 1.4;
/** How much more effective a security building's training makes it. */
export function trainingFactor(building: Pick<PlacedBuilding, "type" | "policy">): number {
  return hasPolicy(building, "elite") ? eliteTraining : 1;
}

/** Service quality change from how the place is run. */
export function policyQuality(building: Pick<PlacedBuilding, "type" | "policy">): number {
  return qualities[policyOf(building)?.id ?? ""] ?? 0;
}
const qualities: Record<string, number> = {
  formal: 10, preventive: -10, maternity: -10, elder: -10, brochure: 10, slots: -10, baccarat: 15, premieres: 20,
  dry: -10, rowdy: 10, charter: 15, crafts: 10, unlimited: 10, premium: -10,
};
const fees: Record<string, number> = { slots: 0.6, baccarat: 1.6, charter: 1.5, crafts: 1.5, unlimited: 1.5 };
const crimes: Record<string, number> = { slots: 4, rowdy: 6, dry: -3, unlimited: 5 };
/** What tourists pay here, against the usual fee. */
export function policyFee(building: Pick<PlacedBuilding, "type" | "policy">): number {
  return fees[policyOf(building)?.id ?? ""] ?? 1;
}
/** Crime the way a place is run adds to the streets around it. */
export function policyCrime(building: Pick<PlacedBuilding, "type" | "policy">): number {
  return crimes[policyOf(building)?.id ?? ""] ?? 0;
}
/** Whether budget tourists and the poor are turned away at the door. */
export function isExclusive(building: Pick<PlacedBuilding, "type" | "policy">): boolean {
  return hasPolicy(building, "formal") || hasPolicy(building, "baccarat");
}
/** A room's price under the building's rate policy, given how full it is (0–1). */
export function roomRate(building: Pick<PlacedBuilding, "type" | "policy">, base: number, occupancy: number): number {
  return Math.round(base * (hasPolicy(building, "automatic") ? 0.5 + 0.5 * Math.min(1, Math.max(0, occupancy)) : hasPolicy(building, "premium") ? 1.5 : 1));
}

/** Wealth a citizen without a degree needs to pass a formal door. */
export const formalWealth = 40;
export const prisonLabor = 8;
export const firstClassFee = 20;
/** What a fully staffed dig earns a month selling its finds. */
export const auctionIncome = 90;
/** Months of soldiering a cadet school's graduate is credited with. */
export const cadetExperience = 12;

/** Share of the population clinics and hospitals under one policy can look after, 0–1. */
export function careCoverage(state: { placed: readonly PlacedBuilding[]; buildingOperation: readonly number[]; population: number }, id: "preventive" | "maternity" | "elder"): number {
  const seats = policyStrength(state, ["clinic"], id) * 24 + policyStrength(state, ["hospital"], id) * 80;
  return state.population ? Math.min(1, seats * 4 / state.population) : 0;
}
