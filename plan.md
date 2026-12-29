# Palmarico: Remaining Features

Reviewed against the current implementation on 2026-11-27.

This is a remaining-work roadmap, not a list of systems to rebuild from scratch.
Prioritize the Tropico 1 gameplay loop; refine the expansion buildings already in
the catalog after the core simulation works end to end. All unchecked items below
still require implementation or substantial completion.

## References and constraints

- [Official manual](docs/tropico1_manual_en.pdf): game setup; people; construction
  and building controls; economy; politics; building and edict appendices.
- [Strategy guide](docs/manual.md): starting an island, managing people,
  agriculture, industry, tourism, elections and building-specific strategies.
  This file is the strategy guide, not the official manual.
- [Current implementation notes](src/logic/readme.md) and
  [play instructions](README.md) distinguish implemented mechanics from estimates.
- Keep the original bottom-HUD structure and Build / Edicts / View options.
  Building and citizen inspection must remain in the bottom panel.
- Keep the documented tile footprints and quarter-turn placement.
  [Footprint reference](docs/game-info.md); the rebuilt church is 2x4 tiles.
  Buildings keep a one-tile gap from each other (`placementConflict`); roads, fountains,
  statues and substations are exempt. The gap width is a Palmarico estimate.
- Use original or appropriately licensed assets. Document balance approximations
  rather than presenting guessed values as recovered original-game formulas.

## Already implemented: retain and extend

- Building catalog and individual models, construction previews, prerequisites,
  rotation, footprint checks, terrain grading and automatic shacks.
- Terrain, trees, minimap, camera controls, grid overlays, day/night lighting,
  shadows, music controls and simulation speeds.
- Stable citizen IDs, walking/pathfinding, home/work/service routines, indoor
  occupancy, citizen-specific inspector silhouettes and guest sections.
- Stable building IDs and confirmed demolition in the bottom inspector, including
  reference remapping, housing displacement, interrupted visits, security refunds,
  detainee release and scene/pad cleanup. On crew islands removal is a construction-queue
  job worked by laborers; roads and legacy instant islands still remove at once.
- Version-3 world saves with explicit version-1/2 migration, three browser slots,
  autosave, JSON export/import,
  terrain/tree/routine restoration, validation and visible failure handling.
  The bottom game menu includes restart/new island and an end-of-reign summary.
- Persistent citizen names, birth/arrival dates, birthplace and personal cash.
  Bribe and Tax Cut transfer cash once; respect effects can expire without deleting cash.
- Individual employment for new normal islands: persistent qualified workers,
  per-building wages, real payroll, retained professions/experience and whole-person
  graduation. Legacy saves and the developer showcase keep pooled operation until
  the player explicitly converts them in the game menu.
- Individual food, health care, religion and entertainment satisfaction, completed
  service visits, monthly capacity and personal wellbeing contributions.
- Aggregate staffing, education, production chains, tourism, factions, crime,
  pollution, foreign relations and treasury calculations.
- Connected electricity grids, substations, demand, rolling blackouts and power
  requirements for operating buildings.
- Edict categories, costs, requirements, durations, cancellation and cooldowns.
  Bribe/Heretic are immediate; Arrest/Capture/Eliminate use dispatched units,
  stable targets, reservations, cancellation/refunds and detention.
- Election petitions, campaigns, fair/rigged decisions, opposition selection,
  refusal consequences, intimidation and the last-result record.
- Numerical rebel, coup and invasion loss conditions; these are not yet full
  on-map political simulations.
- Spatial collision indexes, navigation/service caches and a repeatable CPU
  benchmark. Further rendering and long-session profiling remains necessary.

## P0: Foundations for reliable development and continued play

### 1. Stable world identity and persistence

- [x] Introduce durable building IDs before demolition/reordering becomes possible.
  Preserve links from jobs, housing, service history, power, tourists and orders.
  Calculations and runtime adapters still use indices; world edits remap them by ID.
  Persistent job/housing choices remain part of the employment/household work below.
- [x] Implement versioned save/load, save slots, autosave and export/import.
  Include terrain modifications, cleared trees, citizens, guest registrations,
  buildings/options, economy, edicts, elections, prisoners, orders and RNG state.
