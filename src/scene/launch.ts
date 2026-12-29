import { parseLaunch } from "../logic/scenarios";
import { readIsland } from "../logic/island-storage";
import type { CustomIsland } from "../logic/custom-island";

/** What this page was opened to play: the scenario (and so the map), read once from the URL. */
export const launch = parseLaunch(window.location.search, import.meta.env.DEV);

let island: CustomIsland | null = null;
let pending: Promise<void> | null = null;

/** Reads the drawn island this page plays, if any. The game scene is only imported once this is done. */
export function prepareIsland(): Promise<void> {
  return pending ??= (async () => {
    if (!launch.custom) return;
    island = await readIsland(launch.custom);
    if (!island) throw new Error("This island is no longer in this browser.");
  })();
}

export const customIsland = () => island;
