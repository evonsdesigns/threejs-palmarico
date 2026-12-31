import React, { useSyncExternalStore } from "react";
import { game, gameSpeeds, type GameSnapshot } from "../../logic/game";
import type { AlmanacPage } from "../Almanac";
import CloseUpWindow from "./CloseUpWindow";
import MusicPlayer from "./MusicPlayer";
import "./stats-panel.css";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const money = (value: number) => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString()}`;

const StatsPanel: React.FC<{ onGameMenu: () => void; onAlmanac: (page: AlmanacPage) => void }> = ({ onGameMenu, onAlmanac }) => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const readouts: { label: string; value: string; page: AlmanacPage }[] = [
    { label: "Treasury", value: money(state.money), page: "economics" },
    { label: "Date", value: `${months[state.month - 1]} ${state.year}`, page: "overview" },
    { label: "Slush Fund", value: money(state.slushFund), page: "overview" },
    { label: "Population", value: state.population.toLocaleString(), page: "lists" },
  ];

  return (
    <section className="island-stats" aria-label="Island statistics">
      <div className="island-stats__crest-area">
        <CloseUpWindow />
        <div className="island-stats__speed" role="group" aria-label="Game speed" title={`Game speed: ${state.speed}×`}>
          {gameSpeeds.map((speed) => (
            <button type="button" key={speed} aria-label={`Set game speed to ${speed}x`} aria-pressed={state.speed === speed} onClick={() => game.setSpeed(speed)}>
              <span className={state.speed >= speed ? "is-active" : ""} style={{ height: `${speed * 20}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="island-stats__readouts">
        {readouts.map((item) => (
          <button type="button" className="island-stats__readout island-stats__readout--button" key={item.label}
            title={`${item.label}: ${item.value}`} aria-label={`${item.label}: ${item.value}. Open the almanac`} onClick={() => onAlmanac(item.page)}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </button>
        ))}
      </div>
      <div className="island-stats__footer">
        <span title="Food supply / population">Food {state.food}/{state.population}</span>
        <button type="button" className="island-stats__star" title={approvalTitle(state)} onClick={() => onAlmanac("happiness")}>★ {state.averageRespect ?? state.approval}%</button>
        <MusicPlayer />
        <button type="button" onClick={onGameMenu} aria-label="Game menu" title="Save / load island">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 2h10M1 6h10M1 10h10" stroke="currentColor" strokeWidth="2" /></svg>
        </button>
        <button type="button" onClick={() => game.togglePause()} aria-label={state.paused ? "Resume simulation" : "Pause simulation"}>
          {state.paused ? "▶" : "❚❚"}
        </button>
      </div>
    </section>
  );
};

export default StatsPanel;

const neglectLabels = { health: "health care", religion: "religion", entertainment: "entertainment" } as const;

/** The star's tooltip: what it measures and which missing services are costing approval. */
function approvalTitle(state: GameSnapshot) {
  const lost = (Object.keys(neglectLabels) as (keyof typeof neglectLabels)[])
    .filter((need) => (state.neglect?.[need] ?? 0) >= 0.5)
    .map((need) => `${neglectLabels[need]} −${Math.round(state.neglect[need])}`);
  const neglect = lost.length ? ` Not enough provided: ${lost.join(", ")}.` : "";
  return state.averageRespect === null
    ? `Approval.${neglect}`
    : `Average respect of adult citizens (government approval ${state.approval}%), taken each month; unmet needs lower it.${neglect}`;
}
