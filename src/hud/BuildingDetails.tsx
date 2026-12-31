import { definitionOf, developmentIds, developments, effectOf } from "../logic/building-form";
import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { bankModeDetails, bankModes, buildings, buildingHasProduction, buildingProducedGood, buildingUpkeep, upkeepScale, farmCropProduction, farmCrops, game, maxHaulingBonus, mineResourcePrices, mineResources, planCitizenAssignments, shackCollapseMonths, pubCapacity, pubCharge, pubDressCodes, restaurantCapacity, restaurantCharge, restaurantQuality, restaurantTableSettingDetails, restaurantTableSettings, teamsterWorkModeDetails, teamsterWorkModes, immigrationOptionDetails, immigrationOptions } from "../logic/game";
import { buildingServiceQuality, citizenNeedLabels, citizenServiceCapacity, citizenServiceNeeds, citizenServiceQuality } from "../logic/citizen-needs";
import { buildingOccupants } from "../logic/building-occupants";
import { buildingStatus } from "../logic/building-status";
import { upgradesFor } from "../logic/building-upgrades";
import { policyOf, policySetOf } from "../logic/building-policies";
import { hasWorkConditions, workConditionDetails, workConditionOf, workConditions, type WorkCondition } from "../logic/work-conditions";
import { buildingWage, overseasRecruitmentCost } from "../logic/employment";
import WageCoins from "./WageCoins";
import { currentMonthIndex } from "../logic/edicts";
import { schoolCapacity, schoolCourse } from "../logic/education";
import { constructionCrewLimit, constructionCrews, constructionEta, constructionFraction, constructionPhase, constructionPhaseLabels, constructionQueue, constructionRefund } from "../logic/construction";
import { citizenLifeStage } from "../logic/households";
import { amenityQuality, buildingRent, defaultRents, homeQuality, housingQuality, maintenanceDetails, maintenanceModes, maxRent } from "../logic/housing";
import { neighborhoodOf } from "../logic/neighborhood";
import { harvestModeDetails, harvestModeOf, harvestModes, herdCapacity, siteYield, treesPerLoad, type HarvestMode } from "../logic/resources";
import { attractionFee, attractionTypes, lodgingSurroundings, personalTourism, touristClassLabel } from "../logic/tourism";
import { chargesForVisits, defaultServicePrices, maxServicePrice, servicePrice } from "../logic/services";
import { airCargoGoods, airCargoLoads, airFreightFee, commodityLabels, exportPrice, harvestedGood, importMarkup, isFactory, storageLimit, teamsterJobs, teamsterLoads, total, type Commodity } from "../logic/inventory";
import { isPantry, pantryLimit } from "../logic/food";
import CitizenSilhouette from "./CitizenSilhouette";
import "./building-details.css";

