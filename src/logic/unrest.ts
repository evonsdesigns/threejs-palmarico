import type { GameSnapshot } from "./game";
import type { CitizenProfile } from "./citizen-profiles";
import { citizenStatus } from "./citizens";
import { factionIds } from "./island";
import { childrenOf, isAdult, lifeRoll } from "./households";
import { conscriptFlight, citizenBeliefs, membershipThreshold } from "./politics";
import { citizenAge } from "./citizen-profiles";
import { refusalResentment } from "./elections";
import { citizenServiceNeeds, neglectedServices } from "./citizen-needs";

/**
 * Rebels, protests and coups as developing threats. Rebels are former citizens who
 * left for a jungle hideout; protests and coups build up over months, with warnings,
 * before they strike. Thresholds and rates are Palmarico estimates.
 */
export interface Rebel {
  citizenId: number;
  joinedAt: number;
  profile: CitizenProfile;
  /** Island approval when they fled; amnesty needs conditions to have improved since. */
  approvalAtJoin?: number;
}

/**
 * The manual: a rebel considers coming home only once overall happiness has improved by
 * at least 5% since they fled, more readily at 10%, and four times as readily while
 * Amnesty is in effect. Monthly chances are Palmarico estimates.
 */
export const amnestyGain = 5;
export const eagerGain = 10;

export function rebelGain(rebel: Rebel, approval: number): number {
  return approval - (rebel.approvalAtJoin ?? 0);
}

/** Chance each month that a rebel gives up and comes home. */
export function rebelReturnChance(rebel: Rebel, approval: number, amnesty: boolean): number {
  const gain = rebelGain(rebel, approval);
  const base = gain >= eagerGain ? 0.05 : gain >= amnestyGain ? 0.025 : 0;
  return Math.min(0.9, base * (amnesty ? 4 : 1));
}

/** Whether a rebel accepts the Amnesty edict on the day it is issued (`roll` 0–1). */
export function acceptsAmnesty(rebel: Rebel, approval: number, roll: number): boolean {
  const gain = rebelGain(rebel, approval);
  return gain >= eagerGain || (gain >= amnestyGain && roll < 0.5);
}

export interface Unrest {
  /** 0–100: general strike pressure from widespread unhappiness. */
  protest: number;
  /** 0–100: army officers plotting when militarists are unhappy. */
  coup: number;
  /** Month the current general strike ends, if one is under way. */
  strikeUntil: number | null;
}

export const recruitmentChance = 0.05;
export const maxRecruitsPerMonth = 2;
/** Settlers give a new island this long to put up its first services before they protest. */
export const patientMonths = 36;
const founded = 1950 * 12;
export const strikeMonths = 2;
export const strikeProductivity = 0.6;
export const protestWarning = 60;
/** Protest added each month by every election refused beyond the first. */
export const deniedProtest = 10;
/** Respect below which people march or take up arms rises this much with every election refused. */
export const deniedRespect = 8;
export const coupWarnings = [50, 80] as const;

/** Citizens ready to take up arms: very low respect and a faction that dislikes El Presidente (respect below 40). */
export function rebelRecruits(state: GameSnapshot, month: number, rate = recruitmentChance): number[] {
  const busy = new Set([...state.prisoners.map((entry) => entry.citizenId), ...state.citizenOrders.map((order) => order.citizenId)]);
  // With no vote to hope for, more people see no way but the jungle.
  const denied = refusalResentment(state);
  return state.citizenIds.filter((id) => {
    if (busy.has(id) || !isAdult(state, id)) return false;
    if (childrenOf(state, id).some((child) => citizenAge(state.citizenProfiles[child], month) < 18)) return false;
    const status = citizenStatus(state, id);
    if (!status || status.heretic || status.respect >= 20 + deniedRespect * denied) return false;
    const beliefs = citizenBeliefs(state, id);
    if (denied < 2 && !factionIds.some((faction) => beliefs[faction] >= membershipThreshold && state.factions[faction].respect < 40)) return false;
    return lifeRoll(month, id, 11) < rate * (1 + denied) * (state.citizenProfiles[id].draft ? conscriptFlight : 1);
  }).slice(0, maxRecruitsPerMonth);
}

/** Rebels the military and police capture this month. */
export function rebelsCaptured(rebels: number, military: number, police: number): number {
  return Math.min(rebels, Math.floor((military + police) / 6));
}

export const lootPerRebel = 100;
/** Money a successful raid takes; rebels must outnumber the soldiers. */
export function raidLoot(rebels: number, military: number, money: number): number {
  return rebels > military ? Math.min(Math.max(0, money), Math.ceil((rebels - military) * lootPerRebel)) : 0;
}

