import { definitionOf, effectOf, siteOf } from "./building-form";
import { type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import type { CitizenEducation, CitizenProfile } from "./citizen-profiles";
import { currentMonthIndex } from "./edicts";
import { schoolCourse } from "./education";
import { canWork } from "./households";
import { citizenHome, isHome } from "./housing";
import { GRID_TILE_SIZE } from "./grid";
import { workConditionSatisfaction } from "./work-conditions";
import { upgradeSatisfaction } from "./building-upgrades";
import { policyOf } from "./building-policies";
import { suitedTo } from "./aptitude";
import { isFemale } from "./households";

export type CitizenWorkplaces = Record<number, number | null>;
export interface CitizenWorkEvent {
  type: "work";
  citizenId: number;
  buildingIndex: number;
}
export interface EducationProgress { highSchool: number; college: number }
export interface EmploymentDismissal {
  citizenId: number;
  buildingId: number;
  buildingType: BuildingType;
  reapplyAt: number;
}
export interface RecruitmentOrder {
  id: number;
  buildingId: number;
  buildingType: BuildingType;
  education: "high-school" | "college";
  cost: number;
  requestedAt: number;
  arrivesAt: number;
}
const educationRank: Record<CitizenEducation, number> = { none: 0, "high-school": 1, college: 2 };
const educationWages: Record<CitizenEducation, number> = { none: 6, "high-school": 9, college: 12 };

/** Pay around the Caribbean creeps up every year, and islanders compare theirs with it. */
export const wageGrowth = 0.015;
export function caribbeanWage(education: CitizenEducation, state: Pick<GameSnapshot, "year" | "month">): number {
  return educationWages[education] * (1 + wageGrowth * Math.max(0, state.year + (state.month - 1) / 12 - 1950));
}

export function qualifiedForBuilding(profile: CitizenProfile, building: GameSnapshot["placed"][number]): boolean {
  return profile.draft?.buildingId === building.id || educationRank[profile.education] >= educationRank[effectOf(building).education ?? "none"];
}

export function buildingWage(building: PlacedBuilding): number {
  return building.wage ?? educationWages[effectOf(building).education ?? "none"];
}

/** Standing earned by months in a row in the same line of work, highest first. */
export const jobTiers = [
  { id: "elite", name: "Elite", months: 48, pay: 1.25, output: 1.75 },
  { id: "senior", name: "Senior", months: 24, pay: 1.1, output: 1.25 },
] as const;
export type JobTier = typeof jobTiers[number];

export function jobTier(profile: Pick<CitizenProfile, "job">, type: BuildingType): JobTier | null {
  const { job } = profile;
  return job?.type === type ? jobTiers.find((tier) => job.months >= tier.months) ?? null : null;
}

/** What this person earns, or would earn, at a building: whole dollars, and at least one more per tier. */
export function citizenWage(profile: Pick<CitizenProfile, "job">, building: PlacedBuilding): number {
  const wage = buildingWage(building);
  const tier = jobTier(profile, building.type);
  return tier ? Math.max(wage + (tier.id === "elite" ? 2 : 1), Math.round(wage * tier.pay)) : wage;
}

/** What the tiers on each building's staff add up to: extra workers' worth of output, and extra pay. */
export interface TierBonus { output: number; pay: number }
export const noTierBonus: TierBonus = { output: 0, pay: 0 };
export function tierBonuses(state: Pick<GameSnapshot, "placed" | "citizenIds" | "citizenWorkplaces" | "citizenProfiles">): TierBonus[] {
  const totals = new Map<number, TierBonus>();
  for (const id of state.citizenIds) {
    const workplace = state.citizenWorkplaces[id];
    const building = workplace === null || workplace === undefined ? undefined : siteOf(state.placed, workplace);
    const tier = building && jobTier(state.citizenProfiles[id], building.type);
    if (!building || !tier) continue;
    const total = totals.get(building.id) ?? noTierBonus;
    totals.set(building.id, { output: total.output + tier.output - 1, pay: total.pay + citizenWage(state.citizenProfiles[id], building) - buildingWage(building) });
  }
  return state.placed.map((building) => totals.get(building.id) ?? noTierBonus);
}

export function workAttendanceBlock(state: GameSnapshot, citizenId: number, index: number): string | null {
  if (state.employmentMode !== "individual" || state.workExperienceMode !== "attendance") return "Enable work attendance in the Game menu first.";
  const building = state.placed[index];
  if (!building) return "This workplace no longer exists.";
  if (state.citizenWorkplaces[citizenId] !== building.id) return "This citizen no longer works at this building.";
  if (state.prisoners.some((entry) => entry.citizenId === citizenId)) return "Detained citizens cannot complete work shifts.";
  if (!(state.buildingOperation[index] > 0)) return "This workplace is closed, unstaffed or unavailable.";
  const profile = state.citizenProfiles[citizenId];
  if (profile.lastWorkedAt === currentMonthIndex(state)) return "This citizen has already gained work experience this month.";
  if (!Number.isSafeInteger((profile.experience[building.type] ?? 0) + 1)) return "Professional experience exceeds the supported range.";
  return null;
}

export function overseasRecruitmentCost(education: RecruitmentOrder["education"], previousHires: number): number {
  return (education === "college" ? 1500 : 500) + previousHires * 100;
}

/** Tiles a citizen walks to work without minding; beyond it each 2 tiles costs a point of job satisfaction (estimate). */
export const freeCommuteTiles = 20;
export const maxCommutePenalty = 20;

/** Tiles between a citizen's home and workplace, or null when either is missing. */
export function commuteTiles(state: GameSnapshot, citizenId: number): number | null {
  const workplace = state.citizenWorkplaces[citizenId];
  if (workplace === null || workplace === undefined) return null;
  const home = citizenHome(state, citizenId);
  const work = state.placed.find((building) => building.id === workplace);
  // Only a real home counts; the homeless sleeping at the palace have no commute.
  if (home === null || !work || !state.placed[home] || !isHome(state.placed[home].type)) return null;
  return Math.round(Math.hypot(state.placed[home].x - work.x, state.placed[home].z - work.z) / GRID_TILE_SIZE);
}

/** Job satisfaction lost to a long walk to work. */
export function commutePenalty(tiles: number | null): number {
  if (tiles === null) return 0;
  return Math.min(maxCommutePenalty, Math.max(0, Math.round((tiles - freeCommuteTiles) / 2)));
}

/** Job satisfaction lost by a graduate doing work that needs no schooling at all. */
export const mismatchLoss = 20;
export function mismatchPenalty(education: CitizenEducation, building: PlacedBuilding): number {
  return educationRank[education] - educationRank[effectOf(building).education ?? "none"] >= 2 ? mismatchLoss : 0;
}

const soldierPosts = new Set<BuildingType>(["palace", "guard-station", "army-base", "armory"]);
/** Job satisfaction an open cabaret adds for soldiers, and for other working men (priests included). */
export const cabaretCheer = { soldiers: 12, men: 4 };
const cabarets = new WeakMap<object, number[]>();
function cabaretsOf(placed: GameSnapshot["placed"]): number[] {
  let found = cabarets.get(placed);
  if (!found) cabarets.set(placed, found = placed.flatMap((building, index) => building.type === "cabaret" ? [index] : []));
  return found;
}
export function cabaretSatisfaction(state: Pick<GameSnapshot, "placed" | "buildingOperation">, citizenId: number, workplace: BuildingType): number {
  const soldier = soldierPosts.has(workplace);
  if (!soldier && isFemale(citizenId)) return 0;
  return cabaretsOf(state.placed).some((index) => state.buildingOperation[index] > 0)
    ? soldier ? cabaretCheer.soldiers : cabaretCheer.men : 0;
}

export function citizenJobSatisfaction(state: GameSnapshot, citizenId: number): number | null {
  if (state.employmentMode === "pooled" || state.citizenSchools[citizenId] !== null
    || state.prisoners.some((entry) => entry.citizenId === citizenId) || !canWork(state, citizenId)) return null;
  const workplace = state.citizenWorkplaces[citizenId];
  if (workplace === null) return 20;
  const building = siteOf(state.placed, workplace);
  if (!building) throw new Error("Cannot rate an employee without a valid workplace.");
  const pay = 50 * citizenWage(state.citizenProfiles[citizenId], building) / caribbeanWage(state.citizenProfiles[citizenId].education, state);
  return Math.max(0, Math.min(100, Math.round(pay - mismatchPenalty(state.citizenProfiles[citizenId].education, building) + (policyOf(building)?.satisfaction ?? 0) + (state.modifiers.monthlyCostPerSoldier && (building.type === "palace" || building.type === "army-base" || building.type === "guard-station") ? 10 : 0) + cabaretSatisfaction(state, citizenId, building.type) + workConditionSatisfaction(building) + upgradeSatisfaction(building) - commutePenalty(commuteTiles(state, citizenId)))));
}

export function seedCareerProfiles(profiles: Record<number, CitizenProfile>, ids: number[], educated: GameSnapshot["educated"]): Record<number, CitizenProfile> {
  const college = Math.floor(educated.college);
  const highSchool = Math.floor(educated.highSchool);
  return Object.fromEntries(ids.map((id, index) => [id, {
    ...profiles[id], education: index < college ? "college" : index < college + highSchool ? "high-school" : "none",
  }]));
}

export function countEducation(profiles: Record<number, CitizenProfile>, ids: number[]): GameSnapshot["educated"] {
  return {
    highSchool: ids.filter((id) => profiles[id].education === "high-school").length,
    college: ids.filter((id) => profiles[id].education === "college").length,
  };
}

export function employmentStaffing(state: Pick<GameSnapshot, "placed" | "citizenIds" | "citizenWorkplaces" | "modifiers">): number[] {
  const counts = new Map<number, number>();
  for (const id of state.citizenIds) {
    const workplace = state.citizenWorkplaces[id];
    if (workplace !== null) counts.set(workplace, (counts.get(workplace) ?? 0) + 1);
  }
  return state.placed.map((building) => building.ally ? 1 : building.underConstruction || state.modifiers.closedBuildingTypes.includes(building.type) ? 0
    : definitionOf(building).jobs ? (counts.get(building.id) ?? 0) / definitionOf(building).jobs : 1);
}

export function buildingWorkerSkill(state: Pick<GameSnapshot, "employmentMode" | "placed" | "citizenIds" | "citizenWorkplaces" | "citizenProfiles">): number[] {
  const experience = new Map<number, { months: number; workers: number }>();
  if (state.employmentMode === "individual") {
    const sites = new Map(state.placed.map((building) => [building.id, building]));
    for (const id of state.citizenIds) {
      const workplace = state.citizenWorkplaces[id];
      if (workplace === null) continue;
      const building = sites.get(workplace);
      if (!building) throw new Error("Cannot calculate worker skill without a valid workplace.");
      const total = experience.get(workplace) ?? { months: 0, workers: 0 };
      total.months += Math.min(60, state.citizenProfiles[id].experience[building.type] ?? 0);
      total.workers++;
      experience.set(workplace, total);
    }
  }
  return state.placed.map((building) => {
    const total = experience.get(building.id);
    return total ? Math.floor(total.months / total.workers / 4) : 0;
  });
}

export function reconcileEmployment(state: GameSnapshot, homes: readonly (number | null)[]): CitizenWorkplaces {
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const detained = new Set(state.prisoners.map((prisoner) => prisoner.citizenId));
  const barred = new Map<number, Set<number>>();
  state.employmentDismissals.forEach((dismissal) => {
    if (dismissal.reapplyAt <= currentMonthIndex(state)) return;
    const sites = barred.get(dismissal.citizenId) ?? new Set<number>();
    sites.add(dismissal.buildingId);
    barred.set(dismissal.citizenId, sites);
  });
  const counts = new Map<number, number>();
  const workplaces: CitizenWorkplaces = {};
  const free = new Map<number, boolean>();
  /** Whether someone is of an age, at liberty and out of school to work at all. */
  const canStart = (id: number) => {
    const known = free.get(id);
    if (known !== undefined) return known;
    const school = sites.get(state.citizenSchools[id] ?? -1);
    const course = school && schoolCourse(school.type);
    const studying = state.schoolingMode === "attendance" && school && course
      && !state.modifiers.closedBuildingTypes.includes(school.type)
      && state.citizenProfiles[id].education === (course === "high-school" ? "none" : "high-school");
    const able = !detained.has(id) && canWork(state, id) && !studying;
    free.set(id, able);
    return able;
  };
  const isOpen = (building: GameSnapshot["placed"][number]) => !building.underConstruction && !building.ally && !state.modifiers.closedBuildingTypes.includes(building.type);
  const qualifies = (id: number, building: GameSnapshot["placed"][number]) => {
    return canStart(id) && isOpen(building) && (!state.citizenProfiles[id].draft || state.citizenProfiles[id].draft!.buildingId === building.id) && !barred.get(id)?.has(building.id)
      && qualifiedForBuilding(state.citizenProfiles[id], building) && suitedTo(id, building.type);
  };
  const limit = (building: GameSnapshot["placed"][number]) => building.workerLimit ?? definitionOf(building).jobs;
  state.citizenIds.forEach((id) => {
    const previous = state.citizenWorkplaces[id];
    const building = previous === null ? undefined : sites.get(previous);
    if (building && qualifies(id, building) && (counts.get(building.id) ?? 0) < limit(building)) {
      workplaces[id] = building.id;
      counts.set(building.id, (counts.get(building.id) ?? 0) + 1);
    } else workplaces[id] = null;
  });
  const homeByCitizen = new Map(state.citizenIds.map((id, index) => {
    const home = homes[index];
    return [id, home === null ? null : state.placed[home]] as const;
  }));
  const candidates = state.citizenIds.slice().sort((a, b) =>
    educationRank[state.citizenProfiles[b].education] - educationRank[state.citizenProfiles[a].education] || a - b);
  const appeal = (building: GameSnapshot["placed"][number]) => buildingWage(building) * 4 + (effectOf(building).quality ?? 40) * 0.02;
  const score = (building: GameSnapshot["placed"][number], appeal: number, home: { x: number; z: number } | null | undefined) =>
    appeal - (home ? Math.hypot(building.x - home.x, building.z - home.z) : 0) / 40;
  const employers = state.placed.filter((building) => isOpen(building) && limit(building) > 0)
    .map((building) => ({ building, limit: limit(building), appeal: appeal(building) }));
  const recruit = (id: number) => {
    if (!canStart(id)) return;
    const workplace = workplaces[id];
    const current = workplace === null ? undefined : sites.get(workplace);
    let best = current;
    const home = homeByCitizen.get(id);
    // Seniors and elites keep their higher pay only in their own line of work.
    const extra = (building: GameSnapshot["placed"][number]) => (citizenWage(state.citizenProfiles[id], building) - buildingWage(building)) * 4;
    let bestScore = current ? score(current, appeal(current) + extra(current), home) + 1 : -Infinity;
    for (const { building, limit, appeal } of employers) {
      if ((counts.get(building.id) ?? 0) >= limit) continue;
      const value = score(building, appeal + extra(building), home);
      if (value > bestScore && qualifies(id, building)) { best = building; bestScore = value; }
    }
    if (!best || best === current) return;
    if (current) counts.set(current.id, counts.get(current.id)! - 1);
    workplaces[id] = best.id;
    counts.set(best.id, (counts.get(best.id) ?? 0) + 1);
  };
  candidates.forEach(recruit);
  candidates.filter((id) => workplaces[id] === null).forEach(recruit);
  return workplaces;
}

export function advanceCareers(state: GameSnapshot, highSchoolTeaching: number, collegeTeaching: number) {
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const profiles = { ...state.citizenProfiles };
  state.citizenIds.forEach((id) => {
    const workplace = state.citizenWorkplaces[id];
    if (workplace === null) {
      if (profiles[id].job) {
        profiles[id] = { ...profiles[id] };
        delete profiles[id].job;
      }
      return;
    }
    const building = sites.get(workplace);
    if (!building) throw new Error("An employed citizen has no workplace.");
    const profile = profiles[id];
    profiles[id] = { ...profile, wealth: profile.wealth + citizenWage(profile, building),
      job: { type: building.type, months: profile.job?.type === building.type ? profile.job.months + 1 : 1 },
      experience: state.workExperienceMode === "attendance" ? profile.experience
        : { ...profile.experience, [building.type]: (profile.experience[building.type] ?? 0) + 1 } };
  });
  const progress = { ...state.educationProgress };
  if (state.schoolingMode === "attendance") return { citizenProfiles: profiles, educationProgress: progress };
  const students = state.citizenIds.filter((id) => !state.prisoners.some((prisoner) => prisoner.citizenId === id))
    .sort((a, b) => Number(state.citizenWorkplaces[a] !== null) - Number(state.citizenWorkplaces[b] !== null) || a - b);
  for (const [key, from, to, teaching] of [
    ["highSchool", "none", "high-school", highSchoolTeaching],
    ["college", "high-school", "college", collegeTeaching],
  ] as const) {
    progress[key] += teaching;
    for (const id of students) {
      if (progress[key] < 1) break;
      if (profiles[id].education !== from) continue;
      profiles[id] = { ...profiles[id], education: to };
      progress[key]--;
    }
    progress[key] %= 1;
  }
  return { citizenProfiles: profiles, educationProgress: progress };
}
