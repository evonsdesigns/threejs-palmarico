import { buildings, planCitizen, type GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { citizenNeedIds, citizenServiceNeeds, type CitizenNeed } from "./citizen-needs";
import { buildingRent, homeQuality, housingMarket, isHome } from "./housing";
import { citizenLifeStage } from "./households";
import { servicePrice } from "./services";
import { commutePenalty, commuteTiles } from "./employment";

export interface CitizenThought {
  text: string;
  tone: "good" | "bad";
}

const needWords: Record<CitizenNeed, { low: string; missing: string }> = {
  food: { low: "I'm hungry.", missing: "There's no food service I can use." },
  health: { low: "I need a doctor.", missing: "There's no clinic with room for me." },
  religion: { low: "I miss going to church.", missing: "There's no church I can attend." },
  entertainment: { low: "I'm bored; there's nothing to do.", missing: "There's no entertainment open to me." },
};

/**
 * Short first-person reasons behind a citizen's mood: unmet needs and missing
 * services, housing they cannot afford, and job problems. Most pressing first.
 */
export function citizenThoughts(state: GameSnapshot, citizenId: number): CitizenThought[] {
  const status = citizenStatus(state, citizenId);
  if (!status) return [];
  const thoughts: CitizenThought[] = [];
  if (status.prisoner) return [{ text: "I'm locked up and can do nothing.", tone: "bad" }];
  const plan = planCitizen(state, citizenId);
  const stage = citizenLifeStage(state, citizenId);

  for (const need of citizenNeedIds) {
    if (status.needs.levels[need] >= 35) continue;
    const providers = state.placed.filter((building, index) => citizenServiceNeeds(building).includes(need) && state.buildingOperation[index] > 0);
    const wealth = state.citizenProfiles[citizenId].wealth;
    const affordable = providers.filter((building) => servicePrice(state, building) <= wealth);
    const cheapest = Math.min(...providers.map((building) => servicePrice(state, building)));
    thoughts.push({
      text: !providers.length ? `${needWords[need].low} ${needWords[need].missing}`
        : !affordable.length ? `${needWords[need].low} I can't afford the $${cheapest} it costs.` : needWords[need].low,
      tone: "bad",
    });
  }

  if (state.housingMode === "market") {
    const home = plan.home === null ? null : state.placed[plan.home];
    if (!home || !isHome(home.type)) thoughts.push({ text: "I have no home of my own.", tone: "bad" });
    else {
      const quality = homeQuality(home);
      const market = housingMarket(state);
      const position = state.citizenIds.indexOf(citizenId);
      const group = market?.groups.findIndex((members) => members.includes(position)) ?? -1;
      const budget = group >= 0 ? market!.budgets[group] : 0;
      const better = state.placed.filter((building) => !building.underConstruction && building.type !== "shack"
        && homeQuality(building) > quality);
      const unaffordable = better.filter((building) => buildingRent(building) > budget + 1e-9)
        .sort((a, b) => buildingRent(a) - buildingRent(b))[0];
      if (quality >= 70) thoughts.push({ text: `I love living in my ${buildings.find((item) => item.id === home.type)!.name.toLowerCase()}.`, tone: "good" });
      else if (home.type === "shack" && unaffordable) {
        thoughts.push({ text: `I can't afford $${buildingRent(unaffordable)} rent for a ${buildings.find((item) => item.id === unaffordable.type)!.name.toLowerCase()}, so I live in a shack.`, tone: "bad" });
      } else if (home.type === "shack") thoughts.push({ text: "There's no better housing with room for my household.", tone: "bad" });
    }
  }

  const hunger = state.citizenProfiles[citizenId].hunger ?? 0;
  if (hunger > 0) thoughts.unshift({ text: hunger > 2 ? "I'm starving. My family may not survive." : "There's nothing to eat. We're going hungry.", tone: "bad" });

  if (status.robbery) {
    thoughts.push(status.robbery.solved
      ? { text: "The police caught the thief who tried to rob me.", tone: "good" }
      : { text: `I was robbed of $${status.robbery.amount} and the police did nothing.`, tone: "bad" });
  }
  if (state.electionRefusals && stage !== "child") thoughts.push({ text: "We asked for an election and were refused.", tone: "bad" });
  if (status.neighborhood) {
    if (status.neighborhood.crime >= 12) thoughts.push({ text: "Crime in my neighborhood frightens me.", tone: "bad" });
    if (status.neighborhood.pollution >= 8) thoughts.push({ text: "Smoke from nearby industry is making us sick.", tone: "bad" });
    if (status.neighborhood.liberty <= -8) thoughts.push({ text: "The police watch our street constantly.", tone: "bad" });
    if (status.neighborhood.environment >= 6) thoughts.push({ text: "My neighborhood is beautiful.", tone: "good" });
  }
  if (state.employmentMode === "individual" && stage === "adult" && state.citizenSchools[citizenId] === null) {
    if (plan.work === null) thoughts.push({ text: "I need a job.", tone: "bad" });
    else if (status.jobSatisfaction !== null && status.jobSatisfaction < 40) thoughts.push({ text: "My wage is too low for my education.", tone: "bad" });
    else if (status.jobSatisfaction !== null && status.jobSatisfaction >= 75) thoughts.push({ text: "My job pays well.", tone: "good" });
    if (commutePenalty(commuteTiles(state, citizenId)) >= 8) thoughts.push({ text: "It's a long walk to work.", tone: "bad" });
  }
  if (state.citizenSchools[citizenId] !== null) thoughts.push({ text: "I'm studying for a better job.", tone: "good" });
  if (status.respect < 30) thoughts.push({ text: "El Presidente has failed people like me.", tone: "bad" });
  else if (status.respect >= 75) thoughts.push({ text: "Life on Palmarico is good.", tone: "good" });
  return thoughts.sort((a, b) => Number(a.tone === "good") - Number(b.tone === "good")).slice(0, 6);
}

export const cravings = ["food", "health", "religion", "entertainment", "rest", "work", "school"] as const;
export type Craving = typeof cravings[number];
/** A need under this is on somebody's mind. */
export const cravingBelow = 50;

/** The one thing a citizen wants most right now, for the bubble over their head; null when content. */
export function citizenCraving(state: GameSnapshot, citizenId: number): Craving | null {
  const needs = state.citizenNeeds[citizenId];
  if (!needs || state.prisoners.some((entry) => entry.citizenId === citizenId)) return null;
  const worst = citizenNeedIds.reduce((low, need) => needs.levels[need] < needs.levels[low] ? need : low, citizenNeedIds[0]);
  if (needs.levels[worst] < cravingBelow) return worst;
  if (state.employmentMode === "individual" && citizenLifeStage(state, citizenId) === "adult") {
    if (state.citizenSchools[citizenId] !== null) return "school";
    if (state.citizenWorkplaces[citizenId] === null) return "work";
  }
  return null;
}
