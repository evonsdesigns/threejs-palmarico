import React, { useSyncExternalStore } from "react";
import { buildings, game } from "../logic/game";
import { currentMonthIndex } from "../logic/edicts";
import { touristClassLabel } from "../logic/tourism";
import GameScene from "../scene/GameScene";
import "./building-details.css";

/** Bottom-panel inspector for one tourist: who they are, where they stay, what they did. */
const TouristDetails: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const id = state.inspectedTourist;
  if (id === null) return null;
  const tourist = state.visitors.find((entry) => entry.id === id);
  if (!tourist) return null;
  const month = currentMonthIndex(state);
  const indexOf = (buildingId: number) => state.placed.findIndex((building) => building.id === buildingId);
  const nameOf = (buildingId: number) => {
    const building = state.placed[indexOf(buildingId)];
    return building ? buildings.find((item) => item.id === building.type)!.name : "Demolished building";
  };
  const view = (buildingId: number) => {
    const index = indexOf(buildingId);
    if (index < 0) return;
    const building = state.placed[index];
    game.inspectBuilding(index);
    GameScene.instance.moveCameraTo(building.x, building.z);
  };
  const guests = state.visitors;
  const position = guests.indexOf(tourist);
  const browse = (direction: number) => game.inspectTourist(guests[(position + direction + guests.length) % guests.length].id);
  const visits = tourist.visits ?? [];
  const mood = tourist.satisfaction >= 70 ? "enjoying the island" : tourist.satisfaction >= 45 ? "having an ordinary holiday" : "disappointed";

  return (
    <section className="building-details citizen-details" aria-label="Tourist details">
      <header>
        <strong title={`Tourist #${tourist.id}`}>Tourist from {tourist.origin}</strong>
        <button type="button" aria-label="Close tourist details" onClick={() => game.inspectTourist(null)}>×</button>
      </header>
      <div className="inspection-body">
        <div className="inspection-column">
          <p><strong>{touristClassLabel(tourist.touristClass, tourist.kind)[0].toUpperCase() + touristClassLabel(tourist.touristClass, tourist.kind).slice(1)}</strong> · arrived by {tourist.gateway === "airport" ? "air" : "sea"} {month - tourist.arrivedAt} month(s) ago</p>
          <p>Leaves {tourist.leavesAt - month <= 0 ? "this month" : `in ${tourist.leavesAt - month} month(s)`}.</p>
          <div className="citizen-details__needs" aria-label="Holiday">
            <label title="Average of their lodging and the attractions they visited; poor stays and nothing affordable to do lower it.">
              <span>Satisfaction <b>{tourist.satisfaction}%</b></span>
              <meter min={0} max={100} low={40} high={70} optimum={100} value={tourist.satisfaction} aria-label="Satisfaction">{tourist.satisfaction}%</meter>
            </label>
          </div>
          <p>Holiday money: ${tourist.budget.toLocaleString()} left · ${tourist.spent.toLocaleString()} spent on the island.</p>
          <p className="inspection-note">This guest is {mood}. How satisfied guests are when they leave shapes the island's reputation (now {Math.round(state.tourismReputation)}/100) and future arrivals.</p>
        </div>
        <div className="inspection-column">
          <nav className="citizen-details__navigation" aria-label="Browse tourists">
            <button type="button" aria-label="Previous tourist" disabled={guests.length < 2} onClick={() => browse(-1)}>Previous</button>
            <button type="button" onClick={() => { const index = indexOf(tourist.lodgingId); if (index >= 0) GameScene.instance.moveCameraTo(state.placed[index].x, state.placed[index].z); }}>Locate</button>
            <button type="button" aria-label="Next tourist" disabled={guests.length < 2} onClick={() => browse(1)}>Next</button>
          </nav>
          <p>Staying at: <button type="button" onClick={() => view(tourist.lodgingId)}>{nameOf(tourist.lodgingId)}</button></p>
          <p>Visited: {visits.length
            ? visits.slice().reverse().map((buildingId, order) => <React.Fragment key={`${buildingId}-${order}`}>{order ? ", " : ""}<button type="button" onClick={() => view(buildingId)}>{nameOf(buildingId)}</button></React.Fragment>)
            : "nothing yet"}</p>
          <p className="inspection-note">{state.visitors.length} tourist(s) on the island. Tourists pay their room each month and up to two attractions they can afford.</p>
        </div>
      </div>
    </section>
  );
};

export default TouristDetails;
