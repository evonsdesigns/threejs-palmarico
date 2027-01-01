import type { GameSnapshot } from "../logic/game";
import { currentMonthIndex } from "../logic/edicts";

type Told = Pick<GameSnapshot, "month" | "year" | "foodReport" | "election" | "electionRefusals" | "lastElectionResult" | "gameOver"
  | "unrest" | "marchers" | "battle" | "weather" | "money">;

/** Months before he brings up a lasting trouble again. */
export const reminderMonths = 6;

/** What the adviser has to say about the changes between two states of the same island: the gravest news only. */
export function advice(before: Told, after: Told): string | null {
  if (before === after) return null;
  const month = currentMonthIndex(after);
  const due = month !== currentMonthIndex(before) && month % reminderMonths === 0;
  if (after.lastElectionResult && after.lastElectionResult.heldAt !== before.lastElectionResult?.heldAt) {
    return after.lastElectionResult.won ? "Presidente, you have won! The people, they love you!" : "Presidente, the people, they have chosen another.";
  }
  if (after.gameOver) return before.gameOver ? null : "El Presidente, it is over. To the boat, quickly!";
  if (after.battle && !before.battle) {
    switch (after.battle.kind) {
      case "raid": return "El Presidente, the rebels, they attack!";
      case "overthrow": return "El Presidente, the rebels, they are at the palace!";
      case "coup": return "El Presidente, the army, they have turned against us!";
      case "invasion": return "El Presidente, soldiers are landing on the beach!";
    }
  }
  if (after.election?.phase === "petition" && before.election?.phase !== "petition") {
    return after.electionRefusals ? "El Presidente, again they ask to vote. I would not refuse them this time." : "El Presidente, the people, they want an election!";
  }
  if (after.electionRefusals > before.electionRefusals) {
    return after.electionRefusals > 1 ? "El Presidente, the people, they are taking up arms!" : "El Presidente, the people, they are very angry!";
  }
  if (after.foodReport.famine && (due || !before.foodReport.famine)) return "El Presidente, the people, they starve!";
  if (after.unrest.strikeUntil !== null && before.unrest.strikeUntil === null) return "El Presidente, nobody works! It is a strike!";
  if (after.weather?.kind === "hurricane" && before.weather?.kind !== "hurricane") return "El Presidente, a hurricane, it comes!";
  if (after.marchers.length && !before.marchers.length) return "El Presidente, the people, they march on the palace!";
  if (after.money < 0 && (due || before.money >= 0)) return "El Presidente, the treasury, it is empty!";
  return null;
}

/** A man's voice from Latin America if the browser has one, else any Spanish one; he reads his English with its accent. */
export function adviserVoice<Voice extends Pick<SpeechSynthesisVoice, "name" | "lang">>(voices: readonly Voice[]): Voice | null {
  const men = ["juan", "jorge", "diego", "carlos", "pablo", "raul", "alvaro", "eddy", "reed", "rocko", "grandpa"];
  const score = ({ name, lang }: Voice) => {
    const place = lang.replace("_", "-").toLowerCase();
    if (!place.startsWith("es")) return 0;
    const man = men.findIndex((known) => name.toLowerCase().includes(known));
    return (man < 0 ? 1 : 40 - man) + (place === "es-es" ? 0 : 0.5);
  };
  return [...voices].sort((a, b) => score(b) - score(a)).find((voice) => score(voice) > 0) ?? null;
}

/** Speaks a line aloud, `volume` 0–1, over whatever he was saying. */
export function speak(line: string, volume: number) {
  if (typeof speechSynthesis === "undefined" || volume <= 0) return;
  const speech = new SpeechSynthesisUtterance(line);
  const voice = adviserVoice(speechSynthesis.getVoices());
  if (voice) { speech.voice = voice; speech.lang = voice.lang; }
  speech.volume = Math.min(1, volume);
  speech.rate = 0.95;
  speechSynthesis.cancel();
  speechSynthesis.speak(speech);
}
