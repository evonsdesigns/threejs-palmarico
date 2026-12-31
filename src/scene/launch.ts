import { parseLaunch } from "../logic/scenarios";
import { readIsland } from "../logic/island-storage";
import type { CustomIsland } from "../logic/custom-island";
import { islandToResume } from "../logic/resume";
import type { WorldSave } from "../logic/world-save";

/** What this page was opened to play: the scenario (and so the map), read once from the URL. */
export const launch = parseLaunch(window.location.search, import.meta.env.DEV);

let island: CustomIsland | null = null;
let pending: Promise<void> | null = null;

let resuming: Promise<WorldSave | null> | null = null;

/**
 * The save to open instead of a new island, or null to start afresh. An autosave made on
 * another page (a scenario, say) moves there first.
 */
export function prepareResume(): Promise<WorldSave | null> {
  return resuming ??= (async () => {
    const found = launch.showcase ? null : await islandToResume().catch((error) => {
      console.warn("Unable to look for a recent autosave:", error);
      return null;
    });
    if (!found) return null;
    const page = found.page ?? (launch.needsMenu ? "?normal-start" : window.location.search);
    if (page === window.location.search) return found.save;
    window.location.replace(window.location.pathname + page);
    return new Promise<never>(() => {});
  })();
}

/** Reads the drawn island this page plays, if any. The game scene is only imported once this is done. */
export function prepareIsland(): Promise<void> {
  return pending ??= (async () => {
    if (!launch.custom) return;
    island = await readIsland(launch.custom);
    if (!island) throw new Error("This island is no longer in this browser.");
  })();
}

export const customIsland = () => island;