- [x] Restore simulation clocks and indoor visits safely. Persist or reconstruct
  resident routes without duplicating service rewards, payments or dispatched orders.
- [x] Validate saves, support migrations and report load/autosave failures visibly.
  Never silently discard a player's island.
  Versions 1/2 migrate to version 6 without replaying historical payments or silently
  changing the old economy. Version 1 receives generated adult profiles and zero
  initial cash; version 2 retains personal names/dates/cash. Profiles, qualifications,
  jobs and capacity are validated before changing the island. Version 3 preserves
  employment and adds empty dismissal history; version 4 persists vacancy limits
  and employer-specific reapplication restrictions. Version 4 migrates to version 5
  with empty recruitment queues and zero paid-hire history, preserving existing
  routines, wages and dismissal restrictions.
  Version 6 adds real enrollment, learning and pending class visits. Versions 1–5
  preserve legacy graduation credits until confirmed attendance conversion.
- [x] Add a game/options menu: new island, restart, load/save, settings and a useful
  end-of-game summary with restart/load actions.

**Completion check:** save during an indoor visit and a pending security order,
reload, and continue with the same identities and no duplicated effects.

## P1: The core city-management simulation

### 2. Persistent citizens, families and population

- [ ] Add citizen names, age, birthplace, household relationships, personal wealth,
  education, occupation, work experience and relevant personality/preferences.
  Spouses, parents and derived households are now implemented on family islands.
  Names, birth/arrival dates, age, birthplace and stored cash are implemented;
  individual qualifications and retained profession experience are also implemented
  in individual-employment mode. Households and personality/preferences remain.
- [ ] Implement children, adulthood, school enrollment, aging, retirement, births
  and deaths. Do not treat every population increase as another working adult.
  Family islands (version 9) now have marriages, births limited by free housing,
  children who cannot work or vote until 18, retirement at 65 and old-age deaths
  that widow spouses, all with estimated rates. Children's schooling, starvation-
  and illness-driven deaths and family immigration remain.
- [x] Keep spouses and dependent children together when assigning housing.
  Provide household links in citizen inspection.
  Households are derived from spouse/parent links and housed together where a home
  has room; citizen details link spouse, parents, children and household members.
- [x] Make immigration and emigration depend on jobs, wages, living conditions and
  policy; arrivals should enter through appropriate gateways.
  Attractiveness from vacancies, pay, free rooms, wellbeing and approval sets arrivals
  through Dock, Airport and Immigration Office capacity; unhappy households without work
  or a proper home emigrate. Emigrants walk to the nearest finished Dock and leave
  aboard (they vanish where they stand only when the island has no Dock or no path).
- [ ] Give professions and life stages their own appearances, reflected consistently
  in street models and inspector silhouettes. Individual appearance/ID matching
  already exists. Medical, clergy, police/prison, military, office, media and
  teaching staff now share occupational clothing colors between street models and
  bottom silhouettes; children are smaller and retirees gray-haired in both; farmers retain their straw hats. Job changes, unemployment
  and loading preserve skin/body identity and recolor existing meshes without
  extra draw calls. Profession-specific geometry and life-stage models remain.

### 3. Real employment, education and building controls

- [x] Replace the split between assigned citizen jobs and pooled operational
  staffing with one authoritative employment model.
  New normal islands use actual citizens for production, power, service capacity and
  payroll. Existing saves/showcase preserve legacy behavior until explicit conversion.
- [x] Match qualified applicants to vacancies using education, pay, travel and job
  quality; preserve jobs until a meaningful reason causes a change.
- [x] Add per-building wages, automatic recruitment, dismissals, vacancy limits and the
  documented reapplication restriction after dismissal.
  Per-building $1–$50 wages, automatic qualified applications and monthly pay are
  implemented. Shift-click dismissal has explicit confirmation and optional vacancy
  closure; workers cannot reapply to the same employer for exactly 24 months.
  Citizen inspection shows these restrictions.
- [x] Add confirmed overseas recruitment for educated vacancies, paid once with a
  shared escalating fee history, persistent inbound orders and real qualified dock
  arrivals. Fees and monthly timing are labeled estimates. Missing docks delay
  travel; removing the intended employer does not invent a refund or guaranteed job.
  Actual ships, freighter schedules and passenger disembarkation remain transport work.
