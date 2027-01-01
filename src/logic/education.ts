import { definitionOf, effectOf } from "./building-form";
import { type GameSnapshot } from "./game";
import { buildingEffects } from "./building-effects";
import { buildingWage } from "./employment";
import { currentMonthIndex } from "./edicts";
import { citizenAge } from "./citizen-profiles";
import { canStudy, suitedTo } from "./aptitude";

export type SchoolCourse = "high-school" | "college";
export interface LearningProgress {
  highSchool: number;
  college: number;
  lastAttendedAt: number | null;
}
export interface CitizenSchoolEvent {
  type: "school";
  citizenId: number;
  buildingIndex: number;
}

/** Months of schooling a diploma and a degree take with every teacher at work. */
export const courseMonths: Record<SchoolCourse, number> = { "high-school": 8, college: 16 };
/** A student keeps up between classes, but not for longer than this. */
export const homeworkMonths = 12;
/** Months of schooling a class counts for: every one since the last, as few get to school each month. */
export function monthsStudied(learning: Pick<LearningProgress, "lastAttendedAt"> | undefined, month: number): number {
  const last = learning?.lastAttendedAt ?? null;
  return last === null ? 1 : Math.max(1, Math.min(homeworkMonths, month - last));
}

export function schoolCourse(type: GameSnapshot["placed"][number]["type"]): SchoolCourse | null {
  return type === "high-school" || type === "college" ? type : null;
}

export function schoolCapacity(state: Pick<GameSnapshot, "placed" | "buildingOperation">, index: number): number {
  return schoolCourse(state.placed[index].type)
    ? Math.floor((buildingEffects[state.placed[index].type].capacity ?? 0) * state.buildingOperation[index]) : 0;
}

export function reconcileSchools(state: GameSnapshot): Record<number, number | null> {
  const schools: Record<number, number | null> = Object.fromEntries(state.citizenIds.map((id) => [id, null]));
  if (state.schoolingMode === "attendance") {
    const sites = new Map(state.placed.map((site, index) => [site.id, index]));
    const employees = new Map<number, number>();
    for (const id of state.citizenIds) {
      const workplace = state.citizenWorkplaces[id];
      if (workplace !== null) employees.set(workplace, (employees.get(workplace) ?? 0) + 1);
    }
    const prospects = state.placed.filter((site) => !site.underConstruction && !state.modifiers.closedBuildingTypes.includes(site.type)
      && effectOf(site).education
      && (employees.get(site.id) ?? 0) + state.recruitmentOrders.filter((order) => order.buildingId === site.id).length
        < (site.workerLimit ?? definitionOf(site).jobs));
    const counts = new Map<number, number>();
    const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
    const students = state.citizenIds.filter((id) => !detained.has(id) && state.citizenWorkplaces[id] === null
      && citizenAge(state.citizenProfiles[id], currentMonthIndex(state)) >= 18
      && (state.lifeMode !== "families" || citizenAge(state.citizenProfiles[id], currentMonthIndex(state)) < 65))
      .sort((a, b) => Number(state.citizenSchools[b] !== null) - Number(state.citizenSchools[a] !== null)
        || state.citizenProfiles[b].bornAt - state.citizenProfiles[a].bornAt || a - b);
    for (const id of students) {
      const education = state.citizenProfiles[id].education;
      const course = education === "none" ? "high-school" : education === "high-school" ? "college" : null;
      if (!course || !canStudy(id, education, course)) continue;
      const available = state.placed.flatMap((site, index) => site.type === course
        && (counts.get(site.id) ?? 0) < schoolCapacity(state, index) ? [index] : []);
      const previous = sites.get(state.citizenSchools[id] ?? -1);
      const continuing = previous !== undefined && state.placed[previous].type === course && available.includes(previous);
      if (!continuing && !prospects.some((site) => effectOf(site).education === course && suitedTo(id, site.type)
        && buildingWage(site) > (education === "none" ? 6 : 9))) continue;
      const index = previous !== undefined && available.includes(previous) ? previous : available[0];
      if (index === undefined) continue;
      const site = state.placed[index];
      schools[id] = site.id;
      counts.set(site.id, (counts.get(site.id) ?? 0) + 1);
    }
  }
  return state.citizenIds.every((id) => schools[id] === state.citizenSchools[id]) ? state.citizenSchools : schools;
}

export function schoolAttendanceBlock(state: GameSnapshot, citizenId: number, index: number): string | null {
  if (state.schoolingMode !== "attendance") return "Enable school attendance in the Game menu first.";
  const building = state.placed[index];
  if (!building || !schoolCourse(building.type)) return "This building is not a school.";
  if (state.citizenSchools[citizenId] !== building.id) return "This citizen is not enrolled at this school.";
  if (state.prisoners.some((entry) => entry.citizenId === citizenId)) return "Detained citizens cannot attend school.";
  if (!(state.buildingOperation[index] > 0)) return "School is closed, unstaffed or unavailable.";
  if (!(state.modifiers.educationMultiplier > 0)) return "Learning is suspended by education policy.";
  if (state.citizenProfiles[citizenId].learning?.lastAttendedAt === currentMonthIndex(state)) return "This student has already attended this month.";
  return null;
}
