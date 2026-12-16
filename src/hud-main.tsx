import { createRoot } from "react-dom/client";
import { parseLaunch } from "./logic/scenarios";

const container = document.getElementById("hud-container");

if (container) {
    const root = createRoot(container);
    if (parseLaunch(window.location.search, import.meta.env.DEV).needsMenu) {
        import("./hud/StartScreen").then(({ default: StartScreen }) => root.render(<StartScreen />));
    } else {
        import("./hud/HUD").then(({ default: HUD }) => root.render(<HUD />));
    }
}