- [x] Derive estimated job satisfaction from pay relative to education and unemployment,
  and use it in personal respect and election support. Detention avoids an extra
  unemployment penalty; legacy pooled islands retain their previous behavior.
- [x] Track actual school enrollment, attendance and graduation for unemployed adults.
  New normal islands enroll eligible adults for better-paying educated vacancies,
  limited by staffed seats. Completed classroom visits earn persistent learning
  once per month, with estimated 12/24-visit courses at full staffing. Students are
  unpaid, have distinct silhouettes/presence and learning inspection, and receive
  no unemployment respect penalty. Interruption preserves progress. Versions 1–5
  retain legacy credit education until confirmed conversion.
  Employed-adult enrollment, intelligence and life stages remain future work.
- [x] Replace monthly occupational experience accrual with actual work attendance.
  New normal islands gain one profession-experience month after a completed indoor
  shift, capped once per calendar month across job/profession changes. Walking,
  interrupted shifts and time alone earn no skill; monthly wages are unchanged.
  Bottom inspection shows current staff practice and the citizen's last shift.
  Version 7 persists pending shifts and work history; versions 1–6 retain assigned
  accrual until confirmed conversion, preserving skills, jobs, cash and schooling.
  Growth rate is an explicit Palmarico estimate, not an original formula.
  Delegation education rewards now create real high-school-educated arrivals in
  individual mode. Paid recruits now enter near an open dock after a saved queue;
  ordinary immigrants and delegation arrivals also enter near an open dock when
  available, retaining its identity and walking to their routines without moving
  existing residents. Missing/closed docks retain the earlier inland fallback for
  ordinary/delegation arrivals; paid recruits still wait. Airport passenger travel,
  ships, disembarkation schedules and universal gateway queues remain transport work.
- [ ] Make time spent working and worker skill affect output, construction speed
  and service quality. Construction Office experience now speeds the structure
  phase of construction sites (estimated); clearing and leveling are unaffected.
  Long commutes now cost job satisfaction: beyond 20 tiles from a real home each 2 tiles
  cost a point, up to 20, shown in the citizen inspector and their thoughts.
  Actual assigned workers' retained profession experience now improves completed
  citizen services through a bounded estimated quality bonus. Novices dilute the
  bonus; it survives save/load and same-profession job changes. Completed shifts
  now grow this experience. Tourist-facility inspection also uses this same
  bounded skill estimate, including novice dilution and profession-specific
  persistence. Individual production now also uses this bounded staff-skill bonus:
  raw output, food supply and input-limited factory processing improve by up to
  an estimated 15%; novices dilute it and unrelated professions do not contribute.
  Bottom inspection shows production efficiency. Individual lumber mills produce
  lumber only by processing logs; pooled economies keep their previous behavior.
  Direct production/construction attendance effects and actual tourist
  satisfaction/arrival/spending consequences remain.
- [ ] Implement remaining building operating modes and paid upgrades from the
  references, including prerequisites, power requirements and visible additions.
  Farms, ranches, mines, logging camps, wharves, factories and construction offices now
  have the manual's Sweat shop / Easy-does-it working conditions (−20% output or build
  speed, +15 job satisfaction). Paid industry upgrades from the building reference:
  Toolshop and Horticulture Station (logging), Crusher and Screener (mines), Smokehouse
  (ranch), Skylights (cigar and jewelry), Jeweler's Guild and Finishing Shop (jewelry),
  Mulching Machinery (lumber and furniture) and Flash Freezer (cannery); powered ones
  add electricity demand and idle without power. Each bought upgrade is drawn on the building:
  an annex in a back corner of the lot (shed, glasshouse, crusher, screen deck, smokehouse,
  guild hall, finishing annex, mulcher, cold store) or glazed roof lanterns for Skylights.
  Logging camps have the manual's selective harvest (−30% output, half the trees felled).

**Completion check:** the staff shown in a building, its available workforce,
actual attendance and operating output agree; education is not allocated twice.

### 4. Construction, demolition and roads

