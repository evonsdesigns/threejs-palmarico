import { definitionOf, effectOf } from "./building-form";
import { planCitizenAssignments, type GameSnapshot, type ImmigrationOption } from "./game";
import { citizenStatus } from "./citizens";
import { buildingWage, caribbeanWage } from "./employment";
import { canWork, households, lifeRoll } from "./households";
import { isHome } from "./housing";
import { isBuilt } from "./construction";
import type { CitizenEducation } from "./citizen-profiles";

/**
 * Who comes and who goes. Prospective immigrants judge the island on open jobs, pay,
 * housing with room, how well residents live and how they rate El Presidente; arrivals
 * are limited by open gateways and immigration policy. Unhappy households with no job
 * or home of their own may emigrate. Weights and rates are Palmarico estimates.
 */
export interface Attractiveness {
  score: number;
  jobs: number;
  wages: number;
  housing: number;
  wellbeing: number;
  approval: number;
}

const clamp = (value: number) => Math.max(0, Math.min(100, value));

export function islandAttractiveness(state: GameSnapshot): Attractiveness {
  const workers = new Map<number, number>();
  for (const id of state.citizenIds) {
    const workplace = state.citizenWorkplaces[id];
    if (workplace !== null && workplace !== undefined) workers.set(workplace, (workers.get(workplace) ?? 0) + 1);
  }
  const vacancies = state.placed.reduce((sum, building) => !isBuilt(building) || state.modifiers.closedBuildingTypes.includes(building.type) ? sum
    : sum + Math.max(0, (building.workerLimit ?? definitionOf(building).jobs) - (workers.get(building.id) ?? 0)), 0);
  const sites = new Map(state.placed.map((building) => [building.id, building]));
  const employed = state.citizenIds.flatMap((id) => {
    const workplace = state.citizenWorkplaces[id];
    const building = workplace === null || workplace === undefined ? undefined : sites.get(workplace);
    return building ? [buildingWage(building)] : [];
  });
  const averageWage = employed.length ? employed.reduce((sum, wage) => sum + wage, 0) / employed.length : 6;
  const plans = planCitizenAssignments(state);
  const occupied = new Map<number, number>();
  plans.forEach((plan) => { if (plan.home !== null) occupied.set(plan.home, (occupied.get(plan.home) ?? 0) + 1); });
  const freeRooms = state.placed.reduce((sum, building, index) => isBuilt(building) && isHome(building.type) && building.type !== "shack"
    ? sum + Math.max(0, definitionOf(building).housing - (occupied.get(index) ?? 0)) : sum, 0);
  const wellbeing = state.citizenIds.reduce((sum, id) => sum + (citizenStatus(state, id)?.wellbeing ?? 0), 0) / Math.max(1, state.population);
  const parts = {
    jobs: clamp(vacancies * 20),
    wages: clamp(averageWage / caribbeanWage("high-school", state) * 50),
    housing: clamp(freeRooms * 12.5),
    wellbeing: clamp(wellbeing),
    approval: clamp(state.approval),
  };
  const score = Math.round(parts.jobs * 0.3 + parts.wages * 0.2 + parts.housing * 0.15 + parts.wellbeing * 0.15 + parts.approval * 0.2);
  return { score, ...Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, Math.round(value)])) } as Attractiveness;
}

/** Immigrants per month the open gateways can bring at full attractiveness. */
export function gatewayCapacity(state: Pick<GameSnapshot, "placed" | "buildingOperation">): number {
  const offices = state.placed.filter((building) => building.type === "immigration-office" && isBuilt(building));
  if (offices.some((building) => building.immigrationOption === "closed" || building.immigrationOption === "sealed")) return 0;
  const picky = offices.some((building) => building.immigrationOption === "skilled");
  const operating = (type: string) => state.placed.some((building, index) => building.type === type && isBuilt(building) && state.buildingOperation[index] > 0);
  const built = (type: string) => state.placed.some((building) => building.type === type && isBuilt(building));
  // An unstaffed dock still lands passengers slowly, so a labor shortage cannot block all immigration.
  const dock = operating("dock") ? 2 : built("dock") ? 1 : 0;
  return (dock + (operating("airport") ? 3 : 0) + (operating("immigration-office") && !picky ? 1 : 0) || (built("dock") || built("airport") ? 0 : 1)) * (picky ? 0.7 : 1);
}

/** Whether a staffed office is running under this immigration policy. */
export function immigrationPolicy(state: Pick<GameSnapshot, "placed" | "buildingOperation">, option: ImmigrationOption): boolean {
  return state.placed.some((building, index) => building.type === "immigration-office" && isBuilt(building) && building.immigrationOption === option && (state.buildingOperation[index] ?? 0) > 0);
}

/** Schooling of someone let in under "skilled workers first": mostly what the island has jobs for. */
export function skilledEducation(state: Pick<GameSnapshot, "placed">, roll: number): CitizenEducation {
  const wanted = (level: CitizenEducation) => state.placed.some((building) => isBuilt(building) && effectOf(building).education === level);
  if (roll < 0.25 && wanted("college")) return "college";
  return roll < 0.75 && wanted("high-school") ? "high-school" : "none";
}

/** Expected arrivals this month: none below 40 attractiveness, full gateway capacity at 80. */
export function expectedArrivals(score: number, capacity: number, growthMultiplier: number): number {
  return capacity * Math.max(0, Math.min(1, (score - 40) / 40)) * growthMultiplier;
}

/** Monthly chance an unhappy, jobless or homeless household leaves. */
export const emigrationChance = 0.25;

const graduate = (state: GameSnapshot, group: readonly number[]) => group.some((id) => state.citizenProfiles[id].education === "college");
/** Respect below which someone thinks of leaving; graduates, wanted everywhere, go sooner. */
function leavingRespect(state: GameSnapshot, id: number): number {
  return graduate(state, [id]) ? 35 : 25;
}

/**
 * Households that decide to leave this month: every adult member has low personal
 * respect and at least one lacks a job or a home of their own. Detained members keep
 * a household on the island.
 */
export function emigratingHouseholds(state: GameSnapshot, month: number): number[][] {
  if (immigrationPolicy(state, "sealed")) return [];
  const plans = planCitizenAssignments(state);
  const index = new Map(state.citizenIds.map((id, position) => [id, position]));
  const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
  const groups = state.lifeMode === "families" ? households(state) : state.citizenIds.map((id) => [id]);
  // "Love it or leave": the discontented are shown the door, settled or not.
  const expelling = immigrationPolicy(state, "expel");
  return groups.filter((group) => {
    if (group.some((id) => detained.has(id) || state.citizenOrders.some((order) => order.citizenId === id))) return false;
    const adults = group.filter((id) => canWork(state, id) || state.lifeMode !== "families");
    if (!adults.length || adults.some((id) => (citizenStatus(state, id)?.respect ?? 100) >= leavingRespect(state, id) + (expelling ? 10 : 0))) return false;
    // No job, no proper home, or deeply disgruntled over needs the island leaves unmet.
    const struggling = adults.some((id) => {
      const home = plans[index.get(id)!].home;
      return state.citizenWorkplaces[id] === null || home === null || !isHome(state.placed[home].type)
        || (citizenStatus(state, id)?.grievanceAdjustment ?? 0) <= -25;
    });
    return (struggling || expelling) && lifeRoll(month, group[0], 7) < emigrationChance * (expelling ? 2 : 1);
  }).sort((a, b) => Number(graduate(state, b)) - Number(graduate(state, a)));
}
