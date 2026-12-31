import type { BuildingType, GameSnapshot, PlacedBuilding } from "./game";
import { hasPolicy, policyOf } from "./building-policies";
import { citizenAge, type CitizenProfile } from "./citizen-profiles";
import { isFemale } from "./households";
import { citizenHome } from "./housing";
import type { FactionId } from "./island";

/**
 * What the island reads, hears and watches. A station reaches homes within range, more
 * weakly with thin staffing and near the edge; two stations with the same program do not
 * add up. Ranges and strengths are Palmarico estimates.
 */
export const mediaRange: Partial<Record<BuildingType, number>> = { newspaper: 100, "radio-station": 170, "tv-station": 130 };
export const isMedia = (type: BuildingType) => mediaRange[type] !== undefined;

/** Respect at full strength. */
export const broadcastRespect: Record<string, number> = { "palace-hour": 9, "state-news": 13 };
/** Liberty satisfaction at full strength. */
export const broadcastLiberty: Record<string, number> = { "free-press": 12, "open-mic": 21, "world-news": 33 };
export const partyPapers: Record<string, FactionId> = { "red-banner": "communists", ledger: "capitalists", bugle: "militarists", "good-tidings": "religious" };
/** Respect a party paper earns from its faction's members, and the pull it adds to that belief. */
export const paperRespect = 12;
export const paperBelief = 0.12;

type Audience = Pick<GameSnapshot, "placed" | "buildingOperation" | "buildingSkill" | "leader">;

/** Station strength 0–1.2 at a point: staffing and skill, fading over the outer half of its range. */
function signal(state: Audience, index: number, x: number, z: number): number {
  const building = state.placed[index];
  const range = mediaRange[building.type]!;
  const near = Math.min(1, Math.max(0, 2 * (1 - Math.hypot(building.x - x, building.z - z) / range)));
  return near * (state.buildingOperation[index] ?? 0) * (1 + (state.buildingSkill[index] ?? 0) / 100);
}

const homeCache = new WeakMap<object, WeakMap<object, { leader: unknown; skill: unknown; at: Map<string, Record<string, number>> }>>();

/** The strongest signal of every program at a spot. */
export function programsAt(state: Audience, x: number, z: number): Record<string, number> {
  let byOperation = homeCache.get(state.placed);
  if (!byOperation) homeCache.set(state.placed, byOperation = new WeakMap());
  let entry = byOperation.get(state.buildingOperation);
  if (!entry || entry.leader !== state.leader || entry.skill !== state.buildingSkill) byOperation.set(state.buildingOperation, entry = { leader: state.leader, skill: state.buildingSkill, at: new Map() });
  const key = `${x},${z}`;
  let programs = entry.at.get(key);
  if (!programs) {
    programs = {};
    const charm = state.leader?.traits.includes("charismatic") ? 1.5 : 1;
    state.placed.forEach((building, index) => {
      if (!isMedia(building.type) || building.underConstruction) return;
      const id = policyOf(building)!.id;
      const strength = signal(state, index, x, z) * (broadcastRespect[id] ? charm : 1);
      if (strength > (programs![id] ?? 0)) programs![id] = strength;
    });
    entry.at.set(key, programs);
  }
  return programs;
}

const none: Record<string, number> = {};
const onAir = new WeakMap<object, boolean>();
function hasMedia(placed: readonly PlacedBuilding[]): boolean {
  let any = onAir.get(placed);
  if (any === undefined) onAir.set(placed, any = placed.some((building) => isMedia(building.type)));
  return any;
}

/** Programs reaching a citizen at home, with their strength. */
export function programsFor(state: GameSnapshot, citizenId: number): Record<string, number> {
  if (!hasMedia(state.placed)) return none;
  const home = citizenHome(state, citizenId);
  return home === null ? none : programsAt(state, state.placed[home].x, state.placed[home].z);
}

const strongest = (programs: Record<string, number>, table: Record<string, number>) =>
  Object.entries(table).reduce((sum, [id, amount]) => sum + (programs[id] ?? 0) * amount, 0);

/** Respect from state broadcasts, and from a party paper for that faction's own members. */
export function mediaRespect(programs: Record<string, number>): number {
  return Math.round(strongest(programs, broadcastRespect));
}

/** How much freer the news makes a citizen feel (points of liberty satisfaction). */
export function mediaLiberty(programs: Record<string, number>): number {
  return Math.round(strongest(programs, broadcastLiberty));
}

export function paperPull(programs: Record<string, number>, faction: FactionId): number {
  return Object.entries(partyPapers).reduce((most, [id, target]) => target === faction ? Math.max(most, programs[id] ?? 0) : most, 0);
}

/** What one resident pays a month for a program. */
export function programFee(program: string, profile: CitizenProfile, citizenId: number, month: number): number {
  const age = citizenAge(profile, month);
  const adult = age >= 18;
  switch (program) {
    case "classifieds": return adult ? 1 : 0;
    case "pop-parade": return age >= 4 && age <= 25 ? 2 : 0;
    case "folk-dance": return adult && profile.education === "none" ? 1 : 0;
    case "opera": return adult && profile.education === "college" ? 4 : 0;
    case "comedy": return adult ? 1 : 0;
    case "wrestling": return adult && !isFemale(citizenId) && profile.education === "none" ? 3 : 0;
    case "serials": return adult && isFemale(citizenId) ? 2 : 0;
    default: return 0;
  }
}

/** A month's media income: each resident pays once per program that reaches them. */
export function mediaIncome(state: GameSnapshot, month: number): number {
  if (!state.placed.some((building) => isMedia(building.type) && building.policy !== undefined)) return 0;
  let total = 0;
  for (const id of state.citizenIds) {
    const programs = programsFor(state, id);
    for (const program of Object.keys(programs)) total += programFee(program, state.citizenProfiles[id], id, month) * Math.min(1, programs[program]);
  }
  return Math.round(total);
}

/** Uncensored outlets, for the island's liberty rating. */
export function freeMedia(building: Pick<PlacedBuilding, "type" | "policy">): boolean {
  return Object.keys(broadcastLiberty).some((id) => hasPolicy(building, id));
}

/** Chance that a month's work counts double thanks to classroom television. */
export function classroomChance(state: GameSnapshot, citizenId: number): number {
  return Math.min(1, programsFor(state, citizenId).classroom ?? 0);
}
