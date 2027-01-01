import type { GameSnapshot, WorldBuilding } from "./game";
import { definitionOf } from "./building-form";
import { citizenStatus } from "./citizens";
import { superpowerNames, type Superpower } from "./diplomacy";
import { lifeRoll } from "./households";

/**
 * Fighting on the island. The outcome is settled the month a battle begins, and takes effect
 * when it ends; in between the scene plays it out from `battleProgress` alone, so a battle
 * survives saving and needs nothing from the scene. Strengths and losses are Palmarico estimates.
 */
export const battleKinds = ["raid", "overthrow", "coup", "invasion"] as const;
export type BattleKind = typeof battleKinds[number];
export interface Battle {
  kind: BattleKind;
  power: Superpower | null;
  startedAt: number;
  /** The building under attack; it may be gone before the battle ends, so its position is kept too. */
  buildingId: number;
  x: number;
  z: number;
  /** Citizen IDs of rebels or mutineers; marines are numbered from −1 down. */
  attackers: number[];
  defenders: number[];
  /** Those of either side who will not get up again. */
  fallen: number[];
  attackersWin: boolean;
}

export const battleMonths = 6;
/** Shares of a battle spent closing in and fighting; the rest is the retreat or the triumph. */
export const advanceShare = 0.5;
export const fightShare = 0.3;
/** Quiet months after a battle before rebels strike again. */
export const lullMonths = 2;
export const marineForce = 24;
/** Rebels this many strong will chance a raid against an army up to twice their number. */
export const boldBand = 4;
export const boldRaidChance = 0.3;
export const maxSoldiersLost = 2;
/** Soldiers with at least this much respect for El Presidente stay loyal in a coup. */
export const loyalRespect = 50;

const armyPosts = new Set(["palace", "guard-station", "army-base", "armory"]);

/** 0–1 through the battle, given how far the current month has run (0–1). */
export function battleProgress(battle: Battle, month: number, monthFraction: number): number {
  return Math.max(0, Math.min(1, (month - battle.startedAt + monthFraction) / battleMonths));
}

/** Citizens under arms who are free to fight: soldiers and generals, and police unless left out. */
export function garrison(state: GameSnapshot, police = true): number[] {
  if (state.employmentMode !== "individual") return [];
  const posts = new Map(state.placed.filter((building) => !building.underConstruction && !building.ally
    && (armyPosts.has(building.type) || police && building.type === "police-station")).map((building) => [building.id, building]));
  const busy = new Set([...state.prisoners.map((entry) => entry.citizenId), ...state.citizenOrders.map((order) => order.citizenId)]);
  return state.citizenIds.filter((id) => !busy.has(id) && state.citizenWorkplaces[id] !== null && posts.has(state.citizenWorkplaces[id]!));
}

/** What rebels raid: any working business, never the palace or an armed post. */
function raidTarget(state: GameSnapshot, month: number): WorldBuilding | undefined {
  const targets = state.placed.filter((building) => !building.underConstruction && !building.demolishing && !building.ally && building.type !== "palace"
    && !armyPosts.has(building.type) && building.type !== "police-station" && definitionOf(building).jobs > 0);
  return targets[Math.floor(lifeRoll(month, 1, 701) * targets.length)];
}

function losses(side: readonly number[], won: boolean, month: number, salt: number, most = Infinity): number[] {
  const count = Math.min(most, won ? Math.floor(side.length * 0.12 + lifeRoll(month, 1, salt)) : Math.ceil(side.length * 0.35));
  return [...side].sort((a, b) => lifeRoll(month, Math.abs(a), salt + 1) - lifeRoll(month, Math.abs(b), salt + 1)).slice(0, count);
}

function engage(month: number, kind: BattleKind, target: WorldBuilding, attackers: number[], defenders: number[], attackersWin: boolean, power: Superpower | null = null): Battle {
  return {
    kind, power, startedAt: month, buildingId: target.id, x: target.x, z: target.z, attackers, defenders, attackersWin,
    fallen: [...losses(attackers, attackersWin, month, 711), ...losses(defenders, !attackersWin, month, 721, maxSoldiersLost)],
  };
}

const palaceOf = (state: GameSnapshot) => state.placed.find((building) => building.type === "palace");

/** The rebels' next attack, if they mean to make one this month. */
export function rebelAttack(state: GameSnapshot, month: number): Battle | null {
  const band = state.rebelBand.map((rebel) => rebel.citizenId);
  const { military, police } = state;
  const nerve = state.modifiers.cowardly ? 0.5 : 1;
  const palace = palaceOf(state);
  if (palace && band.length >= 10 * nerve && band.length > 2 * nerve * (military + police)) return engage(month, "overthrow", palace, band, garrison(state), true);
  const outnumber = band.length > military;
  if (!outnumber && !(band.length >= boldBand && band.length * 2 > military && lifeRoll(month, 2, 701) < boldRaidChance)) return null;
  const target = raidTarget(state, month);
  return target ? engage(month, "raid", target, band, garrison(state), outnumber) : null;
}

/** Soldiers who have lost faith march on the palace; the rest, and the police, stand in their way. */
export function coupAttempt(state: GameSnapshot, month: number): Battle | null {
  const palace = palaceOf(state);
  if (!palace) return null;
  const army = garrison(state, false).map((id) => ({ id, respect: citizenStatus(state, id)?.respect ?? 50 })).sort((a, b) => a.respect - b.respect || a.id - b.id);
  const mutineers = army.filter((soldier, index) => index === 0 || soldier.respect < loyalRespect).map((soldier) => soldier.id);
  if (!mutineers.length) return null;
  const rising = new Set(mutineers);
  const loyal = garrison(state).filter((id) => !rising.has(id));
  return engage(month, "coup", palace, mutineers, loyal, mutineers.length >= loyal.length);
}

export function landing(state: GameSnapshot, month: number, power: Superpower): Battle | null {
  const palace = palaceOf(state);
  return palace ? engage(month, "invasion", palace, Array.from({ length: marineForce }, (_, index) => -1 - index), garrison(state),
    state.military + state.police <= marineForce, power) : null;
}

export function battleNotice(battle: Battle, state: GameSnapshot): string {
  const target = state.placed.find((building) => building.id === battle.buildingId);
  switch (battle.kind) {
    case "raid": return `Rebels are attacking the ${target ? definitionOf(target).name : "town"}!`;
    case "overthrow": return "The rebels are storming the palace!";
    case "coup": return "The army is marching on the palace!";
    case "invasion": return `${battle.power === "us" ? "American" : "Soviet"} marines are landing!`;
  }
}

/** The end of the regime, for a battle the attackers won. */
export function defeatText(battle: Battle): string | null {
  switch (battle.kind) {
    case "raid": return null;
    case "overthrow": return "El Presidente has been overthrown by the rebels.";
    case "coup": return "The military has staged a coup.";
    case "invasion": return `${battle.power === "us" ? "American" : "Soviet"} marines have landed and removed El Presidente.`;
  }
}

export function victoryText(battle: Battle): string {
  switch (battle.kind) {
    case "raid": case "overthrow": return "The rebels were driven off";
    case "coup": return "Loyal troops put down the coup";
    case "invasion": return `The ${superpowerNames[battle.power!]} landing was thrown back into the sea`;
  }
}
