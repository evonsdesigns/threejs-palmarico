import { dungeonCells } from "./building-form";
import { isAdult, isFemale } from "./households";
import { evictionMonths, evictionRespect, type GameSnapshot } from "./game";
import { currentMonthIndex } from "./edicts";
import { refusalRespect, refusalResentment } from "./elections";
import { hungerRespect, maxHungerRespect } from "./food";
import { citizenJobSatisfaction } from "./employment";
import { citizenHome, citizenHousingSatisfaction, isHome } from "./housing";
import { neighborhoodAdjustment, neighborhoodOf } from "./neighborhood";
import { expectations, categorySatisfaction, citizenGrievances, citizenPriorities, grievanceCap, topPriorities, weightedHappiness, weightedWellbeing } from "./happiness";
import { robberyOf, robberyRespect } from "./crime";
import { outrageLeft, outrageMonths } from "./arrests";
import { hasPolicy } from "./building-policies";
import { mediaLiberty, mediaRespect, programsFor } from "./media";

export interface Prisoner {
  citizenId: number;
  buildingIndex: number;
  releaseAt: number;
}

export type CitizenOrderAction = "arrest" | "capture" | "eliminate";
export type CitizenOrderStatus = "queued" | "en-route" | "waiting-for-target" | "waiting-for-staff" | "waiting-for-cell" | "blocked" | "fleeing" | "resisting";

export interface CitizenOrder {
  id: number;
  action: CitizenOrderAction;
  citizenId: number;
  source: number;
  destination: number | null;
  cost: number;
  skim: number;
  status: CitizenOrderStatus;
}

export type CitizenOrderEvent = { type: "arrived"; orderId: number; witnesses?: number[] }
  | { type: "escaped"; orderId: number }
  | { type: "status"; orderId: number; status: CitizenOrderStatus };

export const citizenOrderStatusLabels: Record<CitizenOrderStatus, string> = {
  queued: "Waiting for an available officer",
  "en-route": "Officer travelling to the target",
  "waiting-for-target": "Waiting for the target to appear outside",
  "waiting-for-staff": "Waiting for security staff",
  "waiting-for-cell": "Waiting for a staffed reserved cell",
  blocked: "No safe walking route; officer will retry",
  fleeing: "On the run, with the officer in pursuit",
  resisting: "Struggling with the officer",
};

export function citizenOrderBlock(state: GameSnapshot, order: CitizenOrder): "waiting-for-staff" | "waiting-for-cell" | null {
  const sourceType = order.action === "eliminate" ? "guard-station" : "police-station";
  if (state.placed[order.source]?.type !== sourceType || !(state.buildingStaffing[order.source] > 0)) return "waiting-for-staff";
  if (order.action === "eliminate") return null;
  const destination = order.destination;
  if (destination === null) throw new Error("A detention order has no reserved facility.");
  const type = order.action === "arrest" ? "prison" : "colonial-fort";
  if (state.placed[destination]?.type !== type || type === "colonial-fort" && state.placed[destination].development !== "dungeon") return "waiting-for-cell";
  const capacity = type === "prison" ? Math.floor(8 * state.buildingStaffing[destination]) : Math.ceil(dungeonCells * state.buildingStaffing[destination]);
  const occupied = state.prisoners.filter((entry) => entry.buildingIndex === destination).length;
  const ahead = state.citizenOrders.filter((entry) => entry.destination === destination && entry.id < order.id).length;
  return occupied + ahead < capacity ? null : "waiting-for-cell";
}

/** Every island is founded in January 1950. */
const foundingMonth = 1950 * 12;

const present = new WeakMap<object, Set<number>>();
const settled = new WeakMap<GameSnapshot, Map<number, ReturnType<typeof rateCitizen>>>();
/** What can change without anyone thinking differently of El Presidente. */
const beside = new Set<keyof GameSnapshot>(["averageRespect", "notice", "noticeLog", "ledger", "ledgerHistory", "politicalHistory", "islandHistory", "paused", "speed", "inspectedCitizen", "inspectedTourist"]);
/**
 * Marks a snapshot as final, so each citizen on it need only be rated once; ratings made of
 * the snapshot before stand where nothing they rest on has changed.
 */
