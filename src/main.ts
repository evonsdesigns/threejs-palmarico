import "./style.css";
import { parseLaunch } from "./logic/scenarios";

// With no scenario chosen yet, only the scenario picker is shown; the island is built after a choice.
if (!parseLaunch(window.location.search, import.meta.env.DEV).needsMenu) {
  import("./scene/GameScene").then(({ default: GameScene }) => GameScene.instance.load().then(() => {
    GameScene.instance.render();
  })).catch((error: unknown) => {
    console.error("Unable to start Palmarico:", error);
    const app = document.querySelector<HTMLDivElement>("#app");
    if (app) app.textContent = "Unable to load the island. Please reload and check the console for details.";
  });
}