- [x] Replace instant completion with construction sites and dispatched laborers.
  Separate tree clearing, ground preparation and building progress.
  New normal islands mark sites at placement; trees are felled during the clearing
  phase, then the pad is leveled and the structure rises under scaffolding. Office
  laborers are real citizens dispatched to the site, and a completed site dwell counts
  as a work shift. Progress counts only laborers the scene sees standing on the site,
  each swinging a hammer; the palace crew is two drafted jobless adults who walk out
  too. Terrain is still reserved/graded at placement (the preparation
  phase is a labor delay), and commute distance does not yet slow crews.
- [x] Add construction-office assignments, queues, priorities and progress/status
  inspection. Incomplete buildings must not produce or provide services.
  Up to 8 laborers per site, queue order with a High priority toggle, a 2-laborer
  palace crew when no office works, and bottom-panel phase/progress/crew/ETA. Office
  experience speeds only the structure phase (estimated, up to 2.5x). Unfinished
  buildings are excluded from housing, jobs, services, power, prerequisites and edicts.
  Version-8 saves persist sites; versions 1–7 keep instant completion until the
  player enables construction sites in the game menu.
- [x] Add cancellation and progress-dependent refunds.
  Cancelling (or demolishing an unfinished site) refunds the unspent share of the
  price; the placement-time Swiss skim is kept. Points and refunds are estimates.
- [x] Implement bulldozing/demolition, including housing displacement, affected
  jobs, interrupted visits/orders and safe cleanup of models/navigation caches.
  The first implementation is immediate with inline confirmation. Add laborer-driven
  removal/rubble alongside construction sites, and abandoned-shack decay with housing.
- [x] Implement 1x1 roads, continuous placement/removal and faster pedestrian
  movement. Roads assist travel; they are not mandatory building connections.
  Drag paves gap-free tiles; Shift-drag removes only roads. Actual residents and
  officers use road-aware routes and an estimated 1.5x road speed, including
  correct boundary travel time. Roads are dirt only, as in the original. Laying road is deduplicated and batched, validates
  grading before committing, preserves references on removal, and survives saves.
  Surfaces use one instanced render batch. $10 price/speed are estimates.
- [x] Apply road travel to real hauling when teamster/goods jobs are implemented.
  Teamsters' handcarts follow the residents' road-aware routes and roll 1.5x faster on
  road tiles; the teamster's time away from the office uses the same speeds.
- [x] Show blocked or unreachable construction/transport jobs with actionable
  feedback instead of completing them remotely.
  When walkers find no path to a building the scene reports it; crews skip such sites
  (no remote completion), a notice and the bottom panel say builders can't reach it and
  suggest clearing the way or laying a road. Any map change lets everyone retry; the list
  is never saved.

### 5. Agriculture, resources and production

- [x] Add crop suitability, soil moisture/rainfall and location-dependent yields.
  Make usable field area matter; current crop tiles are visual only.
  Farms survey terrain type and altitude over the footprint and field ring; yields run
  0.5–1.5× by crop, and water or rock in the field area lowers suitability. Rainfall is
  not modelled separately (jungle stands in for wet land).
- [x] Implement planting, growing and harvesting cycles, including meaningful
  delays when changing crops.
  Replanting a surveyed farm stops its harvest for 3 months. Seasonal cycles are not modelled.
  New islands (`cropMode: "growing"`) also sow every new farm, the starter included:
  fields grow from bare soil and the first harvest waits 3 months, with residents'
  food on hand standing in for production in approval meanwhile (save version 24).
- [x] Generate mineral deposits and connect ore selection, mining yield and
  depletion to the actual deposit under/near a mine.
  Mines record finite gold, iron and bauxite reserves surveyed from rock and altitude.
  Small ore veins (about 23 on the standard island) are scattered over open land, shown
  by a few small gray stones, and add a rich seam of their mineral to a mine's survey.
- [x] Make logging consume nearby trees and support appropriate regrowth/replanting.
  Make fishing depend on suitable fishing grounds.
  Logging camps fell visible trees (2 per load) that slowly regrow; wharves yield by
  the water in front of them.