const BuildingDetails: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const occupancy = useSyncExternalStore(buildingOccupants.subscribe, buildingOccupants.getSnapshot);
  const [demolitionId, setDemolitionId] = useState<number | null>(null);
  const [dismissalId, setDismissalId] = useState<number | null>(null);
  const [recruitmentQuote, setRecruitmentQuote] = useState<{ buildingId: number; cost: number } | null>(null);
  const [upgradeQuote, setUpgradeQuote] = useState<{ buildingId: number; cost: number } | null>(null);
  useEffect(() => { setDemolitionId(null); setDismissalId(null); setRecruitmentQuote(null); setUpgradeQuote(null); }, [state.inspectedBuilding]);
  const assignments = useMemo(() => {
    const plans = planCitizenAssignments(state);
    return new Map(state.citizenIds.map((id, citizen) => [id, plans[citizen]]));
  }, [state.placed, state.citizenIds, state.prisoners, state.citizenWorkplaces, state.employmentMode, state.citizenSchools, state.schoolingMode, state.constructionSites]);
  const index = state.inspectedBuilding;
  if (index === null) return null;
  const building = state.placed[index];
  const definition = definitionOf(building);
  const effect = effectOf(building);
  const policies = policySetOf(building);
  const producedGood = buildingProducedGood(building);
  const educationName = effect.education === "high-school" ? "High school" : effect.education === "college" ? "College" : "None";
  const recruitment = effect.education ? {
    cost: overseasRecruitmentCost(effect.education, state.overseasHires),
    reason: game.recruitmentUnavailableReason(building.id),
  } : null;
  const operation = state.buildingOperation[index];
  const closed = state.modifiers.closedBuildingTypes.includes(building.type);
  const gridIndex = state.power.buildingGrid[index];
  const grid = gridIndex === null ? null : state.power.grids[gridIndex];
  const blackout = state.power.coverage[index] && !state.powered[index];
  const staffing = state.buildingStaffing[index];
  const services = citizenServiceNeeds(building);
  const staff = state.citizenIds.filter((id) => assignments.get(id)?.work === index);
  const workerLimit = building.workerLimit ?? definition.jobs;
  const people = occupancy.buildingIndex === index ? occupancy.people.filter((person) => assignments.has(person.citizenId)) : [];
  const guests = people.filter((person) => person.role === "guest");
  const residents = people.filter((person) => person.role === "resident");
  const presentStaff = new Set(people.filter((person) => person.role === "staff" && assignments.get(person.citizenId)?.work === index).map((person) => person.citizenId));
  const tourists = state.touristGuests[index] ?? [];
  const showGuests = services.length > 0 || effect.beds !== undefined || effect.attraction !== undefined;
  const course = schoolCourse(building.type);
  const students = state.citizenIds.filter((id) => assignments.get(id)?.school === index);
  const presentStudents = new Set(people.filter((person) => person.role === "student").map((person) => person.citizenId));
  const citizen = (id: number, status: string, staffMember = false) => {
    const plan = assignments.get(id);
    if (!plan) throw new Error("Cannot display an occupant who has left the island.");
    const work = plan.work;
    return (
      <button key={id} type="button" className={`inspection-person${status.startsWith("Away") ? " inspection-person--away" : ""}`}
        title={`${state.citizenProfiles[id].name} · Citizen #${id} · ${status}${staffMember && state.employmentMode === "individual" ? " · Shift-click to dismiss" : ""}`} aria-label={`Inspect citizen #${id} · ${status}`}
        onClick={(event) => {
          if (event.shiftKey && staffMember && state.employmentMode === "individual") { setDemolitionId(null); setRecruitmentQuote(null); setDismissalId(id); }
          else game.inspectCitizen(id);
        }}>
        <CitizenSilhouette citizenId={id} profession={work === null ? undefined : state.placed[work].type} stage={citizenLifeStage(state, id)} />
        <span>#{id}</span>
      </button>
    );
  };
  const site = state.constructionSites.find((entry) => entry.buildingId === building.id);
  const crews = site || building.type === "construction-office" ? constructionCrews(state) : null;
  const officeSites = building.type === "construction-office" && crews
    ? constructionQueue(state.constructionSites).filter((entry) => staff.some((id) => crews.assignments.get(id) === entry.buildingId)) : [];
  const siteName = (buildingId: number) => {
    const target = state.placed.find((item) => item.id === buildingId);
    return target ? buildings.find((item) => item.id === target.type)!.name : "Missing site";
  };
  const status = buildingStatus(state, index);
  const demolitionReason = game.demolitionUnavailableReason(building.id);

  return (
    <section className="building-details" aria-label="Building details">
      <header>
        <strong title={definition.name}>{definition.name}</strong>
        <span className={`inspection-status inspection-status--${status.tone}`} title={status.issues.map((issue) => issue.detail).join(" ")}>{status.label}</span>
        <button type="button" aria-label="Close building details" onClick={() => game.inspectBuilding(null)}>×</button>
      </header>
      <div className="inspection-body">
        <div className="inspection-column">
          <p className="inspection-description">{building.ally
            ? `An allied ${building.ally === "us" ? "U.S." : "Soviet"} base staffed by 15 foreign soldiers. It counts toward your military and pays rent through the alliance, protects against invasion by the rival power, angers nationalists and cools relations with the rival each month. It cannot be demolished.`
            : definition.description}</p>
          {status.issues.length > 0 && <ul className="inspection-issues" aria-label="Why it is not fully working">
            {status.issues.map((issue) => <li key={issue.label} className={`inspection-issue inspection-issue--${issue.tone}`}>
              <strong>{issue.label}.</strong> {issue.detail}{issue.fix && <> <em>{issue.fix}</em></>}
            </li>)}
          </ul>}
          {building.type === "colonial-fort" && !building.development && <section className="inspection-upgrades" aria-label="Develop the fort">
            <h3 className="inspection-people-heading">Turn it into one of</h3>
            {developmentIds.map((id) => {
              const { name, summary } = developments[id];
              const cost = Math.ceil(developments[id].cost * state.modifiers.costMultiplier);
              return <div key={id} className="inspection-upgrade">
                <span><b>{name}</b> {summary}</span>
                <button type="button" disabled={state.money < cost} onClick={() => {
                  const error = game.developFort(building.id, id);
                  if (error) game.notify(error);
                }}>${cost.toLocaleString()}</button>
              </div>;
            })}
          </section>}
          {site && crews && (() => {
            const fraction = constructionFraction(site);
            const phase = constructionPhase(site);
            const laborers = crews.laborers.get(site.buildingId) ?? 0;
            const working = crews.onSite.get(site.buildingId) ?? 0;
            const eta = constructionEta(site, crews.rates.get(site.buildingId) ?? 0, crews.baseRates.get(site.buildingId) ?? 0);
            const position = constructionQueue(state.constructionSites).findIndex((entry) => entry.buildingId === site.buildingId) + 1;
            return (
              <section className="inspection-construction" aria-label={site.demolition ? "Demolition progress" : "Construction progress"}>
                <h3 className="inspection-people-heading">{site.demolition ? "Demolition" : "Construction"} <span>{Math.floor(fraction * 100)}% · {site.demolition ? "Taking down" : constructionPhaseLabels[phase]}</span></h3>
                <div className="inspection-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(fraction * 100)}>
                  <span style={{ width: `${fraction * 100}%` }} />
                </div>
                <dl className="inspection-metrics">
                  <div><dt>Queue position</dt><dd>{position} of {state.constructionSites.length}{site.priority ? " (priority)" : ""}</dd></div>
                  <div><dt>Crew</dt><dd>{crews.palaceCrewSite === site.buildingId ? `Palace crew (${laborers})` : `${laborers} / ${constructionCrewLimit} laborers`}</dd></div>
                  <div><dt>On site now</dt><dd>{working} of {laborers}</dd></div>
                  <div><dt>Estimated time</dt><dd>{site.wait ? "Not started" : laborers === 0 ? "Waiting for laborers" : eta === null ? "Paused until the crew arrives" : eta < 1 ? "Under a month" : `${Math.ceil(eta)} month(s)`}</dd></div>
                  <div><dt>Points</dt><dd>{Math.floor(site.progress)} / {site.clearing + site.preparation + site.structure}</dd></div>
                </dl>
                <label className="inspection-checkbox">
                  <input type="checkbox" checked={site.priority} onChange={(event) => {
                    const error = game.setConstructionPriority(site.buildingId, event.target.checked);
                    if (error) game.notify(error);
                  }} /> High priority
                </label>
              </section>
            );
          })()}
          <dl className="inspection-metrics">
            <div><dt>Gross / month</dt><dd>${Math.round((state.buildingIncome[index] ?? 0) - (state.economyMode === "inventory" ? state.buildingExportIncome[index] ?? 0 : 0)
              - (state.paidServices ? state.buildingServiceEstimate[index] ?? 0 : 0)).toLocaleString()}</dd></div>
            {state.paidServices && chargesForVisits(building.type) && <div title="Paid by citizens for completed visits this month."><dt>Visit receipts this month</dt><dd>${(state.serviceReceipts[building.id] ?? 0).toLocaleString()}</dd></div>}
            {state.economyMode === "inventory" && (state.buildingExportIncome[index] ?? 0) > 0 && <div title="Paid only when a freighter buys the goods at the Dock."><dt>Export value / month</dt><dd>${Math.round(state.buildingExportIncome[index]).toLocaleString()}</dd></div>}
            <div><dt>Upkeep / month</dt><dd>${buildingUpkeep(building, upkeepScale(state)).toLocaleString()}</dd></div>
            {state.employmentMode === "individual" && definition.jobs > 0 && <div><dt>Payroll / month</dt><dd>${state.buildingPayroll[index]}</dd></div>}
            {buildingHasProduction(building) && <div title="Operational staffing with an estimated profession-specific worker-skill bonus. Factory processing also needs available inputs."><dt>Production efficiency</dt><dd>{Math.round(state.buildingProductivity[index] * 100)}%</dd></div>}
            {definition.housing > 0 && <div><dt>Housing capacity</dt><dd>{definition.housing}</dd></div>}
            {state.housingMode === "market" && housingQuality[building.type] !== undefined && <>
              <div title="Estimated base quality plus maintenance and amenities; residents' housing satisfaction follows it."><dt>Housing quality</dt><dd>{homeQuality(building)}</dd></div>
              <div><dt>Rent / household</dt><dd>${buildingRent(building)}</dd></div>
            </>}
            {services.length > 0 ? (
              <>
                <div title="Visitors inside now. There is no queue: when every seat is taken, arrivals go to another service."><dt>Guests / seats</dt><dd>{guests.length} / {citizenServiceCapacity(state, index)}</dd></div>
                <div><dt>Visits this month</dt><dd>{state.citizenServiceUsage[index] ?? 0}</dd></div>
                {services.map((need) => <div key={need} title={state.employmentMode === "individual" ? "Includes an estimated quality bonus from assigned workers' experience in this profession." : undefined}><dt>{citizenNeedLabels[need]} quality</dt><dd>{citizenServiceQuality(state, index, need)}</dd></div>)}
              </>
            ) : effect.capacity !== undefined && (
              <div><dt>Service capacity</dt><dd>{Math.floor(effect.capacity * operation)}</dd></div>
            )}
            {!services.length && effect.quality !== undefined && <div title={state.employmentMode === "individual" ? "Includes an estimated quality bonus from assigned workers' experience in this profession." : undefined}><dt>Service quality</dt><dd>{buildingServiceQuality(state, index)}</dd></div>}
            {state.housingMode === "market" && isPantry(building) && !building.underConstruction && <div title="Meals stored here. Producers keep up to 40 and markets up to 80; a fifth spoils each month, and every meal eaten takes one.">
              <dt>Food stored</dt><dd>{Math.floor(state.foodStocks[building.id] ?? 0)} / {pantryLimit(building)} meals</dd></div>}
            {effect.beds !== undefined && <div title="What guests make of the area: beauty against slums, smoke and crowding"><dt>Surroundings</dt><dd>{lodgingSurroundings(state, index) > 0 ? "+" : ""}{lodgingSurroundings(state, index)}</dd></div>}
            {effect.beds !== undefined && <div><dt>Tourist guests / beds</dt><dd>{state.buildingTourists[index] ?? 0} / {Math.floor(effect.beds * operation)}</dd></div>}
          </dl>
          {!building.underConstruction && buildingHasProduction(building) && state.employmentMode === "individual"
            && <p className="inspection-note">Worker skill: +{state.buildingSkill[index]}% (estimated, maximum +15%). Long commutes slow skill growth; monthly output is still assignment-based.{effect.consumes && " Factory processing is limited by available inputs."}</p>}
          {!services.length && effect.quality !== undefined && state.employmentMode === "individual"
            && <p className="inspection-note">Quality includes estimated staff skill. Tourist movement, satisfaction and spending are not yet driven by this rating.</p>}
          {state.economyMode === "inventory" && !building.underConstruction && (building.type === "dock" || building.type === "airport" || isFactory(building.type) || harvestedGood(building)) && (() => {
            const stock = state.inventories[building.id] ?? {};
            const goods = Object.entries(stock) as [Commodity, number][];
            const inbound = Object.entries(state.inbound[building.id] ?? {}) as [Commodity, number][];
            const gateway = building.type === "dock" || building.type === "airport";
            const full = state.goodsFlow.fullStorage.includes(building.id);
            return (
              <section className="inspection-construction" aria-label="Stockpile">
                <h3 className="inspection-people-heading">{gateway ? "Export stock" : "Stockpile"} <span>{total(stock).toFixed(1)} / {storageLimit(building.type)} loads</span></h3>
                <div className="inspection-progress" role="progressbar" aria-valuemin={0} aria-valuemax={storageLimit(building.type)} aria-valuenow={Math.round(total(stock))}>
                  <span style={{ width: `${Math.min(100, total(stock) / storageLimit(building.type) * 100)}%` }} />
                </div>
                {goods.length ? <dl className="inspection-metrics">
                  {goods.map(([good, loads]) => <div key={good}><dt>{commodityLabels[good]}</dt><dd>{loads.toFixed(1)} · ${Math.round(exportPrice(good, state.modifiers))}/load</dd></div>)}
                </dl> : <p className="inspection-note">Empty.</p>}
                {full && <p className="inspection-note" role="status">Storage full: production paused. Teamsters or a Dock with room are needed to move goods.</p>}
                {gateway && inbound.length > 0 && <p>Imports waiting for teamsters: {inbound.map(([good, loads]) => `${loads.toFixed(1)} ${commodityLabels[good].toLowerCase()}`).join(", ")}.</p>}
                {building.type === "airport" ? <p className="inspection-note">Monthly air cargo flies out up to {Math.round(airCargoLoads * operation)} loads of {[...airCargoGoods].map((good) => commodityLabels[good].toLowerCase()).join(", ")} ({Math.round(airFreightFee * 100)}% freight fee) and flies in imported gold for factories set to import. Bulk goods still go by Dock freighter.</p>
                  : building.type === "dock" ? <p className="inspection-note">Freighters call every 3 months (next in {Math.max(0, state.nextFreighterAt - currentMonthIndex(state))} month(s)) and buy what dockworkers can load: up to {Math.round(24 * operation)} loads at current staffing.
                  {state.lastFreighter ? ` Last call sold $${state.lastFreighter.revenue.toLocaleString()} of goods.` : ""} Freighters also deliver inputs ordered by factories set to import.</p>
                  : <p className="inspection-note">{isFactory(building.type) ? "Processes stocked inputs; finished goods are hauled to factories or the Dock." : "Harvests into this stockpile; food crops feed islanders first and only the surplus is stocked."} Each producer carries 1 load a month itself; Teamster's Offices carry more. Storage, rates and prices are estimates.</p>}
              </section>
            );
          })()}
          {state.economyMode === "inventory" && isFactory(building.type) && <label className="inspection-checkbox" title={`Bought at ${Math.round((importMarkup - 1) * 100)}% above export price when the factory runs short.`}>
            <input type="checkbox" checked={Boolean(building.importInputs)} onChange={(event) => {
              const error = game.setBuildingImportInputs(building.id, event.target.checked);
              if (error) game.notify(error);
            }} /> Import missing inputs (+{Math.round((importMarkup - 1) * 100)}%)
          </label>}
          {state.housingMode === "market" && housingQuality[building.type] !== undefined && building.type !== "shack" && <>
            <label>Monthly rent per household
              <select value={buildingRent(building)} onChange={(event) => {
                const error = game.setBuildingRent(building.id, Number(event.target.value));
                if (error) game.notify(error);
              }}>
                {Array.from({ length: maxRent + 1 }, (_, rent) => <option key={rent} value={rent}>${rent}{rent === defaultRents[building.type] ? " (default)" : ""}</option>)}
              </select>
            </label>
            <p className="inspection-note">Households pay rent from their wages and savings; one that cannot afford it (an estimated 30% of wages plus a twelfth of savings) moves to cheaper housing or a shack. Higher rent earns more but may empty the building.</p>
          </>}
          {state.housingMode === "market" && housingQuality[building.type] !== undefined && building.type !== "shack" && (() => {
            const cost = game.amenityCost(building.id) ?? 0;
            return <>
              <label>Maintenance
                <select value={building.maintenance ?? "normal"} onChange={(event) => {
                  const mode = maintenanceModes.find((item) => item === event.target.value);
                  if (!mode) throw new Error("Invalid maintenance level.");
                  const error = game.setHomeMaintenance(building.id, mode);
                  if (error) game.notify(error);
                }}>
                  {maintenanceModes.map((mode) => <option key={mode} value={mode}>{maintenanceDetails[mode].name} (quality {maintenanceDetails[mode].quality >= 0 ? "+" : ""}{maintenanceDetails[mode].quality}, upkeep ×{maintenanceDetails[mode].upkeep})</option>)}
                </select>
              </label>
              {building.underConstruction ? null : building.amenities ? <p className="inspection-note">Modern amenities installed (+{amenityQuality} quality, upkeep ×1.25).</p>
                : upgradeQuote?.buildingId === building.id ? <div role="status">
                  <p>Install modern amenities for ${upgradeQuote.cost.toLocaleString()}? Quality +{amenityQuality}; upkeep rises 25%. Not refundable.</p>
                  <button type="button" onClick={() => {
                    const error = game.upgradeHomeAmenities(building.id, upgradeQuote.cost);
                    setUpgradeQuote(null);
                    if (error) game.notify(error);
                  }}>Confirm upgrade</button>
                  <button type="button" onClick={() => setUpgradeQuote(null)}>Cancel upgrade</button>
                </div>
                : <button type="button" disabled={state.money < cost} title={state.money < cost ? `Costs $${cost.toLocaleString()}` : "One-time upgrade"}
                  onClick={() => setUpgradeQuote({ buildingId: building.id, cost })}>Install modern amenities · ${cost.toLocaleString()}</button>}
            </>;
          })()}
          {state.housingMode === "market" && housingQuality[building.type] !== undefined && !building.underConstruction && (() => {
            const area = neighborhoodOf(state, index);
            return <dl className="inspection-metrics" title="What living here feels like; estimated from nearby buildings within about ten tiles.">
              <div><dt>Neighborhood crime</dt><dd>{area.crime.toFixed(1)}</dd></div>
              <div><dt>Beauty − pollution</dt><dd>{area.environment >= 0 ? "+" : ""}{area.environment.toFixed(1)}</dd></div>
              <div><dt>Local liberty</dt><dd>{area.liberty.toFixed(1)}</dd></div>
            </dl>;
          })()}
          {state.paidServices && chargesForVisits(building.type) && <>
            <label>Price per visit
              <select value={servicePrice(state, building)} onChange={(event) => {
                const error = game.setServicePrice(building.id, Number(event.target.value));
                if (error) game.notify(error);
              }}>
                {Array.from({ length: maxServicePrice + 1 }, (_, price) => <option key={price} value={price}>${price}{price === defaultServicePrices[building.type] ? " (default)" : ""}</option>)}
              </select>
            </label>
            <p className="inspection-note">Citizens pay this from their own cash for each completed visit; those who cannot afford it go elsewhere or stay home. Receipts replace the old monthly visitor estimate. Prices are estimates.</p>
          </>}
          {state.housingMode === "market" && building.type === "shack" && <p className="inspection-note">Shacks are free but poor (quality {housingQuality.shack}). Residents build them when they cannot afford any home with room.</p>}
          {building.type === "shack" && building.vacantSince !== undefined && <p role="status">Abandoned: it falls into rubble in {Math.max(1, building.vacantSince + shackCollapseMonths - currentMonthIndex(state))} month(s) unless someone moves back in.</p>}
          {building.type === "rubble" && <p className="inspection-note">Nobody can live here. Demolish the rubble to clear the lot for free; until then it spoils the view nearby.</p>}
          {effect.beauty !== undefined && <p>Beauty: {effect.beauty > 0 ? "+" : ""}{effect.beauty}</p>}
          {effect.pollution !== undefined && <p>Pollution: {effect.pollution}</p>}
          {(producedGood || effect.consumes) && <p>Goods: {producedGood ? `produces ${producedGood}` : ""}{effect.consumes?.length ? ` uses ${effect.consumes.join(", ")}` : ""}. Island production — {Object.entries(state.goods).filter(([, values]) => values.produced || values.processed).map(([good, values]) => `${good}: ${values.produced.toFixed(1)} produced, ${values.processed.toFixed(1)} processed`).join("; ") || "none"}</p>}
          {upgradesFor(building.type).length > 0 && !building.underConstruction && <section className="inspection-upgrades" aria-label="Upgrades">
            <h3 className="inspection-people-heading">Upgrades</h3>
            {upgradesFor(building.type).map((upgrade) => {
              const owned = building.upgrades?.includes(upgrade.id);
              const cost = game.upgradeCost(upgrade.id);
              const idle = owned && upgrade.power && !state.powered[index];
              return <div key={upgrade.id} className="inspection-upgrade">
                <span><b>{upgrade.name}</b> {upgrade.description}{idle && <em> Not working: no power.</em>}</span>
                {owned ? <span className="inspection-upgrade__owned">Installed</span>
                  : <button type="button" disabled={state.money < cost} title={state.money < cost ? `Costs $${cost.toLocaleString()}` : `Buy for $${cost.toLocaleString()}`} onClick={() => {
                    const error = game.buyUpgrade(building.id, upgrade.id);
                    if (error) game.notify(error);
                  }}>Buy ${cost.toLocaleString()}</button>}
              </div>;
            })}
          </section>}
          <div className="inspection-demolition">
            {site?.demolition ? site.progress === 0 && (
              <button type="button" disabled={Boolean(state.gameOver)} onClick={() => {
                const error = game.cancelDemolition(building.id);
                if (error) game.notify(error);
              }}>Cancel demolition</button>
            ) : demolitionId === building.id && site ? (
              <>
                <p role="status">${constructionRefund(site).toLocaleString()} will be refunded.</p>
                <div className="inspection-demolition__actions">
                  <button type="button" onClick={() => {
                    setDemolitionId(null);
                    const error = game.cancelConstruction(building.id);
                    if (error) game.notify(error);
                  }}>Cancel construction</button>
                  <button type="button" onClick={() => setDemolitionId(null)}>Keep building</button>
                </div>
              </>
            ) : (
              <button type="button" disabled={demolitionReason !== null} onClick={() => {
                  setDismissalId(null);
                  setRecruitmentQuote(null);
                  if (site) { setDemolitionId(building.id); return; }
                  const error = game.demolishBuilding(building.id);
                  if (error) game.notify(error);
                }}>{site ? "Cancel construction" : "Demolish building"}</button>
            )}
            {demolitionReason && <p className="inspection-note">{demolitionReason}</p>}
          </div>
        </div>
        <div className="inspection-column">
          {definition.jobs > 0 && (
            <div className="inspection-staff">
              <h3 className="inspection-people-heading">Staff <span>{staff.length} / {definition.jobs} assigned</span></h3>
              <div className="inspection-people" aria-label="Assigned staff">
                {staff.map((id) => citizen(id, presentStaff.has(id) ? "At work" : "Away", true))}
                {Array.from({ length: definition.jobs - staff.length }, (_, slot) => {
                  const blocked = state.employmentMode === "individual" && staff.length + slot >= workerLimit;
                  return <span key={`vacant-${slot}`} className="inspection-person inspection-person--vacant"
                    title={blocked ? "Closed job slot" : "Vacant job"} aria-label={blocked ? "Closed job slot" : "Vacant job"}>{blocked ? "×" : "—"}</span>;
                })}
              </div>
              <p className="inspection-note">{building.underConstruction ? "Hiring starts when construction is complete." : `${presentStaff.size} inside · Dimmed staff are away.`}</p>
              {building.type === "construction-office" && !building.underConstruction && crews && (
                <p className="inspection-note">{officeSites.length
                  ? `Dispatched to: ${officeSites.map((entry) => `${siteName(entry.buildingId)} (${Math.floor(constructionFraction(entry) * 100)}%)`).join(", ")}.`
                  : state.constructionSites.length ? "No laborers dispatched from this office yet." : "No construction sites are queued."}
                  {state.constructionMode === "instant" && " This island uses legacy instant construction; enable construction sites in the Game menu."}</p>
              )}
              <p>Operational staffing: {Math.round(staffing * 100)}% {state.employmentMode === "pooled" && <span className="inspection-note">(legacy pooled estimate)</span>}</p>
              {state.employmentMode === "individual" && <>
                <p className="inspection-note">{state.workExperienceMode === "attendance"
                  ? `${staff.filter((id) => state.citizenProfiles[id].lastWorkedAt === currentMonthIndex(state)).length} / ${staff.length} current staff have practiced this month. Experience requires a completed shift; payroll remains monthly.`
                  : "Legacy experience accrues from assigned months, not completed shifts."}</p>
                <WageCoins wage={buildingWage(building)} onChange={(wage) => {
                  const error = game.setBuildingWage(building.id, wage);
                  if (error) game.notify(error);
                }} />
                {!building.ally && <div className="inspection-demolition__actions">
                  {([[`Same at every ${definition.name}`, { type: building.type }],
                    [`Same for every ${effect.education === "college" ? "college" : effect.education === "high-school" ? "high school" : "unschooled"} job`, { education: effect.education ?? "none" }]] as const).map(([label, scope]) =>
                    <button key={label} type="button" onClick={() => {
                      const error = game.setWages(scope, buildingWage(building));
                      if (error) game.notify(error);
                    }}>{label}</button>)}
                </div>}
                {hasWorkConditions(building.type) && <label title={workConditionDetails[workConditionOf(building)].description}>Working conditions
                  <select value={workConditionOf(building)} onChange={(event) => {
                    const error = game.setWorkConditions(building.id, event.target.value as WorkCondition);
                    if (error) game.notify(error);
                  }}>
                    {workConditions.map((condition) => <option key={condition} value={condition}>{workConditionDetails[condition].name} — {workConditionDetails[condition].description}</option>)}
                  </select>
                </label>}
                <label>Open job slots
                  <select value={workerLimit} onChange={(event) => {
                    const error = game.setBuildingWorkerLimit(building.id, Number(event.target.value));
                    if (error) game.notify(error);
                  }}>
                    {Array.from({ length: definition.jobs + 1 }, (_, limit) => <option key={limit} value={limit} disabled={limit < staff.length}>{limit} / {definition.jobs}</option>)}
                  </select>
                </label>
                <p className="inspection-note">Shift-click a staff silhouette to dismiss. Occupied slots must be vacated before closing.</p>
                {recruitment && <>
                  <button type="button" disabled={recruitment.reason !== null}
                    title={recruitment.reason ?? "Recruit a qualified adult from overseas"}
                    onClick={() => {
                      setDismissalId(null); setDemolitionId(null);
                      setRecruitmentQuote({ buildingId: building.id, cost: recruitment.cost });
                    }}>
                    <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
                      <path d="M1 4 8 1l7 3-7 3zM4 6v3q4 3 8 0V6l-4 2zM14 5v5" fill={effect.education === "college" ? "#91cb91" : "#78b9ef"} />
                    </svg>{" "}Recruit {educationName.toLowerCase()} worker · ${recruitment.cost.toLocaleString()} (estimated)</button>
                  {recruitment.reason && <p className="inspection-note">{recruitment.reason}</p>}
                  {recruitmentQuote?.buildingId === building.id && <div role="status">
                    <p>Pay ${recruitmentQuote.cost.toLocaleString()} to recruit a {educationName.toLowerCase()} worker? The fee is non-refundable. Arrival is next month at an open Dock; fee and timing are estimates. They may take another available job.</p>
                    <button type="button" onClick={() => {
                      const error = game.recruitEducatedWorker(building.id, recruitmentQuote.cost);
                      setRecruitmentQuote(null);
                      if (error) game.notify(error);
                    }}>Confirm overseas recruitment</button>
                    <button type="button" onClick={() => setRecruitmentQuote(null)}>Cancel recruitment</button>
                  </div>}
                  {state.recruitmentOrders.filter((order) => order.buildingId === building.id).map((order) =>
                    <p key={order.id} className="inspection-note">Recruit #{order.id}: {order.education === "college" ? "college" : "high-school"} worker · ${order.cost} paid · {order.arrivesAt > currentMonthIndex(state) ? "due next month" : "waiting for next open-dock arrival"}.</p>)}
                </>}
                {dismissalId !== null && state.citizenWorkplaces[dismissalId] === building.id && <div role="status">
                  <p>Dismiss {state.citizenProfiles[dismissalId].name}? They cannot reapply to this building for two years. Other qualified citizens can fill the vacancy.</p>
                  <button type="button" onClick={() => {
                    const error = game.dismissCitizenWorker(dismissalId, building.id);
                    setDismissalId(null);
                    if (error) game.notify(error);
                  }}>Confirm dismissal</button>
                  <button type="button" onClick={() => {
                    const error = game.dismissCitizenWorker(dismissalId, building.id, true);
                    setDismissalId(null);
                    if (error) game.notify(error);
                  }}>Dismiss and close slot</button>
                  <button type="button" onClick={() => setDismissalId(null)}>Keep worker</button>
                </div>}
              </>}
            </div>
          )}
          {course && <section aria-label="Enrolled students">
            <h3 className="inspection-people-heading">Students <span>{students.length} / {schoolCapacity(state, index)} staffed seats</span></h3>
            {state.schoolingMode === "credits" ? <p className="inspection-note">Legacy graduation credits. Enable actual school attendance in the Game menu.</p> : <>
              <div className="inspection-people">
                {students.map((id) => {
                  const progress = state.citizenProfiles[id].learning?.[course === "high-school" ? "highSchool" : "college"] ?? 0;
                  return citizen(id, `${presentStudents.has(id) ? "In class" : "Away"} · ${Math.floor(progress * 100)}% learned`);
                })}
              </div>
              <p className="inspection-note">{presentStudents.size} inside · Enrollment is unpaid and requires an educated job prospect. Existing students keep their place while the school operates.</p>
              <p className="inspection-note">Estimated course length: {course === "high-school" ? 12 : 24} completed monthly visits at full staffing and normal education policy. Partial staffing slows learning.</p>
              {!students.length && <p className="inspection-note">No eligible unemployed adults enrolled.</p>}
            </>}
          </section>}
          {personalTourism(state) && effect.beds !== undefined && !building.underConstruction && (() => {
            const staying = state.visitors.filter((tourist) => tourist.lodgingId === building.id);
            return <section className="inspection-guests" aria-label="Tourists staying">
              <h3 className="inspection-people-heading">Tourists <span>{staying.length} / {Math.floor((effect.beds ?? 0) * operation)} rooms in use</span></h3>
              {staying.length ? <ul className="inspection-tourists">
                {staying.map((tourist) => <li key={tourist.id}><button type="button" className="inspection-link" title="Inspect this tourist" onClick={() => game.inspectTourist(tourist.id)}>{tourist.origin}</button> · {touristClassLabel(tourist.touristClass, tourist.kind)} · ${tourist.budget} left · {tourist.satisfaction}% happy · leaves in {Math.max(0, tourist.leavesAt - currentMonthIndex(state))} month(s)</li>)}
              </ul> : <p className="inspection-note">No tourists staying. Guests arrive through a staffed Dock or Airport when a room of their class is free.</p>}
              <p className="inspection-note">Room receipts last month: ${(state.tourismReceipts[building.id] ?? 0).toLocaleString()}. Rooms are charged monthly from each guest's own budget.</p>
            </section>;
          })()}
          {personalTourism(state) && attractionTypes.includes(building.type) && !building.underConstruction && <p className="inspection-note">
            Tourists last month: {state.tourismFlow.visits.filter((visit) => visit.to === building.id).length} visit(s), ${(state.tourismReceipts[building.id] ?? 0).toLocaleString()} in fees
            (${attractionFee(building, "middle")} for a middle-class tourist; budget travelers pay less, wealthy ones more).
          </p>}
          {showGuests && !(personalTourism(state) && effect.beds !== undefined) && (
            <section className="inspection-guests" aria-label="Building guests">
              <h3 className="inspection-people-heading">Guests <span>{guests.length + tourists.length}{effect.beds !== undefined ? " staying / visiting" : " inside"}</span></h3>
              <div className="inspection-people">
                {guests.map(({ citizenId }) => citizen(citizenId, "Visiting"))}
                {tourists.map((id) => (
                  <span key={`tourist-${id}`} className="inspection-person inspection-person--tourist" role="img"
                    aria-label={`Tourist guest #${id} · Staying here`} title={`Tourist guest #${id} · Staying here`}>
                    <CitizenSilhouette citizenId={id + 1000000} />
                    <span>T{id}</span>
                  </span>
                ))}
              </div>
              {!guests.length && !tourists.length && <p className="inspection-note">No guests {effect.beds !== undefined ? "staying here" : "inside right now"}.</p>}
              {!!tourists.length && <p className="inspection-note">T = registered tourist. Tourist movement is not simulated.</p>}
            </section>
          )}
          {definition.housing > 0 && (
            <section aria-label="Residents inside">
              <h3 className="inspection-people-heading">Residents <span>{residents.length} inside</span></h3>
              <div className="inspection-people">{residents.map(({ citizenId }) => citizen(citizenId, "At home"))}</div>
              {!residents.length && <p className="inspection-note">Nobody home right now.</p>}
            </section>
          )}
          <p>Education: {educationName}</p>
          {(effect.powerDemand || building.type === "electric-substation" || building.type === "electric-power-plant") && (
            <p role={!state.powered[index] && !closed ? "status" : undefined}>
              Power: {state.powered[index] ? "Connected" : blackout ? "Rolling blackout" : "Disconnected"}.
              {closed ? "" : building.type === "electric-power-plant" ? ` Generating ${((effect.powerGeneration ?? 0) * state.buildingStaffing[index]).toFixed(1)} MW of ${effect.powerGeneration} MW at full staffing.${operation > 0 ? " Supplying a 24-tile radius." : " College engineers are needed."}`
                : building.type === "electric-substation" ? (state.powered[index] ? " Extending the grid by 10 tiles." : " Connect to a staffed plant or a live substation.")
                  : blackout ? " Operations stopped by insufficient generation. Add engineers or another connected plant; substations do not generate power. Staff and upkeep are retained."
                    : !state.powered[index] ? " Operations stopped. Build a staffed power plant or extend its grid with substations. Staff and upkeep are retained." : ""}
            </p>
          )}
          {effect.powerDemand !== undefined && <p>Demand: {(effect.powerDemand * state.buildingStaffing[index]).toFixed(1)} MW ({effect.powerDemand} MW at full staffing).</p>}
          {grid && (effect.powerDemand || effect.powerGeneration || building.type === "electric-substation") && (
            <p>Local grid: {grid.generation.toFixed(1)} MW generation; {grid.demand.toFixed(1)} MW demand; {grid.supplied.toFixed(1)} MW supplied.</p>
          )}
          {closed && <p>Operations stopped by edict.</p>}
          {building.type === "mine" && (
            <>
              <label>
                Resource
                <select value={building.mineResource ?? "gold"} onChange={(event) => {
                  const resource = mineResources.find((item) => item === event.target.value);
                  if (!resource) throw new Error("Invalid mine resource selection.");
                  game.setBuildingMineResource(index, resource);
                }}>
                  {mineResources.map((resource) => <option value={resource} key={resource}>{resource[0].toUpperCase() + resource.slice(1)}</option>)}
                </select>
              </label>
              <p>At full staffing: 1 load/month, ${mineResourcePrices[building.mineResource ?? "gold"]}/load before bonuses and upkeep. Gold can be processed into jewelry.</p>
              {building.deposit ? <>
                <dl className="inspection-metrics" aria-label="Remaining reserves">
                  {mineResources.map((resource) => <div key={resource}><dt>{resource[0].toUpperCase() + resource.slice(1)} reserves</dt><dd>{(building.deposit![resource] ?? 0).toFixed(1)} loads</dd></div>)}
                </dl>
                {(building.deposit[building.mineResource ?? "gold"] ?? 0) <= 0 && <p role="status">This deposit is exhausted. Switch to another resource or demolish the mine.</p>}
                <p className="inspection-note">Reserves were surveyed from the rock and altitude around the mine; each load mined uses one. Estimates.</p>
              </> : <p className="inspection-note">No deposit survey; this mine produces at the base rate.</p>}
            </>
          )}
          {building.type === "logging-camp" && <label title={harvestModeDetails[harvestModeOf(building)].description}>Harvest
            <select value={harvestModeOf(building)} onChange={(event) => {
              const error = game.setHarvestMode(building.id, event.target.value as HarvestMode);
              if (error) game.notify(error);
            }}>
              {harvestModes.map((mode) => <option key={mode} value={mode}>{harvestModeDetails[mode].name} — {harvestModeDetails[mode].description}</option>)}
            </select>
          </label>}
          {building.type === "logging-camp" && building.timber !== undefined && <p>Timber: {building.timber.toFixed(1)} of {building.timberCapacity ?? building.timber} trees within reach; each load fells {treesPerLoad * harvestModeDetails[harvestModeOf(building)].felling}, and about one tree regrows every two months.{building.timber < treesPerLoad ? " Too few trees left for full production." : ""}</p>}
          {building.type === "fishermans-wharf" && building.fishing !== undefined && <p>Fishing grounds: {Math.round(building.fishing * 100)}% (open, deep water in front of the wharf yields more).</p>}
          {building.type === "ranch" && building.livestock !== undefined && <p>Herd: {building.livestock} of {herdCapacity} animals; output ×{siteYield(building, currentMonthIndex(state)).toFixed(2)}. The herd grows about 15% a month while the ranch is staffed.{building.pasture !== undefined && ` Pasture: ${Math.round(building.pasture * 100)}%.`}</p>}
          {policies && !building.ally && <>
            <label>{policies.label}
              <select value={policyOf(building)!.id} onChange={(event) => {
                const error = game.setBuildingPolicy(building.id, event.target.value);
                if (error) game.notify(error);
              }}>
                {policies.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            <p className="inspection-note">{policyOf(building)!.summary}.</p>
          </>}
          {building.type === "bank" && (() => {
            const mode = building.bankMode ?? "interest";
            return <>
              <label>Operating mode
                <select value={mode} onChange={(event) => {
                  const next = bankModes.find((item) => item === event.target.value);
                  if (!next) throw new Error("Invalid bank mode.");
                  const error = game.setBankMode(building.id, next);
                  if (error) game.notify(error);
                }}>
                  {bankModes.map((item) => <option key={item} value={item}>{bankModeDetails[item].name}</option>)}
                </select>
              </label>
              <p className="inspection-note">{bankModeDetails[mode].description} Estimated.</p>
              {!building.underConstruction && <><p>Swiss account: ${state.slushFund.toLocaleString()}. Wire treasury money abroad (irreversible):</p>
              <div className="inspection-demolition__actions">
                {[500, 1000, 5000].map((amount) => <button key={amount} type="button" disabled={operation <= 0 || state.money < amount}
                  title={operation <= 0 ? "The bank needs staff" : state.money < amount ? "Not enough in the treasury" : `Move $${amount.toLocaleString()} to your Swiss account`}
                  onClick={() => { const error = game.transferToSwiss(amount); if (error) game.notify(error); }}>Wire ${amount.toLocaleString()}</button>)}
              </div></>}
            </>;
          })()}
          {building.type === "police-station" && !building.underConstruction && (() => {
            const nearby = state.crimeLog.filter((incident) => incident.month >= currentMonthIndex(state) - 12);
            return <p title="Solving chance falls off over about fifteen tiles and scales with staffing.">
              Patrols solve up to {Math.round(0.6 * operation * 100)}% of robberies next door, fading to none about 15 tiles away. Island robberies in the last year: {nearby.length}, {nearby.filter((incident) => incident.solved).length} solved.
            </p>;
          })()}
          {building.type === "immigration-office" && (
            <label>
              Immigration policy
              <select value={building.immigrationOption ?? "open"} title={immigrationOptionDetails[building.immigrationOption ?? "open"].summary} onChange={(event) => {
                const option = immigrationOptions.find((item) => item === event.target.value);
                if (!option) throw new Error("Invalid immigration option.");
                game.setBuildingImmigrationOption(index, option);
              }}>
                {immigrationOptions.map((option) => <option key={option} value={option}>{immigrationOptionDetails[option].name}</option>)}
              </select>
            </label>
          )}
          {building.type === "farm" && (
            <>
              <label>
                Crop
                <select value={building.crop ?? "corn"} onChange={(event) => {
                  const crop = farmCrops.find((item) => item === event.target.value);
                  if (!crop) throw new Error("Invalid farm crop selection.");
                  game.setBuildingCrop(index, crop);
                }}>
                  {farmCrops.map((crop) => <option value={crop} key={crop}>{crop[0].toUpperCase() + crop.slice(1)}</option>)}
                </select>
              </label>
              <p>At full staffing: {farmCropProduction[building.crop ?? "corn"].food} food, ${farmCropProduction[building.crop ?? "corn"].revenue}/month before upkeep{building.soil ? `, ×${(0.5 + (building.soil[building.crop ?? "corn"] ?? 0)).toFixed(2)} for this soil` : ""}.</p>
              {building.fieldTrees !== undefined && <p>Trees stand on {Math.round(building.fieldTrees * 100)}% of the fields.</p>}
              {building.cropReadyAt !== undefined && building.cropReadyAt > currentMonthIndex(state) && <p role="status">Newly planted: first harvest in {building.cropReadyAt - currentMonthIndex(state)} month(s).</p>}
              {building.soil && <dl className="inspection-metrics" aria-label="Soil suitability" title="Surveyed when the farm was placed; estimated from terrain type and altitude.">
                {farmCrops.slice().sort((a, b) => (building.soil![b] ?? 0) - (building.soil![a] ?? 0)).map((crop) => (
                  <div key={crop}><dt>{crop[0].toUpperCase() + crop.slice(1)} soil</dt><dd>{Math.round((building.soil![crop] ?? 0) * 100)}%</dd></div>
                ))}
              </dl>}
              {building.soil && !building.underConstruction && <p className="inspection-note">Changing crops means replanting: no harvest for 3 months.</p>}
            </>
          )}
          {building.type === "pub" && (
            <>
              <label>
                Dress code
                <select value={building.dressCode ?? "none"} onChange={(event) => {
                  const dressCode = pubDressCodes.find((item) => item === event.target.value);
                  if (!dressCode) throw new Error("Invalid pub dress code.");
                  game.setBuildingDressCode(index, dressCode);
                }}>
                  <option value="none">No dress code</option>
                  <option value="upscale">Upscale dress code</option>
                </select>
              </label>
              <p>Estimated visits: {state.pubVisitors[index]}/{pubCapacity} per month (staffed capacity: {state.employmentMode === "individual" ? Math.floor(pubCapacity * operation) : state.pubStaffedCapacity}).</p>
              <p>Estimated income: ${state.pubVisitors[index] * pubCharge}/month before upkeep.</p>
              <p>These income visits are aggregate estimates, separate from completed citizen service visits; tourists are not included.</p>
            </>
          )}
          {building.type === "restaurant" && (
            <>
              <label>
                Table setting
                <select value={building.tableSetting ?? "cloth"} onChange={(event) => {
                  const setting = restaurantTableSettings.find((item) => item === event.target.value);
                  if (!setting) throw new Error("Invalid restaurant table setting.");
                  game.setBuildingTableSetting(index, setting);
                }}>
                  {restaurantTableSettings.map((setting) => (
                    <option value={setting} key={setting}>{restaurantTableSettingDetails[setting].name}</option>
                  ))}
                </select>
              </label>
              <p>Service quality: {restaurantQuality(building.tableSetting)}. Upkeep: ${buildingUpkeep(building, upkeepScale(state))}/month.</p>
              <p>Estimated visits: {state.restaurantVisitors[index]}/{restaurantCapacity} per month (staffed capacity: {state.employmentMode === "individual" ? Math.floor(restaurantCapacity * operation) : state.restaurantStaffedCapacity}).</p>
              <p>Estimated income: ${state.restaurantVisitors[index] * restaurantCharge}/month before upkeep.</p>
              <p>These income visits are aggregate estimates, separate from completed citizen service visits; tourists are not included.</p>
            </>
          )}
          {building.type === "teamsters-office" && (
            <>
              <label>
                Work hours
                <select value={building.workMode ?? "normal"} onChange={(event) => {
                  const mode = teamsterWorkModes.find((item) => item === event.target.value);
                  if (!mode) throw new Error("Invalid teamster work mode.");
                  game.setBuildingWorkMode(index, mode);
                }}>
                  {teamsterWorkModes.map((mode) => <option value={mode} key={mode}>{teamsterWorkModeDetails[mode].name}</option>)}
                </select>
              </label>
              <p>This office: +{Math.round(teamsterWorkModeDetails[building.workMode ?? "normal"].hauling * 100)}% hauling, approval {teamsterWorkModeDetails[building.workMode ?? "normal"].approval >= 0 ? "+" : ""}{teamsterWorkModeDetails[building.workMode ?? "normal"].approval}.</p>
              {state.economyMode === "inventory" ? <>
                <p>Carries up to {Math.round(operation * teamsterJobs * teamsterLoads * teamsterWorkModeDetails[building.workMode ?? "normal"].hauling / 0.1)} loads a month between producers, factories and the Dock; longer trips carry less. Island goods hauled last month: {state.goodsFlow.hauled.toFixed(1)} loads.</p>
                <p className="inspection-note">Monthly hauling is allocated without double-collection; carts are not yet shown walking. Rates are estimates.</p>
              </> : <>
                <p>Island hauling bonus to farm and ranch income: {Math.round(state.haulingBonus * 100)}% (all offices combined, up to {Math.round(maxHaulingBonus * 100)}%, scaled by staffing).</p>
                <p>Hauling is an aggregate estimate; individual teamsters and goods are not simulated yet.</p>
              </>}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default BuildingDetails;
