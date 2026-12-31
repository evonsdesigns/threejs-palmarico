import { listSaveHeaders, readSave, takePendingLoad, type SaveHeader } from "./save-storage";
import type { WorldSave } from "./world-save";

/** An autosave this fresh is picked up again when the page opens. */
export const resumeWindow = 2 * 60 * 60 * 1000;
const freshStart = "palmarico-fresh-start";

/**
 * The autosave to carry on with, if any: written in the last two hours, and not before the
 * player started over (`startedAt`), so New island and Restart are not undone.
 */
export function autosaveToResume(headers: readonly SaveHeader[], now: number, startedAt = 0): SaveHeader | null {
  const header = headers.find((entry) => entry.slot === "autosave");
  if (!header) return null;
  const saved = Date.parse(header.savedAt);
  return saved <= now && now - saved <= resumeWindow && saved > startedAt ? header : null;
}

/** Remembers, in this tab, that the player chose to start over. */
export function markFreshStart() {
  try {
    sessionStorage.setItem(freshStart, String(Date.now()));
  } catch (error) {
    console.warn("Unable to remember the new start:", error);
  }
}

/** Opens a page of the player's choosing: a new island, a scenario, the editor. */
export function startAt(href: string) {
  markFreshStart();
  window.location.assign(href);
}

function startedAt(): number {
  try {
    return Number(sessionStorage.getItem(freshStart)) || 0;
  } catch {
    return 0;
  }
}

/** The island this page should open with: one parked by a load, or a recent autosave. */
export async function islandToResume(): Promise<{ save: WorldSave; page?: string } | null> {
  const parked = await takePendingLoad();
  if (parked) return { save: parked };
  const header = autosaveToResume(await listSaveHeaders(), Date.now(), startedAt());
  const save = header && await readSave("autosave");
  // A reign that is over is not worth going back to.
  return save && !save.game.state.gameOver ? { save, page: header.page } : null;
}
