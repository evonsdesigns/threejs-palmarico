import React from "react";
import { game, type GameSnapshot } from "../logic/game";
import { citizenRatingIds, citizenRatingLabels, pleasedAt, ratingColor, ratingSummary, unhappyBelow } from "../logic/citizen-ratings";

const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

/** Info mode: pick a happiness factor to put a colored arrow over every citizen, and see who is least pleased. */
const CitizenRatings: React.FC<{ state: GameSnapshot }> = ({ state }) => {
  const rating = state.citizenRating;
  const summary = rating ? ratingSummary(state, rating) : null;
  return (
    <div className="almanac__section almanac__overlays" aria-label="Citizen ratings">
      <strong>Citizen ratings</strong>
      <div className="almanac__overlay-buttons" role="group" aria-label="Rating shown over citizens">
        <button type="button" aria-pressed={rating === null} onClick={() => game.setCitizenRating(null)}>Off</button>
        {citizenRatingIds.map((id) => <button key={id} type="button" aria-pressed={rating === id}
          onClick={() => game.setCitizenRating(rating === id ? null : id)}>{citizenRatingLabels[id]}</button>)}
      </div>
      {rating && summary && <>
        <div className="almanac__note">
          An arrow over each citizen shows {rating === "happiness" ? "how happy they are overall" : rating === "respect" ? "how much they respect El Presidente" : `how they feel about ${citizenRatingLabels[rating].toLowerCase()}`}: the greener, the more pleased.
          Pause and zoom out to see more of them.
        </div>
        {summary.rated === 0 ? <div className="almanac__note">This does not apply to anyone yet.</div> : <>
          <div className="almanac__rating-summary">
            Average <strong>{summary.average}</strong> ·{" "}
            <span style={{ color: hex(ratingColor(80)) }}>▼</span> {summary.pleased} pleased ({pleasedAt}+) ·{" "}
            <span style={{ color: hex(ratingColor(50)) }}>▼</span> {summary.neutral} middling ·{" "}
            <span style={{ color: hex(ratingColor(15)) }}>▼</span> {summary.unhappy} unhappy (under {unhappyBelow})
            {summary.rated < state.citizenIds.length ? ` · ${state.citizenIds.length - summary.rated} not rated` : ""}
          </div>
          <div className="almanac__note">Least pleased: {summary.lowest.slice(0, 5).map((entry, index) => <React.Fragment key={entry.citizenId}>
            {index > 0 && " · "}
            <button type="button" className="almanac__link" onClick={() => game.inspectCitizen(entry.citizenId)}>
              {state.citizenProfiles[entry.citizenId]?.name ?? `Citizen #${entry.citizenId}`}</button> {entry.value}
          </React.Fragment>)}</div>
        </>}
      </>}
    </div>
  );
};

export default CitizenRatings;
