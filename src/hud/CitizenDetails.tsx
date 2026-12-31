import React, { useSyncExternalStore } from "react";
import { buildings, game, planCitizen } from "../logic/game";
import { citizenStatus, citizenOrderStatusLabels } from "../logic/citizens";
import { citizenNeedIds, citizenNeedLabels } from "../logic/citizen-needs";
import { currentMonthIndex, edictDefinitions } from "../logic/edicts";
import GameScene from "../scene/GameScene";
import { citizenAge } from "../logic/citizen-profiles";
import { citizenWage, commutePenalty, commuteTiles, jobTier } from "../logic/employment";
import { childrenOf, citizenLifeStage, householdKeys, lifeStageLabels } from "../logic/households";
import { citizenThoughts } from "../logic/thoughts";
import { citizenBeliefs, factionName, membershipThreshold, personalPolitics, strengthLabel, voterLean } from "../logic/politics";
import { factionIds } from "../logic/island";
import { happinessLabels } from "../logic/happiness";
import EditableName from "./EditableName";
import "./building-details.css";
import "./place-names.css";

const CitizenDetails: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const following = useSyncExternalStore(GameScene.instance.onFollow, () => GameScene.instance.following);
  const id = state.inspectedCitizen;
  if (id === null) return null;
  const status = citizenStatus(state, id);
  if (!status) throw new Error("Cannot display a citizen who has left the island.");
  const index = state.citizenIds.indexOf(id);
  const plan = planCitizen(state, id);
  const home = plan.home;
  const work = plan.work;
  const school = plan.school ?? null;
  const service = plan.service;
  const prisoner = status.prisoner;
  const profile = state.citizenProfiles[id];
  const tier = work === null ? null : jobTier(profile, state.placed[work].type);
  const order = status.order;
  const buildingName = (buildingIndex: number) => buildings.find((entry) => entry.id === state.placed[buildingIndex].type)!.name;
  const viewBuilding = (buildingIndex: number) => {
    const building = state.placed[buildingIndex];
    game.inspectBuilding(buildingIndex);
    GameScene.instance.moveCameraTo(building.x, building.z);
  };
  const stage = citizenLifeStage(state, id);
  const families = state.lifeMode === "families";
  const living = new Set(state.citizenIds);
  const person = (citizenId: number) => living.has(citizenId)
    ? <button key={citizenId} type="button" onClick={() => game.inspectCitizen(citizenId)}>{state.citizenProfiles[citizenId].name}</button>
    : <span key={citizenId}>#{citizenId} (deceased or departed)</span>;
  const list = (ids: number[]) => ids.flatMap((citizenId, position) => position ? [", ", person(citizenId)] : [person(citizenId)]);
  const keys = families ? householdKeys(state) : null;
  const household = keys ? state.citizenIds.filter((other) => other !== id && keys.get(other) === keys.get(id)) : [];
  const children = families ? childrenOf(state, id) : [];
  const browse = (direction: number) => {
    game.inspectCitizen(state.citizenIds[(index + direction + state.population) % state.population]);
  };

  return (
    <section className="building-details citizen-details" aria-label="Citizen details">
      <header>
        <strong title={`Citizen #${id}`}>Citizen #{id}</strong>
        <button type="button" aria-label="Close citizen details" onClick={() => game.inspectCitizen(null)}>×</button>
      </header>
      <div className="inspection-body">
        <div className="inspection-column">
          <p><EditableName key={`${id}:${profile.name}`} name={profile.name} label="Citizen name" onRename={(name) => {
            const error = game.renameCitizen(id, name);
            if (error) game.notify(error);
          }} /> · Age {citizenAge(profile, currentMonthIndex(state))}{families ? ` (${lifeStageLabels[stage]})` : ""} · Born in {profile.birthplace}</p>
          {families && <div className="citizen-details__family" aria-label="Family">
            <p>Spouse: {profile.spouseId === undefined ? "Unmarried" : person(profile.spouseId)}</p>
            {profile.parentIds?.length ? <p>Parents: {list(profile.parentIds)}</p> : null}
            {children.length > 0 && <p>Children: {list(children)}</p>}
            <p>Household: {household.length ? <>lives with {list(household)}</> : "lives alone"}</p>
          </div>}
          <p>Personal cash: ${profile.wealth.toLocaleString()}</p>
          {profile.hunger ? <p className="citizen-details__hunger">Hungry for {profile.hunger} month(s){profile.hunger > 2 ? " — at risk of starving" : ""}.</p> : null}
          {profile.crimes ? <p>Criminal record: caught {profile.crimes} time(s) for robbery.</p> : null}
          <p title="Satisfaction in each part of life this citizen rates, weighted by how much they care about it.">
            Happiness: <b>{status.happiness}%</b> · Cares most about {status.cares.map((category) => happinessLabels[category].toLowerCase()).join(" and ")}
          </p>
          <p title="Political respect for El Presidente: island approval plus personal happiness and temporary effects.">Estimated respect: {status.respect}%</p>
          {status.grievances.length > 0 && <p className="inspection-note citizen-details__grievances" aria-label="Grievances"
            title="Parts of life below half satisfied cost respect, more so the more this citizen cares about them.">
            Disgruntled about: {status.grievances.map((grievance) => `${happinessLabels[grievance.category].toLowerCase()} ${grievance.respect}`).join(" · ")}
          </p>}
          {status.temporaryEffects.length > 0 && <p className="inspection-note" aria-label="Temporary effects">
            Temporary: {status.temporaryEffects.map((effect) => `${effect.label} ${effect.respect >= 0 ? "+" : ""}${effect.respect}${effect.months !== null ? ` (${effect.months} mo left)` : ""}`).join(" · ")}
          </p>}
          <div className="citizen-details__needs" aria-label="Personal needs">
            {citizenNeedIds.map((need) => {
              const value = Math.round(status.needs.levels[need]);
              const visit = status.needs.lastVisits[need];
              return (
                <label key={need} title={visit ? `Last served at ${visit.buildingIndex === null
                  ? `${buildings.find((item) => item.id === visit.buildingType)!.name} (demolished)`
                  : buildingName(visit.buildingIndex)}, ${currentMonthIndex(state) - visit.month} month(s) ago` : "No completed service visit yet"}>
                  <span>{citizenNeedLabels[need]} <b>{value}%</b></span>
                  <meter min={0} max={100} low={30} high={65} optimum={100} value={value} aria-label={citizenNeedLabels[need]}>{value}%</meter>
                </label>
              );
            })}
            {status.housingSatisfaction !== null && <label title="Estimated from the quality of your home; being homeless or in a shack lowers it.">
              <span>Housing satisfaction <b>{status.housingSatisfaction}%</b></span>
              <meter min={0} max={100} low={30} high={65} optimum={100} value={status.housingSatisfaction} aria-label="Housing satisfaction">{status.housingSatisfaction}%</meter>
            </label>}
            {status.jobSatisfaction !== null && <label title={`Estimated from pay relative to education, less ${commutePenalty(commuteTiles(state, id))} for a ${commuteTiles(state, id) ?? 0}-tile walk to work; unemployment lowers satisfaction.`}>
              <span>Job satisfaction <b>{status.jobSatisfaction}%</b>{commutePenalty(commuteTiles(state, id)) > 0 && <> · {commuteTiles(state, id)}-tile commute −{commutePenalty(commuteTiles(state, id))}</>}</span>
              <meter min={0} max={100} low={30} high={65} optimum={100} value={status.jobSatisfaction} aria-label="Job satisfaction">{status.jobSatisfaction}%</meter>
            </label>}
          </div>
          {(() => {
            const thoughts = citizenThoughts(state, id);
            return thoughts.length > 0 && <ul className="citizen-details__thoughts" aria-label="Thoughts">
              {thoughts.map((thought) => <li key={thought.text} className={`citizen-details__thought--${thought.tone}`}>“{thought.text}”</li>)}
            </ul>;
          })()}
          {status.neighborhood && <p title="Estimated from nearby buildings: crime sources minus policing, beauty minus pollution, and security pressure.">
            Neighborhood: crime {status.neighborhood.crime.toFixed(1)} · environment {status.neighborhood.environment >= 0 ? "+" : ""}{status.neighborhood.environment.toFixed(1)} · liberty {status.neighborhood.liberty.toFixed(1)} ({status.neighborhoodAdjustment >= 0 ? "+" : ""}{Math.round(status.neighborhoodAdjustment)} respect)
          </p>}
          <p>Wellbeing: {status.wellbeing}% ({status.wellbeingAdjustment >= 0 ? "+" : ""}{Math.round(status.wellbeingAdjustment)} respect).</p>
          {state.election?.opponentId === id && <p>Opposition candidate in the current election.</p>}
          {personalPolitics(state) && stage !== "child" && (() => {
            const beliefs = citizenBeliefs(state, id);
            const joined = factionIds.filter((faction) => beliefs[faction] >= membershipThreshold).sort((a, b) => beliefs[b] - beliefs[a]);
            const leads = factionIds.filter((faction) => state.factions[faction].leaderId === id);
            const lean = Math.round(voterLean(state, id));
            return <>
              <p title="Beliefs follow this citizen's situation (pay, wealth, schooling, job, birthplace, home) plus a personal disposition.">
                Factions: {joined.length ? joined.map((faction) => `${factionName(faction)} (${strengthLabel(beliefs[faction])})`).join(", ") : "none"}
                {leads.length ? <> · <b>Leader of the {leads.map(factionName).join(" and ")}</b></> : null}
              </p>
              <p title="Personal respect blended with the respect of their factions; 50 or more votes for El Presidente.">Would vote: {lean >= 50 ? "for" : "against"} El Presidente ({lean}).</p>
            </>;
          })()}
        </div>
        <div className="inspection-column">
          <nav className="citizen-details__navigation" aria-label="Browse citizens">
            <button type="button" aria-label="Previous citizen" disabled={state.population < 2} onClick={() => browse(-1)}>Previous</button>
            <button type="button" onClick={() => GameScene.instance.locateCitizen(id)}>Locate</button>
            <button type="button" aria-pressed={following === id} onClick={() => GameScene.instance.follow(following === id ? null : id)}>{following === id ? "Unfollow" : "Follow"}</button>
            <button type="button" aria-label="Next citizen" disabled={state.population < 2} onClick={() => browse(1)}>Next</button>
          </nav>
          <p>Home: {home === null ? "Homeless" : <button type="button" onClick={() => viewBuilding(home)}>{buildingName(home)}</button>}</p>
          <p>Work: {prisoner ? "Unavailable while detained" : stage === "child" ? "Too young to work" : stage === "elder" ? "Retired" : school !== null ? "Unpaid student" : work === null ? "Unemployed" : <button type="button" onClick={() => viewBuilding(work)}>{buildingName(work)}</button>}</p>
          {state.employmentMode === "individual" && <>
            <p>Education: {profile.education === "college" ? "College" : profile.education === "high-school" ? "High school" : "Uneducated"}</p>
            {work !== null && <>
              <p>Wage: ${citizenWage(profile, state.placed[work])}/month{tier ? ` · ${tier.name}` : ""} · {profile.experience[state.placed[work].type] ?? 0} experience months in this profession.</p>
              <p className="inspection-note">{state.workExperienceMode === "attendance"
                ? "Experience comes from completed work shifts, at most once per month. Wages still follow monthly assignment."
                : "Legacy experience accrues each assigned employment month."}</p>
            </>}
          </>}
          {profile.lastWorkedAt !== undefined && <p className="inspection-note">Last completed work shift: {currentMonthIndex(state) - profile.lastWorkedAt} month(s) ago.</p>}
          {school !== null && <p>School: <button type="button" onClick={() => viewBuilding(school)}>{buildingName(school)}</button>. Completed attendance advances learning once per month; students receive no wage or unemployment respect penalty.</p>}
          {(school !== null || profile.learning) && <div className="citizen-details__needs" aria-label="Learning progress">
            {(["highSchool", "college"] as const).filter((course) => school !== null
              && (state.placed[school].type === "high-school" ? course === "highSchool" : course === "college")
              || (profile.learning?.[course] ?? 0) > 0).map((course) => {
              const progress = Math.floor((profile.learning?.[course] ?? 0) * 100);
              return <label key={course}><span>{course === "highSchool" ? "High school" : "College"} learning <b>{progress}%</b></span>
                <meter min={0} max={100} value={progress} aria-label={`${course === "highSchool" ? "High school" : "College"} learning`}>{progress}%</meter></label>;
            })}
            {profile.learning?.lastAttendedAt !== null && profile.learning?.lastAttendedAt !== undefined
              && <p className="inspection-note">Last completed class: {currentMonthIndex(state) - profile.learning.lastAttendedAt} month(s) ago. Progress is retained if enrollment is interrupted.</p>}
          </div>}
          {state.employmentDismissals.filter((entry) => entry.citizenId === id).map((entry) => {
            const index = state.placed.findIndex((building) => building.id === entry.buildingId);
            const name = buildings.find((building) => building.id === entry.buildingType)!.name;
            return <p key={entry.buildingId}>{index < 0 ? `Dismissal history: ${name} (demolished).`
              : <>Cannot reapply at <button type="button" onClick={() => viewBuilding(index)}>{name}</button> for {entry.reapplyAt - currentMonthIndex(state)} more months.</>}</p>;
          })}
          <p>{prisoner ? "Service visits resume after release." : service === null
            ? "No useful service currently available."
            : <>Suggested service: <button type="button" onClick={() => viewBuilding(service)}>{buildingName(service)}</button></>}</p>
          {order && (
            <div role="status">
              <p>{edictDefinitions.find((edict) => edict.id === order.action)!.name} pending: {citizenOrderStatusLabels[order.status]}.</p>
              <p>Dispatched from <button type="button" onClick={() => viewBuilding(order.source)}>{buildingName(order.source)}</button>. ${order.cost} reserved.</p>
              <button type="button" onClick={() => {
                const error = game.cancelCitizenOrder(order.id);
                if (error) game.notify(error);
              }}>Cancel order and refund</button>
            </div>
          )}
          {prisoner && (
            <p role="status">
              Detained at <button type="button" onClick={() => viewBuilding(prisoner.buildingIndex)}>{buildingName(prisoner.buildingIndex)}</button>.
              {" "}{prisoner.releaseAt - currentMonthIndex(state)} months until release.
            </p>
          )}
          {status.bribeMonths > 0 && <p>Bribe: {status.bribeMonths} months of declining respect benefit remain.</p>}
          {status.heretic && <p>Marked as heretic. Excluded from protest and rebel recruitment.</p>}
          {!status.order && !status.prisoner && !status.heretic && !status.bribeMonths && <p>No personal edicts.</p>}
        </div>
      </div>
    </section>
  );
};

export default CitizenDetails;
