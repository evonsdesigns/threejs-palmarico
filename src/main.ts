import "./style.css";
import { customIsland, launch, prepareIsland, prepareResume } from "./scene/launch";
import { markFreshStart } from "./logic/resume";

// With nothing chosen yet, only the start screen is shown; the island is built after a choice.
// The editor brings its own scene.
if (!launch.needsMenu && !launch.editor) {
  prepareResume().then(prepareIsland).then(() => import("./scene/GameScene")).then(({ default: GameScene }) => GameScene.instance.load().then(() => {
    GameScene.instance.render();
  })).catch((error: unknown) => {
    console.error("Unable to start Palmarico:", error);
    const app = document.querySelector<HTMLDivElement>("#app");
    if (!app) return;
    app.className = "load-error";
    app.textContent = launch.custom && !customIsland() ? "This island is no longer in this browser. " : "Unable to load the island. Please reload and check the console for details. ";
    const link = document.createElement("a");
    link.href = window.location.pathname;
    link.onclick = markFreshStart;
    link.textContent = "Choose another";
    app.append(link);
  });
}
