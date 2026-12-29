import type { BuildingType, PlacedBuilding } from "./game";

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
] };
const schooling: PolicySet = { label: "Teaching", options: [
  { id: "secular", name: "Secular", summary: "Standard lessons" },
  { id: "parochial", name: "Church-run", summary: "Pleases the religious and feeds students' faith; intellectuals object" },
] };
const training: PolicySet = { label: "Training", options: [
  { id: "standard", name: "Standard drill", summary: "Ordinary patrols" },
  { id: "elite", name: "Special training", summary: "40% more effective; unhappier staff and less liberty", satisfaction: -15 },
] };
const door: PolicySet = { label: "Dress code", options: [
  { id: "casual", name: "Casual", summary: "Everyone welcome" },
  { id: "formal", name: "Formal", summary: "Better service; budget tourists and the poor are turned away" },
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
  "police-station": training, "guard-station": training,
  dock: { label: "Traffic", options: [
    { id: "all", name: "All ships", summary: "Freighters and passengers" },
    { id: "freight", name: "Freighters only", summary: "No tourists land; loads 25% more cargo" },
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
  cabaret: door, nightclub: door, "gourmet-restaurant": door, casino: door,
};

export const policyIds = [...new Set(Object.values(buildingPolicies).flatMap((set) => set!.options.map((option) => option.id)))];

/** The policy in force, or null for buildings without any. */
export function policyOf(building: Pick<PlacedBuilding, "type" | "policy">): PolicyOption | null {
  const set = buildingPolicies[building.type];
  return set ? set.options.find((option) => option.id === building.policy) ?? set.options[0] : null;
}

export function hasPolicy(building: Pick<PlacedBuilding, "type" | "policy">, id: string): boolean {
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
  return hasPolicy(building, "formal") ? 10 : hasPolicy(building, "preventive") || hasPolicy(building, "maternity") ? -10 : 0;
}

/** Wealth a citizen without a degree needs to pass a formal door. */
export const formalWealth = 40;
export const prisonLabor = 8;
export const firstClassFee = 20;

/** Share of the population clinics and hospitals under one policy can look after, 0–1. */
export function careCoverage(state: { placed: readonly PlacedBuilding[]; buildingOperation: readonly number[]; population: number }, id: "preventive" | "maternity"): number {
  const seats = policyStrength(state, ["clinic"], id) * 24 + policyStrength(state, ["hospital"], id) * 80;
  return state.population ? Math.min(1, seats * 4 / state.population) : 0;
}
