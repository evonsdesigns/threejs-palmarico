import React from "react";
import { game } from "../logic/game";
import { cheats, type CheatId } from "../logic/rules";
import { useGame } from "./use-game";

/** Stays open so that a cheat can be run again. */
const CheatMenu: React.FC = () => {
  const [citizen, building] = useGame((state) => [state.inspectedCitizen !== null, state.constructionSites.length > 0] as const);
  return (
    <section className="hud-cheats" aria-label="Cheats">
      {(Object.entries(cheats) as [CheatId, string][]).map(([id, effect]) => (
        <button key={id} type="button" disabled={id === "farewell" && !citizen || id === "finish" && !building} onClick={() => {
          const error = game.cheat(id);
          if (error) game.notify(error);
        }}>{effect}</button>
      ))}
    </section>
  );
};

export default CheatMenu;