- [x] Add ranch livestock counts, breeding and production rather than flat output.
  Herds start at 6, grow 15% a month while staffed to 20, and scale ranch output.
- [x] Track persistent raw/processed inventories, factory input requirements,
  throughput, storage limits and pauses when inputs or workers are unavailable.
  Inventory islands (version 10) stock harvests per building, process inputs one-for-one
  into products, and pause on full storage or missing inputs/workers. Estimated limits.

### 6. Hauling, shipping and economic accounting

- [ ] Replace the Teamster's Office revenue multiplier with real hauling jobs
  between producers, processors, marketplaces and docks.
  Inventory islands now allocate monthly teamster and self-haul capacity between
  producers, factories, the Airport and Docks with a distance cost. Teamsters from the
  nearest staffed Teamster's Office now walk out with handcarts, load at the producer,
  deliver and walk back (no more carts at once than the office has teamsters); without
  an office the producer's worker hauls. Each cart is pushed by one of the office's own
  teamsters, who waits inside the office (out of the street crowd) for the trip and can be
  inspected by clicking the cart. Capacity still uses straight-line distance, and
  marketplace food delivery remains.
- [x] Add destination stockpiles and reservation rules so multiple haulers cannot
  collect or deliver the same goods.
  Factory input, Dock and Airport stockpiles have limits; the monthly allocator moves
  each load exactly once. Per-cart reservations will be needed when carts walk.
- [x] Implement freighter arrivals, dock loading and export sales.
  Production should not automatically become treasury revenue.
  Freighters call every 3 months and buy what dockworkers load; the Airport flies
  jewelry and cigars monthly for a freight fee. Factories may import missing inputs
  (25% markup) by freighter or, for gold, air cargo. Freighters sail in, moor and leave
  at each staffed Dock; new islands start with a free Dock. Air-cargo months send a
  twin-prop cargo plane that lands, stops, turns and takes off at each staffed Airport.
  Freighters are container feeders (stacked corrugated containers, white accommodation
  block, funnel, lifeboat) that show lit windows and navigation lights at night.
- [x] Track prices, exports, wages, rent, service receipts, recruitment fees and maintenance
  in a reconciled financial ledger.
  Every treasury change is booked by category; months close with opening and closing
  balances that reconcile, and the Almanac shows this month and last month.
- [x] Complete bank operating modes, including treasury/Swiss-account transfers
  and tourist offshore accounts, without duplicating existing permit skimming.
  Interest, Urban Development and Offshore Banking modes, plus booked Swiss transfers.
- [ ] Rebalance the starting grant, prices, expenses and simulation calendar for
  a sustainable but challenging economy; document intentional deviations.

**Completion check:** a crop is grown, harvested, transported, processed and sold;
stock is conserved and revenue is credited exactly once.

## P2: Citizens' needs, affordability and political consequences

### 7. Housing and the full happiness model

- [x] Add rent, housing quality/maintenance modes and household affordability.
  Replace capacity-only housing allocation with meaningful housing choices.
  Market housing (version 11) adds quality, settable rent, a wage-and-savings
  affordability rule and richest-first household choice; rent is really paid.
  Homes now have maintenance levels and a paid modern-amenities upgrade.
- [x] Support eviction, relocation, household displacement and abandoned-shack
  cleanup while respecting the manual's special shack rules.
  Demolishing an occupied home evicts its residents (respect −15 fading over a year);
  they rehome through the housing market or build shacks. Shacks empty for a year fall
  into rubble that houses nobody and is cleared for free. Demolition is a job for the
  construction crews (see the inspector section).
- [x] Add personal housing/job satisfaction and local crime, liberty and
  environmental experience alongside the four existing service needs.
  Housing satisfaction from home quality now feeds respect and elections alongside
  job satisfaction. Each home's neighborhood crime (minus policing), beauty minus
  pollution and security pressure on liberty also change respect and home choice.
- [x] Weight happiness using each citizen's priorities; distinguish happiness,
  political respect and temporary policy effects.
  `happiness.ts` gives each citizen stable priority weights (mean 1) over nine
  categories; they reweight services, job, housing and neighborhood respect. Status
  reports weighted happiness separately from respect and lists temporary effects.
