import type { GameSnapshot } from "./game";
import { type MapId } from "./maps";
import { parseSetup } from "./setup";

/** "scenario" games have goals; "open" games are sandboxes with no goals, which only a lost election ends. */
export type GameMode = "scenario" | "open";

export type ObjectiveState = Pick<GameSnapshot, "population" | "money" | "approval" | "ratings" | "year" | "tourists">;

export interface Objective {
  id: string;
  text: string;
  /** Current progress, shown beside the objective; `done` marks it complete. */
  progress(state: ObjectiveState): { done: boolean; value: string };
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  mode: GameMode;
  map: MapId;
  summary: string;
  /** Treasury at the start; omitted for the standard opening balance. */
  startingMoney?: number;
  objectives: Objective[];
  /** Year after which unfinished objectives count as missed (the game keeps going). */
  deadlineYear?: number;
  /** Open games never end in overthrow, a coup or an invasion, only in a lost election. */
  openEnded: boolean;
}

const atLeast = (id: string, text: string, read: (state: ObjectiveState) => number, target: number, format: (value: number) => string = (value) => String(Math.round(value))): Objective => ({
  id, text,
  progress: (state) => {
    const value = read(state);
    return { done: value >= target, value: `${format(value)} / ${format(target)}` };
  },
});
const dollars = (value: number) => `$${Math.round(value).toLocaleString()}`;

export const scenarios: ScenarioDefinition[] = [
  {
    id: "palmarico-classic",
    name: "Classic Palmarico",
    mode: "scenario",
    map: "palmarico",
    summary: "The standard game on Palmarico Island: a palace, a farm and a dock, with the dictator's usual perils and no fixed goal.",
    objectives: [],
    openEnded: false,
  },
  {
    id: "old-san-juan-heritage",
    name: "Heritage Port: Old San Juan",
    mode: "scenario",
    map: "old-san-juan",
    summary: "Turn the walled city into a thriving Caribbean port. La Fortaleza is your palace and El Morro and San Cristóbal already draw visitors. Win by 1965.",
    startingMoney: 8000,
    deadlineYear: 1965,
    objectives: [
      atLeast("population", "Grow the city to 60 citizens", (state) => state.population, 60),
      atLeast("tourists", "Host 20 tourists at once", (state) => state.tourists, 20),
      atLeast("approval", "Keep approval at 60% or higher", (state) => state.approval, 60, (value) => `${Math.round(value)}%`),
      atLeast("treasury", "Save $20,000 in the treasury", (state) => state.money, 20000, dollars),
    ],
    openEnded: false,
  },
  {
    id: "st-thomas-cruise",
    name: "Cruise Capital: St. Thomas",
    mode: "scenario",
    map: "st-thomas",
    summary: "Make Charlotte Amalie the Caribbean's busiest cruise stop. Your palace overlooks the harbour, and Fort Christian and Fort Skytsborg already draw visitors. Win by 1970.",
    startingMoney: 10000,
    deadlineYear: 1970,
    objectives: [
      atLeast("population", "Grow the island to 80 citizens", (state) => state.population, 80),
      atLeast("tourists", "Host 40 tourists at once", (state) => state.tourists, 40),
      atLeast("approval", "Keep approval at 60% or higher", (state) => state.approval, 60, (value) => `${Math.round(value)}%`),
      atLeast("treasury", "Save $30,000 in the treasury", (state) => state.money, 30000, dollars),
    ],
    openEnded: false,
  },
  {
    id: "palmarico-open",
    name: "Open Island: Palmarico",
    mode: "open",
    map: "palmarico",
    summary: "An open-ended sandbox on Palmarico Island with a generous treasury. No goals; only the voters can end your reign.",
    startingMoney: 25000,
    objectives: [],
    openEnded: true,
  },
  {
    id: "old-san-juan-open",
    name: "Open City: Old San Juan",
    mode: "open",
    map: "old-san-juan",
    summary: "An open-ended sandbox on the islet of Old San Juan with a generous treasury. Build as you like; only the voters can end your reign.",
    startingMoney: 25000,
    objectives: [],
    openEnded: true,
  },
  {
    id: "st-thomas-open",
    name: "Open Island: St. Thomas",
    mode: "open",
    map: "st-thomas",
    summary: "An open-ended sandbox on St. Thomas with a generous treasury. Build the harbour town, the mountain roads and the beaches as you like; only the voters can end your reign.",
    startingMoney: 25000,
    objectives: [],
    openEnded: true,
  },
];

export const defaultScenarioId = "palmarico-classic";

export function findScenario(id: unknown): ScenarioDefinition | undefined {
  return typeof id === "string" ? scenarios.find((scenario) => scenario.id === id) : undefined;
}

export type ScenarioStatus = "playing" | "won" | "missed";

export function scenarioStatus(scenario: ScenarioDefinition, state: ObjectiveState): ScenarioStatus {
  if (!scenario.objectives.length) return "playing";
  if (scenario.objectives.every((objective) => objective.progress(state).done)) return "won";
  return scenario.deadlineYear !== undefined && state.year > scenario.deadlineYear ? "missed" : "playing";
}

export interface LaunchConfig {
  /** The scenario in the URL, or null for an island set up by hand (New island) or the showcase. */
  scenario: ScenarioDefinition | null;
  map: MapId;
  /** `?showcase` in development builds: one of every building laid out for inspection. */
  showcase: boolean;
  /** `?editor` opens the island editor instead of a game. */
  editor: boolean;
  /** The drawn island to play, if one was chosen. */
  custom: string | null;
  /** True when nothing has been chosen yet, so the start screen is shown first. */
  needsMenu: boolean;
}

/**
 * Reads the page URL: `?scenario=<id>` starts that scenario and `?normal-start` an island
 * with the choices beside it (see `setup.ts`); `?editor` opens the island editor. With neither, the start screen opens.
 */
export function parseLaunch(search: string, dev: boolean): LaunchConfig {
  const params = new URLSearchParams(search);
  const showcase = dev && params.has("showcase");
  const editor = !showcase && params.has("editor");
  const scenario = showcase || editor ? null : findScenario(params.get("scenario")) ?? null;
  const custom = scenario || showcase ? null : parseSetup(params).custom ?? null;
  const map = scenario?.map ?? (showcase ? "palmarico" : parseSetup(params).map);
  return { scenario, map, showcase, editor, custom, needsMenu: !showcase && !editor && !scenario && !params.has("normal-start") };
}

/** The page address that starts the given scenario. */
export function scenarioUrl(id: string, href: string): string {
  const url = new URL(href);
  url.search = "";
  url.searchParams.set("scenario", id);
  return url.href;
}
