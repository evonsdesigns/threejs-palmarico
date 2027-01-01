import { namePlace } from "./PlaceNames";
import { commodityLabels } from "../logic/inventory";
import React, { useSyncExternalStore } from "react";
import { buildings, farmCrops, game } from "../logic/game";
import { factionIds, relationLabel } from "../logic/island";
import { buildingEffects } from "../logic/building-effects";
import { currentMonthIndex } from "../logic/edicts";
import { currentWeather, weatherLabels } from "../logic/weather";
import { demandText, superpowerNames } from "../logic/diplomacy";
import { electionDate, electionVote } from "../logic/elections";
import { electionTally, factionName, personalPolitics } from "../logic/politics";
import { supportShift } from "../logic/history";
import { personalTourism } from "../logic/tourism";
import { leaderOptions } from "../logic/leader";
import { ledgerCategories, ledgerLabels, ledgerTotal, type LedgerEntries } from "../logic/ledger";
import { overlayDetails, overlayIds } from "../logic/overlays";
import CitizenRatings from "./CitizenRatings";
import HistoryChart from "./HistoryChart";
import Register from "./Register";
import "./action-hud/build-tiles.css";

/** Support over the recorded months as a small line chart, with the 50% line. */
const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  if (values.length < 2) return null;
  const width = 160;
  const height = 32;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * width},${height - value / 100 * height}`).join(" ");
  return (
    <svg className="almanac__sparkline" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={`Support over ${values.length} months, from ${values[0]}% to ${values.at(-1)}%`}>
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} className="almanac__sparkline-mid" />
      <polyline points={points} />
    </svg>
  );
};
const money = (amount: number) => `${amount < 0 ? "−" : ""}$${Math.abs(Math.round(amount)).toLocaleString()}`;

/** Income and spending by category for this month so far and last month. */
const Treasury: React.FC<{ current: LedgerEntries; last: { entries: LedgerEntries; opening: number; closing: number } | undefined; opening: number; balance: number }> = ({ current, last, opening, balance }) => {
  const rows = ledgerCategories.filter((category) => current[category] || last?.entries[category]);
  return (
    <div className="almanac__section almanac__ledger" aria-label="Treasury ledger">
      <strong>Treasury</strong>
      <table>
        <thead><tr><th scope="col">Category</th><th scope="col">This month</th><th scope="col">Last month</th></tr></thead>
        <tbody>
          <tr><th scope="row">Opening balance</th><td>{money(opening)}</td><td>{last ? money(last.opening) : "—"}</td></tr>
          {rows.map((category) => (
            <tr key={category} className={category === "other" ? "almanac__ledger-warning" : undefined}>
              <th scope="row">{ledgerLabels[category]}</th>
              <td>{current[category] ? money(current[category]!) : "—"}</td>
              <td>{last?.entries[category] ? money(last.entries[category]!) : "—"}</td>
            </tr>
          ))}
          <tr><th scope="row">Net</th><td>{money(ledgerTotal(current))}</td><td>{last ? money(ledgerTotal(last.entries)) : "—"}</td></tr>
          <tr><th scope="row">Closing balance</th><td>{money(balance)} so far</td><td>{last ? money(last.closing) : "—"}</td></tr>
        </tbody>
      </table>
      <div className="almanac__note">Monthly income and costs are booked at month end; purchases, refunds, rent and visits when they happen.</div>
    </div>
  );
};

const labels: Record<string, string> = {
  health: "Health", religion: "Religion", entertainment: "Entertainment", education: "Education",
  crime: "Crime", liberty: "Liberty", environment: "Environment", tourism: "Tourism", military: "Military", media: "Media",
};

const almanacPages = [
  { id: "overview", label: "Overview" }, { id: "happiness", label: "Happiness" }, { id: "lists", label: "Lists" },
  { id: "economics", label: "Economics" }, { id: "politics", label: "Politics" }, { id: "foreign", label: "Foreign" }, { id: "map", label: "Map" },
] as const;
export type AlmanacPage = typeof almanacPages[number]["id"];

const Almanac: React.FC<{ page: AlmanacPage; onPage: (page: AlmanacPage) => void }> = ({ page, onPage }) => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const weather = currentWeather(state, currentMonthIndex(state));
  const powerUsers = state.placed.filter((building) => buildingEffects[building.type].powerDemand
    && !state.modifiers.closedBuildingTypes.includes(building.type)).length;
  const disconnected = state.placed.filter((building, index) => buildingEffects[building.type].powerDemand
    && !state.modifiers.closedBuildingTypes.includes(building.type) && !state.power.coverage[index]).length;
  const blackouts = state.placed.filter((building, index) => buildingEffects[building.type].powerDemand
    && !state.modifiers.closedBuildingTypes.includes(building.type) && state.power.coverage[index] && !state.powered[index]).length;
  return (
    <div className="almanac-book">
      <div className="build-tabs" role="group" aria-label="Almanac pages">
        {almanacPages.map((entry) => <button key={entry.id} type="button" className="build-tab" aria-pressed={page === entry.id} onClick={() => onPage(entry.id)}>{entry.label}</button>)}
      </div>
      <section aria-label="Island almanac" className="almanac" key={page}>
        {page === "overview" && <>
          <div className="almanac__section">
            <strong>Island</strong>
            {weather && <div>{weatherLabels[weather.kind]} until {electionDate(weather.until)}</div>}
            <div>Tourists {state.tourists} · Tourism income ${Math.round(state.tourismIncome)}/mo</div>
            <div>Educated: High school {Math.floor(state.educated.highSchool)}, College {Math.floor(state.educated.college)}{personalPolitics(state) ? "" : ` · Rebels ${state.rebels}`}</div>
            {state.employmentMode === "individual" && <div>Employed: {state.citizenIds.filter((id) => state.citizenWorkplaces[id] !== null).length}/{state.population} · Payroll ${state.buildingPayroll.reduce((sum, amount) => sum + amount, 0)}/mo</div>}
            {state.recruitmentOrders.map((order) => <div key={order.id}>
              Recruit #{order.id}: {order.education === "college" ? "college" : "high-school"} · ${order.cost} paid · {buildings.find((building) => building.id === order.buildingType)!.name}
              {!state.placed.some((building) => building.id === order.buildingId) && " (demolished)"}
              {" · "}{order.arrivesAt > currentMonthIndex(state) ? "due next month" : "waiting for an open-dock arrival"}
            </div>)}
            <div>Election: {state.modifiers.cancelElections ? "suspended by Martial Law"
              : state.election?.phase === "petition" ? "petition awaiting your decision"
              : state.election ? `${electionDate(state.election.votingAt)} · estimated vote ${electionVote(state, state.election.conduct ?? "fair")}%`
              : state.nextElectionAt - currentMonthIndex(state) <= 12 ? "petition expected soon" : electionDate(state.nextElectionAt)}</div>
            {state.lastElectionResult && <div>Last election: {electionDate(state.lastElectionResult.heldAt)} · {state.lastElectionResult.won ? "won" : "lost"} with {state.lastElectionResult.vote}% · {state.lastElectionResult.rigged ? "rigged" : "fair"} ballot</div>}
            {state.tradeDeals.map((deal, index) => <div key={index}>{superpowerNames[deal.power]} trade deal: {deal.good ? `${commodityLabels[deal.good]} +${Math.round((deal.factor - 1) * 100)}%` : `construction −${Math.round((1 - deal.factor) * 100)}%`} until {electionDate(deal.until)}</div>)}
            <div>Jail capacity {state.jailCapacity}</div>
            {(state.housingMode === "market" || state.paidServices) && <div>Citizen spending last month: ${Math.round(state.lastRent).toLocaleString()} rent · ${Math.round(state.lastServiceRevenue).toLocaleString()} service visits</div>}
            {state.economyMode === "inventory" && <div>Stockpiles: {Object.values(state.inventories).reduce((sum, stock) => sum + Object.values(stock).reduce((total, loads) => total + (loads ?? 0), 0), 0).toFixed(1)} loads · last month {state.goodsFlow.harvested.toFixed(1)} harvested, {state.goodsFlow.processed.toFixed(1)} processed, {state.goodsFlow.hauled.toFixed(1)} hauled
              {state.lastTrade && (state.lastTrade.exports || state.lastTrade.imports) ? ` · last month exports $${state.lastTrade.exports.toLocaleString()}, imports $${state.lastTrade.imports.toLocaleString()}` : ""}
              {state.lastFreighter ? ` · last freighter $${state.lastFreighter.revenue.toLocaleString()}` : ""} · next freighter in {Math.max(0, state.nextFreighterAt - currentMonthIndex(state))} month(s){state.placed.some((building) => building.type === "dock" && !building.underConstruction) ? "" : " · build a Dock to export"}</div>}
            <div>Goods: {Object.entries(state.goods).filter(([, values]) => values.produced || values.processed).map(([good, values]) => `${good} ${values.produced.toFixed(1)}/${values.processed.toFixed(1)}`).join(" · ") || "None"}</div>
          </div>
          <HistoryChart history={state.islandHistory} />
          {state.lastMigration && <div className="almanac__section" aria-label="Migration">
            <strong>Migration</strong>
            <div title="How prospective immigrants rate the island (0-100). Below 40 nobody comes; at 80 the open gateways fill.">
              Attractiveness {state.lastMigration.attractiveness.score} · jobs {state.lastMigration.attractiveness.jobs} · wages {state.lastMigration.attractiveness.wages} · housing {state.lastMigration.attractiveness.housing} · wellbeing {state.lastMigration.attractiveness.wellbeing} · approval {state.lastMigration.attractiveness.approval}
            </div>
            <div>Last month: {state.lastMigration.arrivals} arrived, {state.lastMigration.departures} left · gateways can bring up to {state.lastMigration.capacity} a month{state.lastMigration.capacity === 0 ? " (staff a Dock or Airport, or open immigration)" : ""}</div>
          </div>}
          {state.leader && <div className="almanac__section" aria-label="El Presidente">
            <strong>El Presidente</strong>
            {leaderOptions(state.leader).map((option, index) => <div key={index}>
              <b>{index === 0 ? "Background" : index === 1 ? "Rise to power" : index < 2 + state.leader!.traits.length ? "Trait" : "Flaw"}:</b> {option.label} — {option.summary}</div>)}
          </div>}
        </>}
        {page === "happiness" && <>
          <div className="almanac__ratings">
            {Object.entries(state.ratings).map(([key, value]) => (
              <div className="almanac__rating" key={key} title={`${labels[key]}: ${Math.round(value)}`}>
                <span>{labels[key]}</span><div><i style={{ width: `${value}%` }} /></div><strong>{Math.round(value)}</strong>
              </div>
            ))}
          </div>
          <CitizenRatings state={state} />
          {state.housingMode === "market" && <div className="almanac__section" aria-label="Food">
            <strong>Food</strong>
            <div>Last month: {state.foodReport.produced.toFixed(0)} meals produced, {state.foodReport.eaten} eaten, {state.foodReport.stored} stored</div>
            <div>{state.foodReport.unfed} found no food · {state.foodReport.hungry} going hungry{state.foodReport.starved ? ` · ${state.foodReport.starved} died of hunger` : ""}</div>
            <div className="almanac__note">Farms, ranches and wharves stock meals; staffed markets buy from the nearest producers. Meals spoil, so stocks need steady production. Citizens hungry for more than two months may starve, children and elders first.</div>
          </div>}
        </>}
        {page === "lists" && <>
          <Register state={state} />
        </>}
        {page === "economics" && <>
          <Treasury current={state.ledger.entries} last={state.ledgerHistory.at(-1)} opening={state.ledger.opening} balance={state.money} />
          {personalTourism(state) && <div className="almanac__section" aria-label="Tourism">
            <strong>Tourism</strong>
            <div>{state.visitors.length} tourist(s) on the island · reputation {Math.round(state.tourismReputation)}/100</div>
            <div>Last month: {state.tourismFlow.arrivals.length} arrived, {state.tourismFlow.departed} left, {state.tourismFlow.turnedAway} turned away for lack of rooms · ${state.tourismFlow.revenue.toLocaleString()} spent</div>
            <div className="almanac__note">Arrivals come through a staffed Dock (up to 3 a month) or Airport (up to 8), scaled by the tourism rating and reputation. Happy departing guests raise reputation.</div>
          </div>}
          <div className="almanac__section">
            <strong>Electricity</strong>
            <div>Active power plants: {state.placed.filter((building, index) => building.type === "electric-power-plant" && state.buildingOperation[index] > 0).length}</div>
            <div>Generation {state.power.generation.toFixed(1)} MW · Demand {state.power.demand.toFixed(1)} MW · Supplied {state.power.supplied.toFixed(1)} MW</div>
            <div>Supplied facilities: {powerUsers - disconnected - blackouts}/{powerUsers} requiring electricity</div>
            {disconnected > 0 && <div role="status">{disconnected} {disconnected === 1 ? "facility is" : "facilities are"} outside grid coverage. Extend the grid with substations.</div>}
            {blackouts > 0 && <div role="status">{blackouts} {blackouts === 1 ? "facility has" : "facilities have"} rolling blackouts. Add engineers or connected power plants. Supply priority rotates monthly.</div>}
            {state.power.grids.map((grid, index) => <div key={index}>Grid {index + 1}: {grid.generation.toFixed(1)} MW generation / {grid.demand.toFixed(1)} MW demand / {grid.supplied.toFixed(1)} MW supplied</div>)}
          </div>
        </>}
        {page === "politics" && <>
          <div className="almanac__section"><strong>Factions</strong>
            {personalPolitics(state) && (() => {
              const tally = electionTally(state);
              return <div title="Each adult votes for El Presidente when personal respect blended with their factions' respect reaches 50.">If voting were held today: {tally.supporters} of {tally.voters} adults ({tally.support}%) back El Presidente.</div>;
            })()}
            {factionIds.map((id) => {
              const faction = state.factions[id];
              return <div key={id}>{id}: {Math.round(faction.respect)} ({relationLabel(faction.respect)}) · {faction.members !== undefined ? `${faction.members} member(s) · ` : ""}
                {faction.members === 0 ? "no leader"
                  : faction.leaderId !== undefined && state.citizenIds.includes(faction.leaderId)
                  ? <button type="button" className="almanac__link" onClick={() => game.inspectCitizen(faction.leaderId!)}>{faction.leader}</button>
                  : faction.leader}</div>;
            })}
          </div>
          <div className="almanac__section" aria-label="Political history">
            <strong>Political history</strong>
            {state.politicalHistory.length >= 2 ? (() => {
              const shift = supportShift(state.politicalHistory, state.policyLog);
              return <>
                <div>Support <Sparkline values={state.politicalHistory.map((month) => month.support)} /> {state.politicalHistory.at(-1)!.support}%</div>
                {shift && <div>Last 3 months: support {shift.change >= 0 ? "up" : "down"} {Math.abs(shift.change)} point(s)
                  {shift.movers.length ? ` · ${shift.movers.map((mover) => `${factionName(mover.faction)} ${mover.change > 0 ? "+" : ""}${mover.change}`).join(", ")}` : ""}
                  {shift.decisions.length ? ` · after: ${shift.decisions.map((entry) => entry.text).join("; ")}` : ""}</div>}
              </>;
            })() : <div>Trends appear after two months.</div>}
            {state.electionHistory.length > 0 && <div>Elections: {state.electionHistory.slice(-5).map((result) => `${electionDate(result.heldAt)} ${result.won ? "won" : "lost"} ${result.vote}%${result.rigged ? " (rigged)" : ""}`).join(" · ")}</div>}
            {state.policyLog.length > 0 && <div>Recent decisions: {state.policyLog.slice(-5).reverse().map((entry) => `${electionDate(entry.month)} ${entry.text}`).join(" · ")}</div>}
          </div>
          {personalPolitics(state) && <div className="almanac__section" aria-label="Security">
            <strong>Security</strong>
            <div>Rebels in the jungle: {state.rebelBand.length}{state.rebelBand.length ? ` (longest-serving: ${state.rebelBand[0].profile.name})` : ""} · soldiers {Math.round(state.military)} · police {Math.round(state.police)}
              {state.rebelBand.length > state.military ? " · outnumbered: expect raids" : ""}</div>
            {(() => {
              const recent = state.crimeLog.filter((incident) => incident.month >= currentMonthIndex(state) - 1);
              const solved = recent.filter((incident) => incident.solved).length;
              const stolen = recent.filter((incident) => !incident.solved).reduce((sum, incident) => sum + incident.amount, 0);
              return <div title="Robberies happen where neighborhood crime is high; staffed police stations nearby solve cases and recover the money.">
                Street crime last month: {recent.length} robbery(ies), {solved} solved{stolen ? `, $${stolen} stolen` : ""}
              </div>;
            })()}
            <div title="Builds while more than 30% of adults have respect below 30; at 100 a two-month general strike cuts output.">
              Strike pressure {state.unrest.protest}%{state.unrest.strikeUntil !== null && state.unrest.strikeUntil > currentMonthIndex(state) ? ` · general strike for ${state.unrest.strikeUntil - currentMonthIndex(state)} more month(s)` : ""}
            </div>
            <div title="Builds while militarist respect is below 25 with an army of 3 or more; at 100 the army seizes power.">
              Coup risk {state.unrest.coup}%{state.unrest.coup >= 80 ? " · officers are plotting" : state.unrest.coup >= 50 ? " · rumors among officers" : ""}
            </div>
          </div>}
        </>}
        {page === "foreign" && <>
          <div className="almanac__section">
            <strong>Foreign relations</strong>
            <div>U.S. {Math.round(state.superpowers.us)} ({relationLabel(state.superpowers.us)}) · U.S.S.R. {Math.round(state.superpowers.ussr)} ({relationLabel(state.superpowers.ussr)})</div>
            {(["us", "ussr"] as const).map((power) => state.gunboats[power] !== null && <div key={power} className="almanac__ledger-warning">{superpowerNames[power]} gunboats offshore since {electionDate(state.gunboats[power]!)}</div>)}
            {state.demand && <div>{demandText(state.demand)} by {electionDate(state.demand.until)} <button type="button" className="almanac__link" onClick={() => {
              const error = game.refuseDemand();
              if (error) game.notify(error);
            }}>Refuse</button></div>}
          </div>
        </>}
        {page === "map" && <>
          <div className="almanac__section almanac__overlays" aria-label="Map overlay">
            <strong>Map overlay</strong>
            <div className="almanac__overlay-buttons">
              <button type="button" aria-pressed={state.overlay === null} onClick={() => game.setOverlay(null)}>Off</button>
              {overlayIds.map((id) => <button key={id} type="button" aria-pressed={state.overlay === id} onClick={() => game.setOverlay(state.overlay === id ? null : id)}>{overlayDetails[id].label}</button>)}
              <button type="button" title="Names the middle of the view (N)" onClick={namePlace}>Name a place</button>
            </div>
            {state.overlay && <div className="almanac__note">{overlayDetails[state.overlay].legend}</div>}
            {state.overlay === "soil" && <label>Crop <select value={state.farmCrop} onChange={(event) => {
              const crop = farmCrops.find((item) => item === event.target.value);
              if (!crop) throw new Error("Invalid farm crop selection.");
              game.selectFarmCrop(crop);
            }}>
              {farmCrops.map((crop) => <option key={crop} value={crop}>{crop[0].toUpperCase() + crop.slice(1)}</option>)}
            </select></label>}
          </div>
        </>}
      </section>
    </div>
  );
};

export default Almanac;
