import React from "react";
import { scenarios, type ScenarioDefinition } from "../logic/scenarios";
import { mapDefinitions } from "../logic/maps";
import "./scenario-picker.css";

const groups: { mode: ScenarioDefinition["mode"]; title: string; blurb: string }[] = [
  { mode: "scenario", title: "Scenarios", blurb: "Goals to reach, and a ruler who can fall." },
  { mode: "open", title: "Open-ended games", blurb: "No goals and no losing: build and rule at your own pace." },
];

/** Lists every scenario and open game, by map, so one can be chosen. */
const ScenarioPicker: React.FC<{ onPick: (scenario: ScenarioDefinition) => void; disabled?: boolean }> = ({ onPick, disabled }) => (
  <div className="scenario-picker">
    {groups.map((group) => (
      <section key={group.mode} aria-label={group.title}>
        <h3>{group.title}</h3>
        <p className="scenario-picker__blurb">{group.blurb}</p>
        <ul>
          {scenarios.filter((scenario) => scenario.mode === group.mode).map((scenario) => (
            <li key={scenario.id} className="scenario-picker__card">
              <div>
                <strong>{scenario.name}</strong>
                <small>Map: {mapDefinitions[scenario.map].name}</small>
                <p>{scenario.summary}</p>
                {scenario.objectives.length > 0 && <ul className="scenario-picker__goals" aria-label="Objectives">
                  {scenario.objectives.map((objective) => <li key={objective.id}>{objective.text}</li>)}
                </ul>}
              </div>
              <button type="button" disabled={disabled} onClick={() => onPick(scenario)} aria-label={`Play ${scenario.name}`}>Play</button>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

export default ScenarioPicker;
