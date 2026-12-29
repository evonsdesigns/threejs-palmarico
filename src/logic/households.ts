import { citizenAppearance } from "./citizen-appearance";
import { citizenAge, type CitizenProfile } from "./citizen-profiles";
import type { GameSnapshot } from "./game";

/**
 * Families, life stages and monthly demographics.
 *
 * Ages, rates and probabilities are Palmarico estimates; neither reference gives
 * Tropico's birth, marriage or mortality formulas.
 */
export const lifeModes = ["adults", "families"] as const;
export type LifeMode = typeof lifeModes[number];
export type LifeStage = "child" | "adult" | "elder";

export const adultAge = 18;
export const retirementAge = 65;
export const marriageAge = { min: 18, max: 50 };
export const fertileAge = { min: 18, max: 42 };
export const monthlyMarriageChance = 0.05;
export const monthlyBirthChance = 0.02;
export const mortalityStartAge = 60;
export const mortalityPerYearOver = 0.001;

type People = Pick<GameSnapshot, "citizenIds" | "citizenProfiles">;
type LifeState = People & Pick<GameSnapshot, "lifeMode" | "month" | "year">;

const monthOf = (state: Pick<GameSnapshot, "month" | "year">) => state.year * 12 + state.month - 1;

export function lifeStage(profile: CitizenProfile, month: number): LifeStage {
  const age = citizenAge(profile, month);
  return age < adultAge ? "child" : age >= retirementAge ? "elder" : "adult";
}

/** Life stage for display; legacy all-adult islands show everyone as an adult. */
export function citizenLifeStage(state: Pick<GameSnapshot, "lifeMode" | "citizenProfiles" | "month" | "year">, citizenId: number): LifeStage {
  return state.lifeMode === "families" ? lifeStage(state.citizenProfiles[citizenId], monthOf(state)) : "adult";
}

export const lifeStageLabels: Record<LifeStage, string> = { child: "Child", adult: "Adult", elder: "Retired" };

/** Whether this citizen may hold a job. Legacy all-adult islands keep everyone working-age. */
export function canWork(state: Pick<GameSnapshot, "lifeMode" | "citizenProfiles" | "month" | "year">, citizenId: number): boolean {
  return state.lifeMode !== "families" || lifeStage(state.citizenProfiles[citizenId], monthOf(state)) === "adult";
}

/** Adults of any age may vote and stand for office. */
export function isAdult(state: Pick<GameSnapshot, "lifeMode" | "citizenProfiles" | "month" | "year">, citizenId: number): boolean {
  return state.lifeMode !== "families" || citizenAge(state.citizenProfiles[citizenId], monthOf(state)) >= adultAge;
}

export function isFemale(citizenId: number): boolean {
  return citizenAppearance(citizenId).skirt;
}

/**
 * Household key for each living citizen: a married couple shares the lower ID; an
 * unmarried citizen lives with a living parent's household; otherwise alone.
 */
export function householdKeys(state: People): Map<number, number> {
  const living = new Set(state.citizenIds);
  const keys = new Map<number, number>();
  const visiting = new Set<number>();
  const keyOf = (id: number): number => {
    const known = keys.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return id;
    visiting.add(id);
    const profile = state.citizenProfiles[id];
    let key = id;
    if (profile.spouseId !== undefined && living.has(profile.spouseId)) key = Math.min(id, profile.spouseId);
    else {
      const parent = (profile.parentIds ?? []).find((parentId) => living.has(parentId));
      if (parent !== undefined) key = keyOf(parent);
    }
    visiting.delete(id);
    keys.set(id, key);
    return key;
  };
  state.citizenIds.forEach(keyOf);
  return keys;
}

/** Households as lists of citizen IDs, in first-member order. */
export function households(state: People): number[][] {
  const groups = new Map<number, number[]>();
  const keys = householdKeys(state);
  for (const id of state.citizenIds) {
    const key = keys.get(id)!;
    const group = groups.get(key);
    if (group) group.push(id);
    else groups.set(key, [id]);
  }
  return [...groups.values()];
}

/** Resident-index groups for household-aware housing, or undefined on legacy islands. */
export function residentGroups(state: People & Pick<GameSnapshot, "lifeMode">): number[][] | undefined {
  if (state.lifeMode !== "families") return undefined;
  const indices = new Map(state.citizenIds.map((id, index) => [id, index]));
  return households(state).map((group) => group.map((id) => indices.get(id)!));
}