- [x] Implement local food stocks and household food access; connect prolonged
  deprivation and poor health to life-cycle consequences.
- [x] Add paid service eligibility, actual visitor charges and capacity/queue
  reservations. Replace estimated pub/restaurant receipts with actual attendance
  without charging visitors twice.
  Entertainment and restaurants charge settable per-visit prices paid from citizens'
  cash on completed visits; the estimated receipts are dropped. Services have seats
  instead of monthly caps: with no queues, a visitor who finds them full goes elsewhere.
- [x] Add citizen thoughts/reasons explaining unmet needs, inaccessible services,
  unaffordable housing and job decisions.
  Citizen details list up to six thoughts covering low needs and missing services,
  homelessness and unaffordable better homes, unemployment, pay and schooling.

### 8. Factions, elections and diplomacy

- [x] Give citizens actual faction memberships, strength of belief and democratic
  expectations; faction leaders should be selectable people.
  Beliefs follow each adult's situation plus a disposition; members and the strongest
  believer as leader are shown and clickable. Separate democratic expectations remain.
- [x] Derive faction membership/respect and electoral support from those people
  rather than fixed shares and island-wide approximations alone.
  Shares come from membership, respect blends policy with members' views, and support
  is the share of adult voters who back El Presidente.
- [ ] Refine the existing election system with eligible voters, personal decisions,
  candidate leadership and meaningful fraud/democratic expectations.
- [x] Preserve a longer political history: election results, faction sentiment,
  important policy changes and reasons support shifted.
  24 months of support and faction respect, all recent elections, a policy log and a
  three-month explanation of support changes appear in the Almanac.
- [x] Deepen foreign aid and delegation rewards, including actual recruited workers
  and building benefits. Give alliances an on-map base presence and appropriate
  ongoing diplomatic consequences.
  Aid pays monthly while relations hold and sends real experts; delegations can grant a
  free building; alliances station a flagged foreign base with soldiers, rival drift and
  nationalist resentment.

### 9. Crime, unrest and security

- [x] Add spatial crime/liberty effects and actual police patrols/incidents.
  Neighborhood crime and liberty affect residents; robberies are individual incidents
  solved by nearby staffed police. Policemen walk a beat past up to three nearby homes
  after each spell at the station; robberies are halved there for a month or so.
- [x] Replace anonymous rebel counts with persistent rebel identities, recruitment,
  hideouts and on-map raids/conflicts.
  Disaffected citizens leave for a visible jungle hideout as named rebels; soldiers and
  police capture them; outnumbered garrisons are raided. Raids are not yet on-map battles.
- [x] Implement protests, street uprisings and coups as developing events, not just
  threshold-triggered game-over messages.
  Strike pressure and coup risk build over months with warnings; strikes cut output for
  two months. When workers talk of a strike, and during one, up to 12–24 of the most
  disgruntled citizens march on the palace with placards and demonstrate outside it.
- [ ] Use actual employed officers/soldiers for dispatched orders and military duty.
  Arrest, capture and eliminate orders are now carried out by one of the station's own
  employees, who is off the streets meanwhile. Soldiers' military duty is still pooled.
- [x] Extend existing targeted orders with resistance/escape, escorted detention and
  appropriate reactions from witnesses and relatives.
  See `src/logic/arrests.ts`: disaffected suspects may run or fight, and join the rebels
  if they stay free for 30 seconds; prisoners are walked to the cells.
- [x] Tie amnesty and reintegration to individual rebels and improved conditions.
  Amnesty now returns each rebel as the same citizen.
  Each rebel remembers island approval when they fled. Amnesty wins back those who see
  at least 5% improvement (all at 10%+, half at 5–10%); afterwards rebels drift home each
  month once conditions improve, four times as readily while Amnesty lasts.
  Keep Arrest/Capture tied to police and Eliminate tied to a staffed Guard Station.

### 10. Complete the effects behind existing edicts

- [ ] Audit costs, durations, cooldowns and eligibility against both references;
  replace estimates where supported and keep uncertainty labeled where not.
- [x] Apply Bribe, Tax Cut and Social Security to actual personal/household wealth.
  Social Security now pays retirees and the unemployed real monthly cash.
