import { buildings, planCitizen, type GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { citizenNeedIds, citizenServiceNeeds, type CitizenNeed } from "./citizen-needs";
import { buildingRent, housingMarket, housingQuality, isHome } from "./housing";
import { citizenLifeStage } from "./households";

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
    const available = state.placed.some((building, index) => citizenServiceNeeds(building).includes(need) && state.buildingOperation[index] > 0);
    thoughts.push({ text: available ? needWords[need].low : `${needWords[need].low} ${needWords[need].missing}`, tone: "bad" });
  }

  if (state.housingMode === "market") {
    const home = plan.home === null ? null : state.placed[plan.home];
    if (!home || !isHome(home.type)) thoughts.push({ text: "I have no home of my own.", tone: "bad" });
    else {
      const quality = housingQuality[home.type] ?? 0;
      const market = housingMarket(state);
      const position = state.citizenIds.indexOf(citizenId);
      const group = market?.groups.findIndex((members) => members.includes(position)) ?? -1;
      const budget = group >= 0 ? market!.budgets[group] : 0;
      const better = state.placed.filter((building) => !building.underConstruction && building.type !== "shack"
        && (housingQuality[building.type] ?? 0) > quality);
      const unaffordable = better.filter((building) => buildingRent(building) > budget + 1e-9)
        .sort((a, b) => buildingRent(a) - buildingRent(b))[0];
      if (quality >= 70) thoughts.push({ text: `I love living in my ${buildings.find((item) => item.id === home.type)!.name.toLowerCase()}.`, tone: "good" });
      else if (home.type === "shack" && unaffordable) {
        thoughts.push({ text: `I can't afford $${buildingRent(unaffordable)} rent for a ${buildings.find((item) => item.id === unaffordable.type)!.name.toLowerCase()}, so I live in a shack.`, tone: "bad" });
      } else if (home.type === "shack") thoughts.push({ text: "There's no better housing with room for my household.", tone: "bad" });
    }
  }

  if (state.employmentMode === "individual" && stage === "adult" && state.citizenSchools[citizenId] === null) {
    if (plan.work === null) thoughts.push({ text: "I need a job.", tone: "bad" });
    else if (status.jobSatisfaction !== null && status.jobSatisfaction < 40) thoughts.push({ text: "My wage is too low for my education.", tone: "bad" });
    else if (status.jobSatisfaction !== null && status.jobSatisfaction >= 75) thoughts.push({ text: "My job pays well.", tone: "good" });
  }
  if (state.citizenSchools[citizenId] !== null) thoughts.push({ text: "I'm studying for a better job.", tone: "good" });
  if (status.respect < 30) thoughts.push({ text: "El Presidente has failed people like me.", tone: "bad" });
  else if (status.respect >= 75) thoughts.push({ text: "Life on Palmarico is good.", tone: "good" });
  return thoughts.sort((a, b) => Number(a.tone === "good") - Number(b.tone === "good")).slice(0, 6);
}