export function childrenOf(state: People, citizenId: number): number[] {
  return state.citizenIds.filter((id) => state.citizenProfiles[id].parentIds?.includes(citizenId));
}

/** Deterministic per-month, per-citizen roll in [0, 1) that leaves the island RNG untouched. */
export function lifeRoll(month: number, citizenId: number, salt: number): number {
  let hash = (month * 374761393 + citizenId * 668265263 + salt * 2246822519) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return hash / 0x100000000;
}

export interface LifeMonth {
  citizenIds: number[];
  citizenProfiles: Record<number, CitizenProfile>;
  married: [number, number][];
  born: number[];
  died: number[];
}

/**
 * One month of demographics. Deaths come first, then marriages, then births limited
 * by free housing. `nextId` allocates newborn identities.
 */
export function advanceLife(state: LifeState & Pick<GameSnapshot, "prisoners" | "citizenNeeds">, month: number,
  options: { deathMultiplier?: number; freeHousing: number; birthMultiplier: number; nextId: () => number; createChild: (id: number, parents: [number, number]) => CitizenProfile }): LifeMonth {
  const profiles = { ...state.citizenProfiles };
  const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
  const died: number[] = [];
  for (const id of state.citizenIds) {
    const age = citizenAge(profiles[id], month);
    const frail = (state.citizenNeeds[id]?.levels.health ?? 80) < 20 ? 0.003 : 0;
    const risk = Math.max(0, age - mortalityStartAge) * mortalityPerYearOver + (age >= mortalityStartAge ? frail : 0);
    if (risk > 0 && !detained.has(id) && lifeRoll(month, id, 1) < risk * (options.deathMultiplier ?? 1)) died.push(id);
  }
  const dead = new Set(died);
  let citizenIds = state.citizenIds.filter((id) => !dead.has(id));
  for (const id of citizenIds) {
    const spouse = profiles[id].spouseId;
    if (spouse !== undefined && dead.has(spouse)) {
      const { spouseId: _, ...widowed } = profiles[id];
      profiles[id] = widowed;
    }
  }

  const married: [number, number][] = [];
  const single = (id: number) => {
    const age = citizenAge(profiles[id], month);
    return profiles[id].spouseId === undefined && !detained.has(id) && age >= marriageAge.min && age <= marriageAge.max;
  };
  const women = citizenIds.filter((id) => isFemale(id) && single(id));
  const men = citizenIds.filter((id) => !isFemale(id) && single(id));
  const related = (a: number, b: number) => {
    const pa = profiles[a].parentIds ?? [];
    const pb = profiles[b].parentIds ?? [];
    return pa.includes(b) || pb.includes(a) || pa.some((parent) => pb.includes(parent));
  };
  for (const woman of women) {
    if (lifeRoll(month, woman, 2) >= monthlyMarriageChance) continue;
    const index = men.findIndex((man) => !related(woman, man));
    if (index < 0) continue;
    const [man] = men.splice(index, 1);
    profiles[woman] = { ...profiles[woman], spouseId: man };
    profiles[man] = { ...profiles[man], spouseId: woman };
    married.push([Math.min(woman, man), Math.max(woman, man)]);
  }

  const born: number[] = [];
  let room = Math.max(0, Math.floor(options.freeHousing));
  for (const mother of citizenIds) {
    if (room <= 0) break;
    const father = profiles[mother].spouseId;
    const age = citizenAge(profiles[mother], month);
    if (!isFemale(mother) || father === undefined || detained.has(mother) || age < fertileAge.min || age > fertileAge.max) continue;
    if (lifeRoll(month, mother, 3) >= monthlyBirthChance * options.birthMultiplier) continue;
    const id = options.nextId();
    profiles[id] = options.createChild(id, [mother, father]);
    born.push(id);
    room--;
  }
  citizenIds = [...citizenIds, ...born];
  for (const id of died) delete profiles[id];
  return { citizenIds, citizenProfiles: profiles, married, born, died };
}

/** Founding couples for a new family island: pairs each woman with the preceding man. */
export function foundingCouples(ids: readonly number[]): [number, number][] {
  const couples: [number, number][] = [];
  const used = new Set<number>();
  for (const woman of ids.filter(isFemale)) {
    const man = ids.find((id) => !isFemale(id) && !used.has(id) && id < woman);
    if (man === undefined) continue;
    used.add(man);
    couples.push([man, woman]);
  }
  return couples;
}