- [x] Connect Literacy, Contraception Ban, Conscription and related policies to
  education, births, eligibility and real employment.
  Literacy speeds school learning, the ban raises births, and Conscription drafts actual
  unemployed adults.
- [ ] Connect propaganda, religious restrictions and sensitivity policies to
  personal beliefs, local liberty, service access and security behavior.
  Book BBQ, Inquisition, Prohibition and Conscription now shift personal beliefs;
  propaganda media and sensitivity effects on security behavior remain.
- [x] Make tourism campaigns/events affect real tourist demand, budgets and visits,
  not only aggregate rating/income multipliers.
  Campaigns now change arrivals, guest wealth, budgets, stay length and visits.
- [ ] Test interactions and expiry against the underlying systems, including
  save/load, closed buildings, detained/departed citizens and cancellation.

## P3: Tourism, information and replayability

### 11. Actual tourist simulation

- [x] Expand existing lodging registrations into tourist profiles with origin,
  spending limits, preferences, accommodation choice and a defined visit duration.
- [x] Add visible tourist arrivals, walking, attraction visits, hotel stays,
  checkout and departure through docks/airports.
  Tourists walk from the gateway to their lodging, to attractions, and back to the
  gateway when they check out.
- [x] Track room occupancy separately from citizens physically inside a building;
  make staff, nightly fees and accommodation quality control availability.
  Rooms in use come from guests, limited by staffing; guests pay monthly rates and judge quality.
- [x] Implement attraction reservations, affordability, service ratings and real
  spending. Guests must not increase the citizen workforce.
  Attractions have monthly seats; guests pay class-scaled fees only when affordable.
- [x] Add tourist inspection and navigation from the existing guest silhouettes.
  Registered tourists currently have IDs but no full personal inspector.
  A tourist inspector opens from lodging guest lists or by clicking a walking tourist,
  with lodging and visited attractions linked and Previous/Next browsing.
- [x] Feed completed tourist experiences back into future tourism demand and
  reputation; support different tourist wealth/preferences.

### 12. Spatial information and Almanac depth

- [x] Add Info/View overlays for crop suitability, deposits, pollution, beauty,
  crime, liberty, service coverage, employment and building profitability.
  Overlays cover crime, pollution, beauty, liberty, police coverage, service reach, jobs,
  building profit, soil and ore.
- [x] Add citizen-rating indicators and selection/filter tools.
  The View panel's Citizen ratings row (the manual's info mode) puts a red-to-green
  arrow over every citizen for happiness, respect or any of the nine factors, with
  pleased/middling/unhappy counts and links to the least pleased; the Register adds
  a Happiness column.
- [x] Expand the Almanac with sortable citizen/worker/household/tourist/building
  lists, hyperlinks and navigation history.
  The Register sorts and filters citizens (with job and home), buildings and tourists,
  opens inspectors from names and keeps recently opened entries.
- [x] Add historical charts for population, happiness, finances, production,
  tourism, education, factions and elections.
  The View panel charts five years of population, happiness, treasury, net income,
  production, tourists, education and support; faction trends are in Political history.
- [x] Expand building inspection with wages, rents/fees, upgrades, inventories,
  transport/construction progress and a consistent explanation of inactive states.
  `building-status.ts` gives every inspector one status label plus a list of reasons
  (construction, demolition, edict closure, prerequisites, power, staffing, crops,
  exhausted deposits or forest, full storage, missing raw materials, empty homes),
  each with a suggested fix.
- [x] Add terrain-aware placement guidance for resource/coverage-sensitive buildings.
  Placing a farm, mine, logging camp or wharf shows its site survey in the status bar;
  farms and mines also color each surrounding tile green, yellow or red by quality.
  Placing a service, police, power or polluting building draws rings on the ground for
  its reach (green) or the homes its crime or pollution would spoil (orange), with faint
  rings around existing buildings of the same type.

### 13. New-game setup, leader creation and scenarios

