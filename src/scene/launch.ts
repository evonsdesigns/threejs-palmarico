import { parseLaunch } from "../logic/scenarios";

/** What this page was opened to play: the scenario (and so the map), read once from the URL. */
export const launch = parseLaunch(window.location.search, import.meta.env.DEV);
