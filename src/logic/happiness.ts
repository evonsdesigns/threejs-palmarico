import type { GameSnapshot } from "./game";
import { citizenNeedIds, type CitizenNeed, type CitizenNeeds } from "./citizen-needs";
import { citizenAge } from "./citizen-profiles";
import { lifeRoll } from "./households";
import type { Neighborhood } from "./neighborhood";

/**
 * Personal happiness, weighted by what each citizen cares about. The manual says every
 * citizen rates food, housing, religion, health care, entertainment, liberty, crime,
 * job and environment, and weighs them differently; the weights here come from each
 * citizen's disposition, age, family and education. Values are Palmarico estimates.
 */
export const happinessCategories = ["food", "health", "religion", "entertainment", "housing", "job", "environment", "safety", "liberty"] as const;
export type HappinessCategory = typeof happinessCategories[number];

export const happinessLabels: Record<HappinessCategory, string> = {
  food: "Food", health: "Health care", religion: "Religion", entertainment: "Entertainment", housing: "Housing",
  job: "Job", environment: "Environment", safety: "Safety", liberty: "Liberty",
};

/** How much the four services count toward wellbeing before personal priorities. */
export const needImportance: Record<CitizenNeed, number> = { food: 0.35, health: 0.25, religion: 0.2, entertainment: 0.2 };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

const weighed = new WeakMap<object, { citizenId: number; age: number; priorities: Record<HappinessCategory, number> }>();

/**
 * Priority weights averaging 1 across the nine categories (each roughly 0.4–1.9).
 * Religious, environmentalist and intellectual dispositions match the rolls used for
 * faction beliefs, so a devout citizen cares about church and a green one about pollution.
 */
export function citizenPriorities(state: Pick<GameSnapshot, "citizenProfiles" | "year" | "month">, citizenId: number): Record<HappinessCategory, number> {
  const profile = state.citizenProfiles[citizenId];
  const age = profile ? citizenAge(profile, state.year * 12 + state.month - 1) : 30;
  const known = profile && weighed.get(profile);
  if (known && known.age === age && known.citizenId === citizenId) return known.priorities;
  const roll = (salt: number) => lifeRoll(0, citizenId, salt);
  const raw: Record<HappinessCategory, number> = {
    food: 1.1 + roll(301) * 0.4,
    health: 0.6 + roll(302) * 0.6 + (age >= 50 ? 0.5 : 0),
    religion: 0.3 + roll(103) * 1.2,
    entertainment: 0.5 + roll(304) * 0.6 + (age < 30 ? 0.5 : 0),
    housing: 0.7 + roll(305) * 0.6 + (profile?.spouseId !== undefined ? 0.3 : 0),
    job: 0.6 + roll(306) * 0.7,
    environment: 0.4 + roll(106) * 1.1,
    safety: 0.6 + roll(308) * 0.7,
    liberty: 0.4 + roll(104) * 0.6 + (profile?.education === "college" ? 0.5 : profile?.education === "high-school" ? 0.25 : 0),
  };
  const mean = happinessCategories.reduce((sum, category) => sum + raw[category], 0) / happinessCategories.length;
  const priorities = Object.fromEntries(happinessCategories.map((category) => [category, Math.round(raw[category] / mean * 100) / 100])) as Record<HappinessCategory, number>;
  if (profile) weighed.set(profile, { citizenId, age, priorities });
  return priorities;
}

// Priorities are kept from month to month, so what follows from them is too.
const ranking = new WeakMap<object, HappinessCategory[]>();
const serviceWeights = new WeakMap<object, Record<CitizenNeed, number>>();

/** The categories a citizen weighs most, highest first. */
export function topPriorities(priorities: Record<HappinessCategory, number>, count = 2): HappinessCategory[] {
  let ranked = ranking.get(priorities);
  if (!ranked) ranking.set(priorities, ranked = [...happinessCategories].sort((a, b) => priorities[b] - priorities[a] || happinessCategories.indexOf(a) - happinessCategories.indexOf(b)));
  return ranked.slice(0, count);
}

/**
 * Service weights rescaled so they still sum to 1 with the base importance: equal
 * levels give the same wellbeing as before, but a citizen's favourite service counts more.
 */