- [x] Expose the existing terrain generator through island seed/size/terrain
  controls and richer resource distributions.
  Island shapes (round, long, crescent, twin, jagged; "varied" picks from the seed) rotate
  with the seed and keep the mountains on land; the starting town is built inland from a
  Dock on the shore nearest the island's heart.
  The New island form chooses the seed, size (small/medium/large), terrain (flat,
  rolling, mountainous) and mineral veins (scarce/normal/rich); saves from another size
  reload the page at that size before opening.
- [x] Add starting population, economic difficulty, political stability and
  scenario modifiers, including explicit sandbox options.
  Difficulty, 20/30/40 founders (one starting farm per 20, as the original scales farms
  with population), stability and a sandbox treasury, kept in the URL.
- [x] Implement leader backgrounds, rise-to-power choices, traits and flaws with
  documented effects on citizens, economy and diplomacy.
- [ ] Add an original playable tutorial introducing the existing bottom HUD and
  progressively teaching the completed management systems.
- [ ] Add original scenarios/objectives, time limits, victory evaluation, scoring
  and end-of-reign summaries; support open-ended play.
- [x] Make developer showcase versus normal play an explicit development option
  rather than the player's default gameplay experience.
  Normal play is the default; the showcase needs `?showcase` or the menu button.

## P4: Polish and release readiness

### 14. Presentation, performance and accessibility

- [ ] Audit existing models against references, footprints, entrances, rotations,
  ghost previews, night lighting and interior anchors. This is refinement, not a
  missing-building-catalog task.
- [ ] Add construction stages, occupational/life-stage character models and
  transport/tourist animations as the corresponding mechanics become real.
- [ ] Complete spatial pollution/beauty feedback and appropriate environmental
  visuals without using island-wide ratings as fake local measurements.
  Working factories, power plants, mines and logging camps now puff grey smoke,
  thicker when fully staffed; idle or unfinished ones stay clear.
- [ ] Profile rendered CPU/GPU frame time, draw calls, shadows, pathfinding spikes
  and memory over long sessions. Current CPU microbenchmarks do not establish FPS.
- [ ] Apply measured instancing/LOD/caching improvements and optional quality
  settings without silently lowering simulation frequency or visual quality.
  Options → Settings offers High, Balanced and Performance graphics (resolution,
  shadows and their detail, smoke), kept in the browser; the simulation is unchanged.
- [ ] Complete keyboard navigation, readable tooltips, accessible controls and
  responsive inspection with larger staff/guest lists; retain the bottom layout.
  Keyboard shortcuts (pause, speed, panels, Options, pan, rotate, zoom) with a help card
  on H or ?.
- [ ] Polish event notices and relevant sound/animation feedback; keep the existing
  music player.
  The notice box now keeps a dated history of the last 40 notices (UI only).
- [ ] Review asset permissions and offline availability, including externally
  hosted edict images; provide reliable labeled failure states.

### 15. Balance and end-to-end validation

- [ ] Maintain focused regressions for each new behavior plus existing rules.
- [x] Add deterministic integration tests spanning construction, employment,
  inventory/hauling, services, elections and save/load.
  `tests/long-run.test.mjs` plays ten years of a normal island through a scripted build
  order with elections and a midway save that must reload exactly. With the easy
  $10,000 start the same build order runs the treasury negative by month 20, a data
  point for the economy rebalance.
- [ ] Run normal-start islands through early, middle and late game rather than
  validating only the developer showcase.
- [ ] Test starvation, labor shortages, bankruptcy, blackouts, closed facilities,
  political losses and recovery strategies.
- [ ] Establish hardware-specific frame-time/memory targets and repeatable
  representative late-game scenarios.
- [ ] Validate production builds and update the manual/play instructions as
  approximations are replaced.

## Recommended implementation sequence

1. Stable building identity and versioned persistence.
2. Persistent citizen profiles, authoritative employment, wages and households.
3. Construction/demolition and roads.
4. Resource inventories, production cycles, teamsters and shipping.
5. Affordability, full happiness, local effects and deeper politics/security.
6. Tourist movement/spending, richer overlays and Almanac history.
7. Leader setup, original tutorial/scenarios and final balancing/presentation.

Profile and test throughout, not only at the end. Introduce migrations or explicit
game-version rules when replacing an aggregate approximation changes saved islands.
For live browser checks, use the user-managed app on **5173**; do not start another
app server or use another port.
