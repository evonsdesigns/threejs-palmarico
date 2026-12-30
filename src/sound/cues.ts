import type { GameSnapshot } from "../logic/game";

/** Everything heard once, as opposed to the steady sounds of `ambience`. */
export type Cue = "place" | "built" | "crumble" | "alarm" | "fanfare" | "dirge" | "notice" | "click" | "openAlmanac" | "closeAlmanac"
  | "hammer" | "shot" | "horn" | "thunder" | "bird" | "gull" | "coqui" | "cricket" | "drum";
export interface CueAt { cue: Cue; x?: number; z?: number }

type Heard = Pick<GameSnapshot, "placed" | "battle" | "lastElectionResult" | "gameOver" | "weather" | "noticeLog" | "rules" | "dilemma">;

/** What to play for the changes between two states of the same island. */
export function cuesBetween(before: Heard, after: Heard): CueAt[] {
  if (before === after) return [];
  const cues: CueAt[] = [];
  if (before.placed !== after.placed) {
    const was = new Map(before.placed.map((building) => [building.id, building]));
    for (const building of after.placed) {
      const { x, z } = building;
      const old = was.get(building.id);
      was.delete(building.id);
      // People put up their shacks without a fuss.
      if (!old) { if (building.type !== "shack") cues.push({ cue: "place", x, z }); }
      else if (old.type !== building.type) cues.push({ cue: "crumble", x, z });
      else if (old.underConstruction && !building.underConstruction) cues.push({ cue: "built", x, z });
    }
    for (const { x, z, type } of was.values()) if (type !== "road") cues.push({ cue: "crumble", x, z });
  }
  const danger = after.battle && !before.battle || after.weather?.kind === "hurricane" && before.weather?.kind !== "hurricane";
  if (danger) cues.push({ cue: "alarm" });
  if (after.gameOver && !before.gameOver) cues.push({ cue: after.rules.finalScore === undefined ? "dirge" : "fanfare" });
  else if (after.lastElectionResult && after.lastElectionResult.heldAt !== before.lastElectionResult?.heldAt) {
    cues.push({ cue: after.lastElectionResult.won ? "fanfare" : "dirge" });
  }
  if (!cues.length && (after.noticeLog !== before.noticeLog && after.noticeLog.length || after.dilemma && !before.dilemma)) cues.push({ cue: "notice" });
  return cues;
}

/** What is in view and how the sky is; shares and strengths are 0–1. */
export interface Surroundings {
  /** How much of the view is sea. */
  sea: number;
  trees: number;
  people: number;
  protesters: number;
  daylight: number;
  rain: number;
  wind: number;
  /** How close the nearest plane is, 0 for none. */
  plane: number;
  /** Camera zoom: details fade from high up. */
  zoom: number;
}

export const loops = ["sea", "rain", "wind", "crowd", "plane"] as const;
export type Loop = typeof loops[number];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
/** How much of what happens on the ground is heard from this height. */
export const closeness = (zoom: number) => clamp(0.15 + zoom * 0.6);

/** Loudness of each steady sound, 0–1. */
export function ambience(around: Surroundings): Record<Loop, number> {
  const near = closeness(around.zoom);
  return {
    sea: clamp(Math.sqrt(around.sea) * (0.5 + around.wind * 0.5)),
    rain: around.rain,
    // From high up there is always a little breeze.
    wind: clamp(around.wind * 0.9 + (1 - near) * 0.12),
    // People keep indoors from the rain and at night.
    crowd: clamp((around.people / 40 * (0.25 + around.daylight * 0.75) * (1 - around.rain * 0.6) + around.protesters / 12) * near),
    plane: clamp(around.plane),
  };
}

/** Average calls a second of the wildlife and drums around, by cue. */
export function calls(around: Surroundings): Partial<Record<Cue, number>> {
  const near = closeness(around.zoom);
  const fair = clamp(1 - around.rain * 2 - around.wind);
  const wood = clamp(around.trees / 60);
  const night = clamp(1 - around.daylight * 2);
  return {
    bird: 0.45 * wood * fair * around.daylight * near,
    gull: around.sea > 0.08 ? 0.09 * fair * around.daylight * near : 0,
    cricket: 1.1 * (0.3 + wood * 0.7) * fair * night * near,
    // Tree frogs sing on after rain.
    coqui: 0.6 * wood * clamp(1 - around.wind * 1.5) * night * near,
    drum: around.protesters > 0 ? 2 : 0,
  };
}
