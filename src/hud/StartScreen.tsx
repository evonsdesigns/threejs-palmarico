import React from "react";
import ScenarioPicker from "./ScenarioPicker";
import { scenarioUrl } from "../logic/scenarios";
import "./start-screen.css";

/** Shown before any island is built, when no scenario has been chosen. */
const StartScreen: React.FC = () => (
  <main className="start-screen">
    <div className="start-screen__panel">
      <h1>Palmarico</h1>
      <p>Choose a scenario or an open-ended game, or start on a generated island. Game menu → New island has every other choice, and Load island your saves.</p>
      <button type="button" className="start-screen__quick" onClick={() => {
        const url = new URL(window.location.href);
        url.search = "?normal-start";
        window.location.assign(url.href);
      }}>Generated island: start right away</button>
      <button type="button" className="start-screen__quick" onClick={() => {
        const url = new URL(window.location.href);
        url.search = "?editor";
        window.location.assign(url.href);
      }}>Island editor</button>
      <ScenarioPicker onPick={(scenario) => window.location.assign(scenarioUrl(scenario.id, window.location.href))} />
    </div>
  </main>
);

export default StartScreen;