export function settleRatings(state: GameSnapshot, before?: GameSnapshot) {
  const known = before && settled.get(before);
  const same = known && (Object.keys(state) as (keyof GameSnapshot)[]).every((key) => state[key] === before[key] || beside.has(key));
  settled.set(state, same ? known : new Map());
}

/** How a citizen is faring and what they think of El Presidente, or null if they are not on the island. */
export function citizenStatus(state: GameSnapshot, citizenId: number) {
  const ratings = settled.get(state);
  if (!ratings) return rateCitizen(state, citizenId);
  let status = ratings.get(citizenId);
  if (status === undefined) ratings.set(citizenId, status = rateCitizen(state, citizenId));
  return status;
}

function rateCitizen(state: GameSnapshot, citizenId: number) {
  let islanders = present.get(state.citizenIds);
  if (!islanders) present.set(state.citizenIds, islanders = new Set(state.citizenIds));
  if (!islanders.has(citizenId)) return null;
  const month = currentMonthIndex(state);
  const effects = state.activeEdicts.filter((entry) => entry.citizenId === citizenId);
  const bribe = effects.find((entry) => entry.id === "bribe");
  const bribeMonths = bribe?.expiresAt ? Math.max(0, bribe.expiresAt - month) : 0;
  const heretic = effects.some((entry) => entry.id === "heretic");
  const prisoner = state.prisoners.find((entry) => entry.citizenId === citizenId);
  const order = state.citizenOrders.find((entry) => entry.citizenId === citizenId);
  const arrested = prisoner && state.placed[prisoner.buildingIndex].type === "prison";
  const prisonResentment = arrested && hasPolicy(state.placed[prisoner.buildingIndex], "rehabilitation") ? 15 : 35;
  // Temporary policy effects and events sit apart from personal happiness.
  const respectAdjustment = 25 * Math.min(1, bribeMonths / 36) - (heretic ? 25 : 0) - (arrested ? prisonResentment : 0);
  const needs = state.citizenNeeds[citizenId];
  // Happiness: each part counts by how much this citizen cares about it.
  const priorities = citizenPriorities(state, citizenId);
  const wellbeing = weightedWellbeing(needs, priorities);
  const expected = expectations(month - foundingMonth);
  const tolerant = (change: number) => change < 0 ? change * expected : change;
  const wellbeingAdjustment = tolerant((wellbeing - 80) / 4);
  const jobSatisfaction = citizenJobSatisfaction(state, citizenId);
  const jobAdjustment = jobSatisfaction === null ? 0 : (jobSatisfaction - 50) / 5 * priorities.job;
  const housing = citizenHousingSatisfaction(state, citizenId);
  const housingAdjustment = housing === null ? 0 : tolerant((housing - 40) / 6 * priorities.housing);
  const home = state.housingMode === "market" ? citizenHome(state, citizenId) : null;
  const neighborhood = home !== null && isHome(state.placed[home].type) ? neighborhoodOf(state, home) : null;
  const neighborhoodChange = neighborhood ? neighborhoodAdjustment(neighborhood, priorities) : 0;
  const robbery = robberyOf(state, citizenId);
  const crimeChange = robbery && !robbery.solved ? -robberyRespect : 0;
  const programs = programsFor(state, citizenId);
  const broadcast = mediaRespect(programs);
  const openness = mediaLiberty(programs);
  // Anyone who has been to the pictures lately and sat through El Presidente's own.
  const film = needs.lastVisits.entertainment;
  const homeMovie = film?.buildingType === "movie-theater" && month - film.month <= 3
    && state.placed.some((building) => building.id === film.buildingId && hasPolicy(building, "home-movies")) ? 10 : 0;
  const libertyNews = Math.round(openness / 8 * priorities.liberty);
  const leaderRespect = (state.modifiers.womensRespect && isFemale(citizenId) ? state.modifiers.womensRespect : 0)
    + (state.modifiers.unschooledRespect && state.citizenProfiles[citizenId].education === "none" ? state.modifiers.unschooledRespect : 0);
  const satisfaction = categorySatisfaction(needs, jobSatisfaction, housing, neighborhood);
  // A people refused its vote does not feel free, and holds it against El Presidente until it gets one.
  const refused = refusalResentment(state);
  const refusedChange = refused && isAdult(state, citizenId) ? -Math.round(refusalRespect * refused * priorities.liberty) : 0;
  if (satisfaction.liberty !== undefined) satisfaction.liberty = Math.max(0, Math.min(100, satisfaction.liberty + openness - Math.round(25 * refused)));
  // Unmet needs (no church, no clinic, nothing to do, a shack, an ugly or dangerous
  // neighbourhood) sour the citizen on El Presidente, more so the more they care.
  const grievances = citizenGrievances(satisfaction, priorities)
    .map((grievance) => ({ ...grievance, respect: Math.round(tolerant(grievance.respect)) })).filter((grievance) => grievance.respect < 0);
  const grievanceAdjustment = Math.max(-grievanceCap, grievances.reduce((sum, grievance) => sum + grievance.respect, 0));
  const eviction = state.evictions.find((entry) => entry.citizenId === citizenId);
  const evictionLeft = eviction ? Math.max(0, eviction.month + evictionMonths - month) : 0;
  const evictionChange = evictionLeft > 0 ? -Math.round(evictionRespect * evictionLeft / evictionMonths) : 0;
  const outrage = state.outrages.find((entry) => entry.citizenId === citizenId);
  const outrageChange = outrage ? -outrageLeft(outrage, month) : 0;
  const hungryMonths = state.citizenProfiles[citizenId].hunger ?? 0;
  const hungerChange = -Math.min(maxHungerRespect, hungryMonths * hungerRespect);
  const temporaryEffects = [
    ...(hungerChange ? [{ label: "Going hungry", respect: hungerChange, months: null }] : []),
    ...(bribeMonths > 0 ? [{ label: "Bribed", respect: Math.round(25 * Math.min(1, bribeMonths / 36)), months: bribeMonths }] : []),
    ...(heretic ? [{ label: "Branded a heretic", respect: -25, months: null }] : []),
    ...(arrested ? [{ label: "In prison", respect: -prisonResentment, months: Math.max(0, prisoner!.releaseAt - month) }] : []),
    ...(crimeChange ? [{ label: "Robbed (unsolved)", respect: crimeChange, months: null }] : []),
    ...(outrage && outrageChange ? [{ label: outrage.cause === "relative" ? "Security came for a relative" : "Saw security take someone", respect: outrageChange, months: outrage.month + outrageMonths - month }] : []),
    ...(refusedChange ? [{ label: "Refused a vote", respect: refusedChange, months: null }] : []),
    ...(leaderRespect ? [{ label: "El Presidente's character", respect: leaderRespect, months: null }] : []),
    ...(homeMovie ? [{ label: "Saw your home movies", respect: homeMovie, months: null }] : []),
    ...(broadcast ? [{ label: "State broadcasts", respect: broadcast, months: null }] : []),
    ...(libertyNews ? [{ label: "Free news", respect: libertyNews, months: null }] : []),
    ...(evictionChange ? [{ label: "Evicted from home", respect: evictionChange, months: evictionLeft }] : []),
  ];
  return {
    bribeMonths,
    bribeBenefit: Math.round(1000 * Math.min(1, bribeMonths / 36)),
    heretic,
    prisoner,
    order,
    respectAdjustment,
    needs,
    wellbeing: Math.round(wellbeing),
    wellbeingAdjustment,
    priorities, cares: topPriorities(priorities), satisfaction,
    happiness: weightedHappiness(satisfaction, priorities),
    temporaryEffects,
    jobSatisfaction, jobAdjustment, housingSatisfaction: housing, housingAdjustment,
    neighborhood, neighborhoodAdjustment: neighborhoodChange, crimeAdjustment: crimeChange, robbery, evictionAdjustment: evictionChange,
    grievances, grievanceAdjustment,
    respect: Math.max(0, Math.min(100, Math.round(state.approval + leaderRespect + respectAdjustment + wellbeingAdjustment + jobAdjustment + housingAdjustment + neighborhoodChange + crimeChange + evictionChange + outrageChange + hungerChange + refusedChange + grievanceAdjustment + broadcast + libertyNews))),
  };
}
