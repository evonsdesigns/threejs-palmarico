import { buildings, type GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { isAdult } from "./households";
import { goals, type GoalWeights } from "./rules";

export const happyLevel = 60;
export const contentLevel = 40;

export interface Score {
  happy: number;
  content: number;
  unhappy: number;
  /** Building value in dollars. */
  value: number;
  total: number;
}

/** What the reign is worth under its goal; null in open-ended games. */
export function reignScore(state: GameSnapshot): Score | null {
  if (state.rules.goal === "open") return null;
  const weights: GoalWeights = goals[state.rules.goal].weights;
  const moods = state.citizenIds.filter((id) => isAdult(state, id)).map((id) => citizenStatus(state, id)?.happiness ?? 50);
  const happy = moods.filter((mood) => mood >= happyLevel).length;
  const unhappy = moods.filter((mood) => mood < contentLevel).length;
  const content = moods.length - happy - unhappy;
  const value = state.placed.reduce((sum, building) => sum + (building.underConstruction ? 0 : buildings.find((item) => item.id === building.type)!.cost), 0);
  const points = happy * weights.happy + content * weights.content + unhappy * weights.unhappy
    + (state.money * weights.treasury + value * weights.buildings + state.slushFund * weights.swiss) / 1000;
  // Hard setups are worth more, but never deepen a loss.
  return { happy, content, unhappy, value, total: Math.round(points > 0 ? points * state.rules.difficulty / 100 : points) };
}
