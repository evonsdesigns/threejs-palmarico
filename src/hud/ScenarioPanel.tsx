import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { game } from "../logic/game";
import { scenarioStatus, type ScenarioDefinition } from "../logic/scenarios";
import "./scenario-panel.css";

/** Objectives for the running scenario, with progress; open games and goal-less scenarios show nothing. */
const ScenarioPanel: React.FC<{ scenario: ScenarioDefinition }> = ({ scenario }) => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const status = scenarioStatus(scenario, state);
  const announced = useRef<string>("playing");
  useEffect(() => {
    if (status === announced.current) return;
    announced.current = status;
    if (status === "won") game.notify(`Scenario complete: ${scenario.name}! You may keep ruling as long as you like.`);
    else if (status === "missed") game.notify(`The ${scenario.deadlineYear} deadline has passed with goals unmet. You may keep playing.`);
  }, [status, scenario]);
  if (!scenario.objectives.length) return null;
  return (
    <section className="scenario-panel" aria-label="Scenario objectives">
      <strong>{scenario.name}</strong>
      <ul>
        {scenario.objectives.map((objective) => {
          const progress = objective.progress(state);
          return (
            <li key={objective.id} className={progress.done ? "is-done" : ""}>
              <span aria-hidden="true">{progress.done ? "✔" : "○"}</span> {objective.text}
              <small>{progress.value}</small>
            </li>
          );
        })}
      </ul>
      <small>{status === "won" ? "Scenario complete!" : status === "missed" ? `Deadline ${scenario.deadlineYear} passed` : scenario.deadlineYear ? `Deadline: ${scenario.deadlineYear}` : ""}</small>
    </section>
  );
};

export default ScenarioPanel;
