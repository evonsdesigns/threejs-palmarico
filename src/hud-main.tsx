import { createRoot } from "react-dom/client";
import { launch, prepareIsland, prepareResume } from "./scene/launch";

const container = document.getElementById("hud-container");

if (container) {
    const root = createRoot(container);
    if (launch.needsMenu) {
        prepareResume().then(() => import("./hud/StartScreen")).then(({ default: StartScreen }) => root.render(<StartScreen />));
    } else if (launch.editor) {
        import("./hud/IslandEditor").then(({ default: IslandEditor }) => root.render(<IslandEditor />));
    } else {
        // main.ts reports an island that cannot be read.
        prepareResume().then(prepareIsland).then(() => import("./hud/HUD")).then(({ default: HUD }) => root.render(<HUD />), () => undefined);
    }
}
