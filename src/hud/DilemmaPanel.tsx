import React, { useSyncExternalStore } from "react";
import { game } from "../logic/game";
import { dilemmas, outcomeText } from "../logic/dilemmas";
import GameScene from "../scene/GameScene";
import "./dilemma-panel.css";

/** A letter with two answers. The island carries on while it waits. */
const DilemmaPanel: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const { dilemma } = state;
  if (!dilemma || state.gameOver) return null;
  const { text, outcomes } = dilemmas[dilemma.kind];
  const place = state.placed.find((building) => building.id === dilemma.buildingId);
  return (
    <section className="dilemma" role="dialog" aria-label="A letter for El Presidente">
      <p>{text}{place && <> <button type="button" className="dilemma__place" onClick={() => GameScene.instance.moveCameraTo(place.x, place.z)}>See it</button></>}</p>
      <div className="dilemma__answers">
        {outcomes(state.population).map((outcome, index) => <button key={outcome.label} type="button" disabled={state.money < -(outcome.money ?? 0) && (outcome.money ?? 0) < 0}
          onClick={() => { const error = game.answerDilemma(index as 0 | 1); if (error) game.notify(error); }}>
          <strong>{outcome.label}</strong><span>{outcomeText(outcome)}</span>
        </button>)}
      </div>
    </section>
  );
};

export default DilemmaPanel;
