import React from "react";
import ScenarioPicker from "./ScenarioPicker";
import { scenarioUrl } from "../logic/scenarios";
import "./start-screen.css";

/** Shown before any island is built, when no scenario has been chosen. */
const StartScreen: React.FC = () => (
  <main className="start-screen">
    <div className="start-screen__panel">
      <h1>Palmarico</h1>
      <p>Choose a scenario, or an open-ended game, and the island it is played on.</p>
      <ScenarioPicker onPick={(scenario) => window.location.assign(scenarioUrl(scenario.id, window.location.href))} />
    </div>
  </main>
);

export default StartScreen;