/** Share of adults with respect below 30. */
export function unhappyShare(state: GameSnapshot): number {
  const adults = state.citizenIds.filter((id) => isAdult(state, id));
  if (!adults.length) return 0;
  return adults.filter((id) => (citizenStatus(state, id)?.respect ?? 50) < 30).length / adults.length;
}

/** Next month's protest and coup pressure, and whether a strike or coup breaks out. */
export function advanceUnrest(unrest: Unrest, input: { unhappy: number; militaristRespect: number; military: number; month: number; protestModifier: number; refusals?: number; resentment?: number }) {
  // Growth is capped so a strike is always preceded by a warning month.
  // Each election refused in a row leaves people readier to take to the streets, new island or not.
  const refusals = input.refusals ?? 0;
  const tolerated = [0.3, 0.2, 0.1][refusals] ?? 0.05;
  let protest = input.unhappy > tolerated && (refusals > 0 || input.month >= founded + patientMonths) ? unrest.protest + Math.min(40, (input.unhappy - tolerated) * 200 + input.protestModifier) : Math.max(0, unrest.protest - 15);
  // A people denied its vote does not calm down by itself: it simmers after one refusal and boils over after more.
  if (refusals > 0) protest = Math.max(protest, unrest.protest + Math.min(40, Math.max(0, (input.resentment ?? refusals) - 1) * deniedProtest));
  protest = Math.max(0, Math.min(100, protest));
  let strikeUntil = unrest.strikeUntil !== null && unrest.strikeUntil > input.month ? unrest.strikeUntil : null;
  let strikeStarted = false;
  if (protest >= 100 && strikeUntil === null) {
    strikeUntil = input.month + strikeMonths;
    protest = 0;
    strikeStarted = true;
  }
  const plotting = input.militaristRespect < 25 && input.military >= 3;
  const coup = Math.max(0, Math.min(100, plotting ? unrest.coup + (25 - input.militaristRespect) * 2 + 5 : unrest.coup - 10));
  const warnings: string[] = [];
  if (unrest.protest < protestWarning && protest >= protestWarning) warnings.push("Workers are talking about a general strike.");
  for (const level of coupWarnings) {
    if (unrest.coup < level && coup >= level) warnings.push(level === 50 ? "There are rumors of discontent among army officers." : "Army officers are openly plotting a coup. Win back the militarists now.");
  }
  return { unrest: { protest: Math.round(protest), coup: Math.round(coup), strikeUntil }, strikeStarted, coupStruck: coup >= 100, warnings };
}

export const calmUnrest: Unrest = { protest: 0, coup: 0, strikeUntil: null };

/** At most this many citizens march at once: fewer while workers only talk of a strike. */
export const maxMarchers = 24;
export const maxDemonstrators = 12;
/** Citizens below this respect join a march. */
export const marchRespect = 30;

/**
 * Who takes to the streets: once workers talk of a general strike (protest at the warning
 * level) and throughout a strike, the most disgruntled adults march on the palace instead
 * of going to work, worst first. Prisoners and anyone wanted by the police stay away, and
 * clinics, churches and places of entertainment keep their staff: people march for want of them.
 */
export function chooseMarchers(state: GameSnapshot, month: number): number[] {
  const striking = state.unrest.strikeUntil !== null && state.unrest.strikeUntil > month;
  if (!striking && state.unrest.protest < protestWarning) return [];
  if (!state.placed.some((building) => building.type === "palace")) return [];
  const away = new Set([...state.prisoners.map((entry) => entry.citizenId), ...state.citizenOrders.map((order) => order.citizenId)]);
  const posts = new Set(state.placed.flatMap((building) =>
    citizenServiceNeeds(building).some((need) => (neglectedServices as readonly string[]).includes(need)) ? [building.id] : []));
  const disgruntled = marchRespect + deniedRespect * refusalResentment(state);
  return state.citizenIds
    .filter((id) => !away.has(id) && !posts.has(state.citizenWorkplaces[id] ?? -1) && isAdult(state, id))
    .map((id) => ({ id, respect: citizenStatus(state, id)?.respect ?? 50 }))
    .filter((entry) => entry.respect < disgruntled)
    .sort((a, b) => a.respect - b.respect || a.id - b.id)
    .slice(0, striking ? maxMarchers : maxDemonstrators)
    .map((entry) => entry.id)
    .sort((a, b) => a - b);
}