export function needWeights(priorities: Record<HappinessCategory, number>): Record<CitizenNeed, number> {
  const known = serviceWeights.get(priorities);
  if (known) return known;
  const total = citizenNeedIds.reduce((sum, need) => sum + needImportance[need] * priorities[need], 0);
  const weights = Object.fromEntries(citizenNeedIds.map((need) => [need, needImportance[need] * priorities[need] / total])) as Record<CitizenNeed, number>;
  serviceWeights.set(priorities, weights);
  return weights;
}

/** Wellbeing 0–100 from service levels, weighted by personal priorities when given. */
export function weightedWellbeing(needs: CitizenNeeds, priorities?: Record<HappinessCategory, number>): number {
  const weights = priorities ? needWeights(priorities) : needImportance;
  return citizenNeedIds.reduce((sum, need) => sum + needs.levels[need] * weights[need], 0);
}

/** Satisfaction 0–100 in each category that applies to this citizen (missing ones are left out). */
export function categorySatisfaction(needs: CitizenNeeds, job: number | null, housing: number | null, neighborhood: Neighborhood | null): Partial<Record<HappinessCategory, number>> {
  const result: Partial<Record<HappinessCategory, number>> = { ...needs.levels };
  if (job !== null) result.job = job;
  if (housing !== null) result.housing = housing;
  if (neighborhood) {
    result.environment = clamp(50 + neighborhood.environment * 5, 0, 100);
    result.safety = clamp(100 - neighborhood.crime * 8, 0, 100);
    result.liberty = clamp(100 + neighborhood.liberty * 5, 0, 100);
  }
  for (const key of Object.keys(result) as HappinessCategory[]) result[key] = Math.round(result[key]!);
  return result;
}

/**
 * Below this satisfaction a part of life becomes a grievance, and at zero it costs up to
 * this much respect (times how much the citizen cares). Palmarico estimates.
 */
export const contentAt = 30;
export const maxGrievance = 10;
/** However many needs go unmet, grievances cost at most this much respect in all. */
export const grievanceCap = 25;
/** Basic homes (bunkhouses, tenements) are no grievance; shacks and having no home are. */
const contentAtFor: Partial<Record<HappinessCategory, number>> = { housing: 20 };
/** The parts of life that turn into grievances when left unmet (jobs are judged separately). */
export const grievanceCategories = ["food", "housing", "health", "religion", "entertainment", "environment", "safety", "liberty"] as const satisfies readonly HappinessCategory[];

/** Share of their full expectations people start a new island with, and the months until they expect it all. */
export const foundingExpectations = 0.3;
export const expectationMonths = 72;
/** Nobody expects a church and a clinic of a bare new colony; patience runs out over the first six years. */
export function expectations(monthsSinceFounding: number): number {
  return foundingExpectations + (1 - foundingExpectations) * clamp(monthsSinceFounding / expectationMonths, 0, 1);
}

export interface Grievance { category: HappinessCategory; satisfaction: number; respect: number }

/**
 * What a citizen is disgruntled about: every rated part of life below `contentAt`, costing
 * respect in proportion to how unmet it is and how much they care. A devout citizen with no
 * church, or a young one with nothing to do, sours on El Presidente far faster than others.
 * Worst first.
 */
export function citizenGrievances(satisfaction: Partial<Record<HappinessCategory, number>>, priorities: Record<HappinessCategory, number>): Grievance[] {
  const result: Grievance[] = [];
  for (const category of grievanceCategories) {
    const value = satisfaction[category];
    const threshold = contentAtFor[category] ?? contentAt;
    if (value === undefined || value >= threshold) continue;
    result.push({ category, satisfaction: value, respect: -Math.round((threshold - value) / threshold * maxGrievance * priorities[category]) });
  }
  return result.filter((grievance) => grievance.respect < 0).sort((a, b) => a.respect - b.respect);
}

/** Happiness 0–100: satisfaction in each applicable category, weighted by priority. */
export function weightedHappiness(satisfaction: Partial<Record<HappinessCategory, number>>, priorities: Record<HappinessCategory, number>): number {
  let total = 0;
  let weight = 0;
  for (const category of happinessCategories) {
    const value = satisfaction[category];
    if (value === undefined) continue;
    total += value * priorities[category];
    weight += priorities[category];
  }
  return weight ? Math.round(total / weight) : 50;
}
