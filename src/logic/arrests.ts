import type { CitizenOrder } from "./citizens";
import { citizenStatus } from "./citizens";
import { citizenAge } from "./citizen-profiles";
import { currentMonthIndex } from "./edicts";
import type { GameSnapshot } from "./game";
import { canWork, childrenOf, lifeRoll } from "./households";

/**
 * What happens when security comes for someone: the disaffected may run or put up a
 * fight, and may get away to the rebels; relatives and bystanders hold it against
 * El Presidente for a year. All chances and amounts are Palmarico estimates.
 */
export type SuspectReaction = "comply" | "flee" | "resist";

/** A suspect who stays free this many seconds into a chase gets away. */
export const escapeSeconds = 30;
export const struggleSeconds = 3;

const officerSkill = (state: GameSnapshot, order: CitizenOrder) => Math.max(0, state.buildingSkill[order.source] ?? 0);

/**
 * How a suspect takes it, fixed for each order. Loyal citizens, children and retirees go
 * quietly; below 55 respect some run, and below 35 some fight the officer off.
 */
export function suspectReaction(state: GameSnapshot, order: CitizenOrder): SuspectReaction {
  if (state.housingMode !== "market" || !canWork(state, order.citizenId) || state.prisoners.some((entry) => entry.citizenId === order.citizenId)) return "comply";
  const respect = citizenStatus(state, order.citizenId)?.respect ?? 50;
  const resist = Math.min(0.35, Math.max(0, (35 - respect) / 80));
  const flee = Math.min(0.5, Math.max(0, (55 - respect) / 70));
  const roll = lifeRoll(order.id, order.citizenId, 611);
  return roll < resist ? "resist" : roll < resist + flee ? "flee" : "comply";
}

/** Whether a suspect who fights breaks loose and runs: half the time, less against experienced officers. */
export function breaksFree(state: GameSnapshot, order: CitizenOrder): boolean {
  return lifeRoll(order.id, order.citizenId, 612) < Math.max(0.2, 0.5 - officerSkill(state, order) * 0.02);
}

/** Officer running speed in a chase; experience helps. */
export function pursuitSpeed(state: GameSnapshot, order: CitizenOrder): number {
  return 4.4 + Math.min(0.6, officerSkill(state, order) * 0.04);
}

/** Whether someone who got away can take to the jungle: not the parent of a child at home. */
export function canJoinRebels(state: GameSnapshot, citizenId: number): boolean {
  const month = currentMonthIndex(state);
  return !childrenOf(state, citizenId).some((child) => citizenAge(state.citizenProfiles[child], month) < 18);
}

/** Anger left behind by a security order, fading over `outrageMonths`. */
export interface Outrage { citizenId: number; month: number; respect: number; cause: "relative" | "witness" }
export const outrageMonths = 12;
export const outrageRespect = { relative: { detained: 12, killed: 25 }, witness: { detained: 4, killed: 10 } } as const;

/** Spouse, parents and children on the island. */
export function relativesOf(state: GameSnapshot, citizenId: number): number[] {
  const living = new Set(state.citizenIds);
  const profile = state.citizenProfiles[citizenId];
  return [...new Set([profile?.spouseId, ...(profile?.parentIds ?? []), ...childrenOf(state, citizenId)])]
    .filter((id): id is number => id !== undefined && id !== citizenId && living.has(id));
}

/** The outrage list after an order is carried out in front of `witnesses`; each citizen keeps only their worst grudge. */
export function addOutrages(state: GameSnapshot, order: CitizenOrder, witnesses: readonly number[]): Outrage[] {
  if (state.housingMode !== "market") return state.outrages;
  const month = currentMonthIndex(state);
  const how = order.action === "eliminate" ? "killed" : "detained";
  const relatives = relativesOf(state, order.citizenId);
  const living = new Set(state.citizenIds);
  const fresh: Outrage[] = [
    ...relatives.map((citizenId) => ({ citizenId, month, respect: outrageRespect.relative[how], cause: "relative" as const })),
    ...witnesses.filter((id) => living.has(id) && id !== order.citizenId && !relatives.includes(id))
      .map((citizenId) => ({ citizenId, month, respect: outrageRespect.witness[how], cause: "witness" as const })),
  ];
  const result = new Map(state.outrages.filter((entry) => living.has(entry.citizenId) && month - entry.month < outrageMonths).map((entry) => [entry.citizenId, entry]));
  for (const entry of fresh) {
    const old = result.get(entry.citizenId);
    if (!old || outrageLeft(old, month) <= entry.respect) result.set(entry.citizenId, entry);
  }
  return [...result.values()];
}

export function outrageLeft(entry: Outrage, month: number): number {
  return Math.round(entry.respect * Math.max(0, 1 - (month - entry.month) / outrageMonths));
}
