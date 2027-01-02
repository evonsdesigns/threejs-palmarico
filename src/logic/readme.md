# Simulation logic

`game.ts` owns island state, construction, monthly progression and the public `GameSnapshot`.
`building-effects.ts` is the typed per-building mechanics registry; `island.ts` contains pure ratings,
faction, and relation helpers (`calculateIsland`, `relationLabel`, `atLeast`).

## Building identity and demolition

Placement inputs are `PlacedBuilding`; buildings owned by `GameSnapshot` are
`WorldBuilding` with a never-reused numeric `id`. Starting buildings, player
construction and automatic shacks all receive identities from the same allocator.
Operating-option changes retain them. Future persistence must save the allocator
as well as the placed IDs, including IDs consumed by demolished buildings.

Current calculation arrays, resident plans, occupancy and inspector APIs still
use transient array indices. `buildingIndexRemap` translates those indices using
IDs, not building type or location. `demolishBuilding(id)` remaps surviving orders,
inmates, inspection, service history and monthly usage atomically before publishing
state. Completed visits retain their provider ID/type and date even after removal;
their live index becomes `null`, so demolition cannot reset same-month eligibility.
Tourist registrations follow the lodging ID and cannot transfer to a replacement.
Power and financial arrays are recalculated for the edited island.

The bottom inspector provides an inline confirmation without changing HUD layout.
The palace and historic landmarks cannot be removed. Other buildings disappear
immediately, without a construction refund or a demolition fee; laborer-driven
demolition, rubble and abandonment decay remain future work. Affected security
orders are cancelled and their reservations refunded once, without a Swiss skim;
inmates in a removed facility are released with the same citizen identity.
The existing capacity-based planner reallocates homes/jobs, and the scene builds
shacks when housing is short. This does not yet implement household relocation
preferences or persistent employment.

Scene models are reconciled by ID before residents and automatic shacks synchronize.
Removed geometry, lights, fields and navigation bounds are cleaned up. Indoor visits
follow surviving providers; removing the provider clears the pending reward and
returns the citizen to street routines. Graded land stays level and cleared trees
stay cleared, but the former pad unlocks for rebuilding; shared neighbouring pad
corners and tree locks remain protected.

## Industry upgrades

`building-upgrades.ts` lists paid upgrades per building type (`upgradesFor`), with a
cost, optional MW (`power`), output multiplier (optionally per mine resource),
job-satisfaction bonus or forest regrowth multiplier. `PlacedBuilding.upgrades` holds the
installed ids; `buyUpgrade` charges the treasury (construction ledger) once. Output
multipliers apply in `calculate` productivity (powered upgrades only while
`powered[index]`), `calculatePower` adds `upgradePowerDemand` to the building's load,
`citizenJobSatisfaction` adds `upgradeSatisfaction`, and logging regrowth is multiplied by
`upgradeRegrowth`. Saves reject upgrades that do not fit their building or repeat.

Upgrades may also set `outputs` per mine resource, `input` (raw material per load),
`value` (price of the product it makes), `experience` and `pollution`. `productFor` in
`inventory.ts` names what a factory makes from an input: canneries keep fish, pineapple,
coffee and fruit apart, and powered upgrades switch to the dearer product. `exportPrice`
applies export terms and `modifiers.goodPrices`; freighters load the dearest goods first.

## Building policies and media

`building-policies.ts` lists how a building type may be run; the first option is the
default and is not stored in `PlacedBuilding.policy`. `media.ts` works out who each
program reaches and what it does to respect, liberty, fees and party papers.
`pollution.ts` combines fuel and upgrades.

## Building forms

`building-form.ts` answers what a building offers once its type alone does not say: a
Colonial Fort's `development` (museum, dungeon or dig, bought once with `developFort`) and a
condominium run as time-shares. Use `definitionOf` and `effectOf` for jobs, homes, beds and
seats rather than looking the type up in `buildings` or `buildingEffects`.

## Landscaping

`landscaping.ts` lists the plants. They are built and removed at once, are skipped by
`placementConflict` for any building (which uproots them), and are not obstacles for walkers.
`plantingBeauty` gives diminishing returns, up to 10 island-wide and 5 at one spot.

## Names

`names.ts` cleans typed names. `renameCitizen` changes a profile; `places` holds up to 40 map
labels, drawn over the scene by `PlaceNames`.

## Island editor

`?editor` opens `IslandEditor.tsx` over `EditorScene.ts` instead of a game (`?custom=<id>`
opens a saved island). `custom-island.ts` holds the model: `IslandDraft` applies brush
strokes to a `Terrain` (each stroke is one undo step), and tiles change ground only when
their landform does (sea, shore, slope, plain), so paint lasts. Brushes move quickly
through sea level, because docks need a coast that drops off. `foundingProblem` repeats the
opening settlement's site search before play. `island-storage.ts` keeps islands in their own
IndexedDB database. `?normal-start&custom=<id>` plays one: `prepareIsland` in
`scene/launch.ts` must finish before `GameScene` is imported, since the scene builds its
terrain when it is created.

## Climate

`climate.ts` turns the island's `wind` (from the seed; easterly trades on real maps) into
rain and drainage per tile. `cropClimate` feeds crop suitability; `grazing` and
`nextPasture` wear down and regrow ranch pasture.

## Goals, circumstances and score

`rules.ts` defines goals, special circumstances and cheats (`GameRules`, stored
as `state.rules`); `score.ts` computes `reignScore`. `GameState.reckon` records
`finalScore` once, in `reckoningYear` (`rules.years` after 1950). `setupDifficulty` is the score multiplier.
`rules.ts` must not import `game.ts` at runtime, since `setup.ts` loads it first.

## Citizen ratings (info mode)

`citizen-ratings.ts` backs the manual's info mode, where a colored arrow over each
citizen shows how pleased they are with one factor. `citizenRatingIds` are
`happiness`, `respect` and the nine `happinessCategories`; `citizenRating` reads them
from `citizenStatus` (null when a factor does not apply, such as a job for a child).
`citizenRatings` caches every citizen's value per snapshot and `ratingSummary` counts
pleased (60+), middling and unhappy (under 40) citizens, least pleased first.
`ratingColor` runs red through yellow to green. `GameSnapshot.citizenRating` is view
state (not saved); `Residents.syncRatings` recolors the arrows when the rating, month
or population changes.

## Construction sites

`construction.ts` holds construction points, crew allocation, phases and refunds.
With `constructionMode: "sites"` (new normal islands), `place()` adds the building
with `underConstruction: true` and a `ConstructionSite` record (`cost` paid,
`clearing`/`preparation`/`structure` points, `progress`, `priority`, `placedAt`).
The scene passes the number of trees on the footprint; each costs 40 points to fell.
Leveling costs 15 points per tile and the structure `150 + 25·tiles + 12·√price`.
All of these are Palmarico estimates; the strategy guide only states that buildings
have construction points, that experience speeds builders and that leveling does not.

`calculate()` excludes unfinished buildings and returns zeros at their indices, so
they provide no housing, jobs, power, services, beauty, tourism or income and incur
no upkeep. `planResidents`, `reconcileEmployment`, school enrollment, prerequisites
(`missingRequirement`), building-dependent edicts, recruitment and dock arrivals also
ignore them. Roads, automatic shacks, the palace and landmarks never become sites.

`constructionCrews()` assigns the laborers of operating Construction Offices to sites
in queue order (priority first, then placement), at most 8 per site. In individual
employment each laborer is a real citizen, dispatched in `planCitizenAssignments`
through `ResidentPlan.site`; completing a site dwell counts as a shift for their office.
A laborer completes 40 points a month; the office's retained experience multiplies
the structure phase by `1 + skill/10` (up to 2.5×) but not clearing or leveling. With
no working office the palace drafts up to 2 idle working-age citizens (individual
employment) for the first queued site; pooled islands keep an abstract 2-laborer crew.
The scene reports who is physically on a site through `setLaborersOnSite()` (the
transient `laborersOnSite` snapshot field); once it is non-null only those laborers add
points, and `ConstructionCrews.onSite` counts them. Headless games leave it null. Labor is
applied in fifth-of-a-month steps during `advanceTime` and the remainder in
`advanceMonth`, so it is never applied twice; loading resumes from the saved partial
month. Finished sites drop the flag and recalculate in one update.
`cancelConstruction(id)` (and demolishing an unfinished building) refunds
`floor(cost × (1 − progress))`; the Swiss skim taken at placement is kept.
Commute distance does not yet slow construction.

Demolition on crew islands: `demolishBuilding(id)` on a finished building (not a road)
sets `demolishing: true` and queues a `ConstructionSite` with `demolition: true`, no
cost, no clearing or leveling, and `structure = demolitionPoints(type)` (40% of the
build structure points, at least 40). The building keeps operating meanwhile. Crews
and priority work as for any site; when it finishes, `removeDemolished` evicts any
residents (`residentsOf`) and removes the building. `cancelDemolition(id)` drops the
job until work starts; crews wait `demolitionWait` real seconds (`site.wait`) first. A building
placed over shacks lists them in `site.shacks`, cleared one by one as part of `clearing`. The scene wraps the building in scaffolding and clips it down as the job
advances. Roads and `constructionMode: "instant"` islands remove at once. A shack
being demolished never collapses into rubble on its own.

## Families and life stages

`households.ts` holds life stages, family links and monthly demographics for
`lifeMode: "families"` (new normal islands; requires individual employment).
Profiles gain an optional living `spouseId` and historic `parentIds`. A household is
derived, not stored: a married couple shares the lower ID, and an unmarried citizen
joins a living parent's household. `planResidents(…, groups)` houses each household in
the first home with room for all members and splits it only when none fits.

Stages: child under 18, adult, retired from 65. Only adults may hold jobs
(`canWork`), enroll in school (18–64) or receive a job-satisfaction rating; adults of
any age vote and may stand for election. Employment is reconciled monthly so
birthdays and retirements take effect.

`advanceLife` runs after each month: deaths first (risk `0.001 × (age − 60)` per month,
+0.003 with health below 20), then marriages (5% per eligible woman per month, to the
first unrelated single man aged 18–50), then births (2% per couple with a woman aged
18–42, scaled by `populationGrowthMultiplier`, limited by free housing). Rolls use a
deterministic hash of month and citizen, leaving the island RNG untouched. Newborns
take the father's surname. All ages and rates are Palmarico estimates. Immigration
compares jobs with working-age adults. Children are 0.65× scale on the street; retirees
have gray hair, matching inspector silhouettes.

## Housing market, satisfaction and thoughts

`housing.ts` applies when `housingMode` is `"market"` (new normal islands; individual
employment). Homes have an estimated quality (shack 15, bunkhouse 20, tenement 25,
country house 45, house 50, apartment 55, condominium 70, luxury house 90) and a
per-household monthly `rent` (defaults $0–$15, settable $0–$30; shacks are free).
`householdBudget` = 30% of members' wages + savings / 12. `marketHomes` lets the
highest-budget household choose first: the best-quality home with room for every
member at an affordable rent, else a free shack, else members split across shacks.
Households are family groups on family islands and single citizens otherwise.
Homes are owned, not reassigned: `citizenHomes` (saved, citizen ID → building ID) is
kept by `settleHomes`, which `update` runs only when buildings, citizens or the month
change. A household keeps its home unless it is gone or overfull or the rent exceeds
its budget; on the month's turn households move up, richest first, to an affordable
home at least `upgradeMargin` (8) more desirable (any better home for shack dwellers).
Those without a home then choose as in `marketHomes`. `planResidents` takes these
homes (`ownedHomes`) instead of recomputing them.
`shelterShortfall` counts residents left without a home; the scene builds shacks for
them. `collectRent` runs after each month: each housed household pays its home's rent
from members' cash (richest first, never below zero) and the treasury receives exactly
what was paid (`lastRent`).

Abandoned shacks and evictions (saves version 25): after each month `advanceShacks`
marks a shack nobody lives in with `vacantSince`; reoccupying it clears the mark, and
one still empty `shackCollapseMonths` (12) later becomes a `rubble` building, the
manual's "deteriorate into rubble in a year". Rubble houses nobody, has beauty −3,
cannot be built and is demolished for free. Because empty shacks still count as
housing, the homeless move back into them before any new shack is built.
Demolishing a home with residents (`residentsOf`) records an `Eviction` for each;
`citizenStatus` subtracts `evictionRespect` (15), fading to 0 over `evictionMonths`
(12), shown as "Evicted from home". Evictions older than a year are dropped.

`housingSatisfaction` equals home quality (0 when homeless) and adds
`(satisfaction − 40) / 6` to personal respect and election support. `thoughts.ts`
lists up to six first-person reasons: needs below 35 (noting when no operating
service exists), homelessness or unaffordable better housing, unemployment, low or
good pay, schooling and overall respect. All values are Palmarico estimates.

## Maintenance, neighborhoods and paid visits

Homes take a `maintenance` level (`low` −10 quality, upkeep ×0.5; `normal`; `high` +10,
×1.75) and an `amenities` upgrade bought once for half the home's price (+15 quality,
upkeep ×1.25). `homeQuality` combines them (shacks cannot be improved) and drives
housing satisfaction; `buildingUpkeep` applies the multipliers.

`neighborhood.ts` computes each home's surroundings within 40 world units with linear
falloff: crime from shacks 2, bunkhouses 3, tenements 8, pubs and cabarets 4,
nightclubs 6, casinos 8, docks 3, minus staffed policing within 60 units (police 25,
guard station 6, army base 10); pollution from building pollution plus operating
factories (3–6); beauty from building beauty; and liberty pressure from staffed police
10, guard 5, army 12, armory 4 and any prison 6. Respect changes by
`−crime/4 + (beauty − pollution)/5 + liberty × 0.15`, clamped to ±8, and household
choice ranks homes by `quality + environment/2 − crime/2 + liberty/5`. Results are cached
per buildings-and-operation pair.

With `paidServices` (new islands), `services.ts` prices pubs ($1), restaurants ($2),
gourmet restaurants ($4), cabarets and nightclubs ($3), movie theaters and sports ($2),
casinos ($5), conservatories ($3) and tourist shops; markets, clinics, hospitals and
churches are free. Prices are settable $0–$10. `citizenServiceBlock` refuses visits a
citizen cannot afford; `completeCitizenService` moves the price from the citizen to the
treasury once and records `serviceReceipts` by building. `calculate()` reports the old
estimated visitor receipts (`serviceIncomeEstimate`) so the monthly balance drops them.
Thoughts mention neighborhood crime, pollution, police presence or beauty, and services
the citizen cannot afford. All values are Palmarico estimates.

## Factions of people and per-voter elections

On market-housing islands `politics.ts` derives each adult's belief strength 0–1 per
faction from their situation (unemployment, wage, cash, shack or homelessness, schooling,
security job, birthplace, home pollution, age, overall respect) plus a stable hashed
disposition. Strength ≥ 0.5 is membership. `deriveFactions` sets each faction's share to
its members over all memberships, its respect to half the policy-based standing from
`calculateIsland` (kept in `baseFactions`) and half the strength-weighted personal respect
of its members, and its leader to the strongest member (`leaderId`, `members`). `update`
re-derives after recalculation or when citizens, profiles, jobs or the month change, always
from `baseFactions`, so blending never compounds; loading re-derives too. `voterLean` is
60% personal respect and 40% the respect of the voter's factions; `electionTally` counts
adults not in prison whose lean is at least 50, and `electionSupport` returns that share.
Weights are Palmarico estimates.

## New-game setup

`setup.ts` reads `seed`, `size`, `terrain`, `minerals`, `difficulty`, `population`,
`stability` and `sandbox` from the page URL (invalid values fall back to seed 1959,
medium, rolling, normal minerals, normal, 8 citizens, normal stability). Sizes are 192,
256 or 320 tiles across. `Terrain.generate(seed, size, { style, minerals })` scales the
coastline radius and the massif positions with the size (the 256-tile rolling island is
unchanged); `shape` (`islandShapes`: round, long, crescent, twin, jagged) swaps the round
coastline distance for its own outline in a seed-rotated frame and moves the massif,
ridge and range onto that shape's land (`shapeForSeed` picks one for "varied" setups); `flat` lowers hills to 45% and the massif to 35%, `mountainous` raises hills
to 160%, the massif to 130% and adds a south-eastern range; `minerals` sets the vein
density (scarce 1.75, normal 3.5, rich 7 per 10,000 tiles). A save from another size is
parked in IndexedDB (`writePendingLoad`) and the page reloads with that `size`, then
`takePendingLoad` opens it once the scene is ready. The scene generates terrain, starts with `startingMoney` (difficulty,
sandbox $1,000,000, or the development $100,000 when no difficulty is chosen) and passes
`population` to `initializeIsland`, which then creates that many founders (the first
college-, the second high-school-educated) with needs, jobs and couples. Stability adds a
base approval (±10) and rebel (∓0.02) modifier. The developer showcase now needs
`?showcase`.

## Island history

At each month close `islandHistory` (60 months, version 21) records population,
approval, treasury, the month's ledger net, goods harvested, tourists, the schooled share
of citizens and election support. `HistoryChart` draws one statistic as a single 2px line
with a hover crosshair and readout, min/max and date labels, a midline, a zero line for
net income and a table view.

## Registers

`registers.ts` builds one row per citizen, building or tourist with typed columns
(`registerColumns`) and the ID the HUD needs to open an inspector: citizen ID, building
index or tourist ID. `sortRegister` filters by every word of the text cells and sorts
by text or number with a stable ID tie-break; `columnAverage` feeds the footer.
`hud/Register.tsx` only builds rows while it is open and keeps its view in module
state, so it survives the Almanac unmounting during inspection.

## Leader dossier

`leader.ts` defines backgrounds, rises to power, traits (up to 2) and flaws (up to 2)
as `LeaderEffect`s. `applyLeader` folds a dossier into the base modifiers once:
faction respect, approval, liberty, crime, tourism, protest and rebel chances and
monthly income add; tourism income, export price, cost, education,
factory upkeep, crime rate and productivity multiply; and `outputMultipliers` scale
`buildingProductivity` for particular producers (farms and ranches, mines and logging
camps, factories). Optional modifiers (`wageCap`, `noColleges`, `honest`, `democracy`,
`fraud`, `churchNeed` and so on) stay absent unless a choice sets them; `democracy` scales
the cost of refusing elections and `electionGap`. U.S. and Soviet relations shift once (`leaderRelations`) rather than through
`superpowerAdjustments`, which drift relations every month. `GameState.setLeader`
validates with `leaderProblem`, applies it only once, adds
$1,500 per flaw to the treasury and stores `leader` (saves version 23). The scene reads
the dossier from the URL (`background`, `rise`, `traits`, `flaws`).

## Food stocks and hunger

`food.ts` runs on market-housing islands after rent each month. `restockPantries`
spoils stored meals (×0.8), adds each farm, ranch or wharf's meals at its productivity
(cap 40) and lets staffed markets buy from the nearest producers (cap 80). Completed food
visits eat one meal (`mealsEaten`); a restaurant's comes from the nearest stocked pantry
(`pantryFor`). `citizenServiceBlock` refuses a
visit when there is none. Food satisfaction decays 1.75× faster on these islands.
`advanceHunger` has everyone who did not eat out last month take a meal from
the nearest stocked pantry, hungriest first; whoever finds none loses 22 food on top. It
counts hungry months below 15 (`profile.hunger`; a fed month takes one off), each costing 10
respect (at most 40), removes 8 health per hungry month and, after two grace months, kills with a monthly risk
of 15% per extra month (+10% for children and elders, cap 60%). The starved leave the
island, spouses are widowed, and `foodReport` records produced, eaten, stored, unfed, hungry,
starved and `famine` (`isFamine`: new food feeds under 70% of the island and little is stored,
until it feeds 90%), which warns once and has the adviser speak (`src/sound/advisor.ts`). Saves are version 22 (`foodStocks`, `mealsEaten`, `foodReport`).

## Info overlays

`overlays.ts` scores any spot 0–1 (good = 1): crime `1 − crime/15`, pollution
`1 − pollution/10`, beauty `0.35 + beauty/12`, liberty `1 − pressure/12` (all from
`neighborhoodAtPoint`, the same model as home neighborhoods), police coverage
`coverage/0.6`, services (the mean over the four needs of nearest-operating-provider
reach, full within 40 and none beyond 160), jobs (`jobs / (jobs + housing)` within 90;
0.5 with neither), profit (`0.5 + profit/600` under a building, `null` and undrawn
elsewhere), and per-tile soil or ore scores. `overlay` in the snapshot (UI only) selects
one; the scene draws one translucent square per two tiles of land, recoloured whenever
the overlay, buildings, staffing or selected crop change.

## Individual tourists

On market-housing islands `tourism.ts` replaces the aggregate tourism estimate. Each
month: departing guests (stay over, or lodging gone) move `tourismReputation` 25% toward
their average satisfaction; arrivals accumulate in `tourismCredit` at `3 × staffing` per
Dock and `8 × staffing` per Airport, times tourism rating / 100 and reputation / 60 (at
least 0.3). Each arrival rolls a class (airports bring wealthier guests), budget
($150–$260, $420–$720, $1,200–$2,600), stay (1–3 months) and origin, and takes the best free
room of its class or is turned away. Staying guests pay the lodging's monthly rate
(times the tourism income policy) and visit up to two of the best affordable attractions
with seats left (`capacity × staffing × 2` a month); fees are quality / 5 scaled 0.6×, 1× or
2× by class. Satisfaction averages lodging and attraction quality (25 when nothing was
affordable). `calculate()`'s `tourismIncome` is replaced by actual receipts, booked as
tourism. `tourismFlow` drives the scene's tourist walkers (gateway to hotel, hotel to
attraction, and on checkout hotel back to the nearest gateway of the kind they arrived
through). Each guest keeps their last ten attraction `visits`. `inspectedTourist` (UI only,
closed when the guest leaves) drives the bottom-panel `TouristDetails`, opened from lodging
guest lists or by clicking a walking tourist. Version 20 saves visitors, credit and reputation. Estimates throughout.
`campaignEffects` applies active campaigns: the ad campaign multiplies arrivals by 1.5,
budgets by 1.5 and shifts the class roll +0.15; Spring Break multiplies arrivals by 1.3,
and makes many arrivals `spring-breaker`s (one month, budget class, riot damage once
`riotCrowd` are present); the World Geographic Package brings `eco-tourist`s. Each kind has its favourites; Mardi Gras allows three visits a month. With
individual tourists `tourismIncomeMultiplier` no longer raises prices.

## Foreign aid and allied bases

`diplomacy.ts`: aid edicts start an `aidProgram` ($250 a month for 12 months, booked as
aid, skipped in a month when donor relations are below 35) and, with individual
employment, bring settlers (two college-educated for U.S. aid, four uneducated for
Soviet aid). A trade delegation may add a `TradeDeal` (one export's price ×1.15–1.65 by relations, or
construction ×0.85, for 36 months, applied by `applyDeals`), bring educated settlers, or add relations and a `buildingGrants`
entry (clinic or high school) that makes the next placement of that type free. Alliance
edicts add nationalist −10; each month the rival superpower loses 1 relation.
`pendingAllyBases` lists alliances without a base; the scene finds open land near the
palace and calls `placeAllyBase`, which adds a finished `army-base` with `ally` set. Allied
bases are always fully staffed by foreign troops (15 soldiers), take no islander jobs,
wages or upkeep, show the ally's flag and cannot be demolished. Version 19 saves aid
programs, grants and the base's ally. Amounts are estimates.

## Gunboats and demands

`advanceGunboats` keeps the month each power's ships arrived: they come below 20, leave at 25
and invade below 10 after six months. A rival's base keeps a power away, and the Soviets need a
base of their own. `scene/gunboats.ts` sails them on a ring outside the outermost land and
shoals (`patrolRing`), giving way to freighters and to each other. `newDemand` has an ally with
a base ask for praise, distance from its rival, a garrison or a factory or housing block;
`settleDemand` rewards it or adds to `rentCuts`, each of which keeps three quarters of the rent.

## Battles

`battles.ts` settles a battle the month it begins (`rebelAttack`, `coupAttempt`, `landing`)
and `settleBattle` in `game.ts` applies it `battleMonths` later: loot, the fallen, mutineers
fleeing to the rebels, or the end of the reign. Rebels rest for `lullMonths` after one, and
none are captured while it lasts. An attack by rebels fails if half have since come home.
Only islands with personal politics have battles; others keep the instant outcomes.

`scene/battles.ts` draws it from `battleProgress` alone (closing in, firing, then retreat or
cheering), so nothing about the scene is saved. `Residents.battleRoutes` finds the walks,
and fighters who are citizens are held out of the street crowd meanwhile.

## Upkeep

`buildingUpkeep(building, upkeepScale(state))` is what a building costs a month at full staffing.
`upkeepScale` is `townUpkeep` plus `upkeepGrowth` for every `upkeepStep` people; islands with pooled
employment pay the listed upkeep. `treasuryDrain` in `ledger.ts` finds recurring losses for the
half-yearly notice. The rates are estimates.

## Weather

`weather.ts` rolls rain, droughts, tropical storms and hurricanes each month from the island's
random `weatherSeed`, by season; anything worse than rain waits out the first year. The event in
`state.weather` changes output (`weatherOutput`), tourist arrivals and the freighter schedule while
it lasts. Hurricanes are announced a month ahead. In a storm's second month `stormDamage` flattens
shacks into rubble, resets lost crops and closes workplaces until `repairedAt`; repairs are booked
under `storms`. Islands with `weatherSeed: null` have no weather. `scene/weather-effects.ts` draws
it all from the state. Odds and damage are estimates.

## Sound

`src/sound/cues.ts` holds the rules: `cuesBetween` turns a change of state into sounds, `ambience`
sets the steady ones from the surroundings and `calls` the wildlife. `synth.ts` makes every effect
with Web Audio; only the Almanac uses recordings (`public/sounds/fx/`), and it is synthesized
without them. `game-sound.ts` plays them. The scene reports hammer blows, shots and horns. Nothing
here touches the simulation.

## Banks

Each bank's `bankMode` is `interest` (default; staffed interest banks share
`min(300, 1% × treasury × their staffing)`), `urban-development` (`buildingCost` adds
`min(0.2, 0.1 × staffing)` to the construction-office discount) or `offshore`
(`tourists × $3 × staffing`). Bank income is booked as "Bank income". `transferToSwiss`
needs a staffed bank, moves whole dollars from the treasury to `slushFund`, books them as
Swiss transfers and logs the decision; it is separate from the permit skim. Estimates.

## Street crime

`crime.ts` runs after rent on market-housing islands. Each housed resident with cash is
robbed with chance `min(0.25, neighborhood crime / 150)` (at most eight incidents a month).
The thief is the nearest unemployed, free, working-age citizen with respect below 30, or
an outsider if none. `policeCoverage` at the victim's home is `0.6 × staffing` per police
station and `0.15 × staffing` per guard station with linear falloff over 60 units, capped
at 0.9; a solved case recovers the $2–$10 and adds to the thief's `crimes` record, an
unsolved one moves the cash to the thief. Unsolved victims lose 6 respect for that month
(`crimeAdjustment`, also in election support) and think about it. `crimeLog` keeps the last
40 incidents; version 18 saves it. Values are estimates.

## Edicts on people

On personal-politics islands, Social Security (`socialSecurityPayments`) pays retirees and
students `pensionShare` of the average wage each month after rent, moving the cash from the
treasury (booked as edicts) to their profiles. Conscription (`advanceDraft`) calls up one
person for each empty post at guard stations and army bases, the jobless first and then the
worst paid, whatever their schooling, for `draftMonths`; `CitizenProfile.draft` records the
post and the end of the term. Draftees with respect below 40 may run (`draftDodging`), and
those serving are 1.5 times as likely to join the rebels. Book BBQ halves intellectual belief, the Inquisition adds
+0.15 religious and −0.15 intellectual belief, and Prohibition adds +0.1 religious belief.
Literacy Program and Book BBQ already act on school learning through
`educationMultiplier`; the Contraception Ban raises births through
`populationGrowthMultiplier`; Bribe and Tax Cut move real cash. Amounts are estimates.

## Rebels, strikes and coups

On personal-politics islands `unrest.ts` replaces the anonymous rebel count and the
instant coup check. `rebelRecruits` (5% monthly chance, plus rebel and protest policy
modifiers, at most two) picks adults with personal respect below 20 who belong to a
faction whose respect is below 40, are not detained or targeted, are not heretics and
have no children under 18; they leave `citizenIds` for `rebelBand`, keeping their profile.
`rebels` mirrors the band's size. Each month `(military + police) / 6` rebels are captured
(oldest first); a band larger than the army raids `(rebels − military) × $15` (booked as
raids); ten or more rebels outnumbering soldiers and police two to one overthrow the
regime. `advanceUnrest` raises strike pressure by `(unhappy share − 0.3) × 200` (at most
40 a month, so a warning at 60 always comes first) and starts a two-month general strike
at 100 (`productivityMultiplier` × 0.6 through `effectiveModifiers`); calm months lower it
by 15. Coup risk grows by `(25 − militarist respect) × 2 + 5` while militarists are below
25 with an army of at least 3, with warnings at 50 and 80; it falls by 10 otherwise and
ends the game at 100. Rebellion runs before emigration each month. Amnesty returns the
band as citizens; refusing an election adds strike pressure, which
then no longer fades: each refusal beyond the first adds 10 a month however content people are, each
raises the respect below which people march or rebel by 8, and after two any faction takes up arms. The scene draws a hideout
of up to six tents at the jungle tile farthest from the palace. Version 17 saves the band
and unrest meters.

## Political history

`history.ts` keeps `politicalHistory` (support and rounded faction respect at each month
close, 24 months), `electionHistory` (every result, last 20) and `policyLog` (edicts issued,
security orders, cancellations, refused petitions, fair or rigged ballots; last 30).
`supportShift` compares the last three months: the support change, the three factions
whose respect moved most and the decisions logged in that window. Version 16 saves these.

## Immigration and emigration

On market-housing islands `migration.ts` replaces the old approval threshold.
`islandAttractiveness` scores 0–100 from open vacancies (20 points each), average wage
against $9, free rooms in rented homes (12.5 points each), average citizen wellbeing and
approval, weighted 30/20/15/15/20. `gatewayCapacity` is 2 for a staffed Dock (1 unstaffed,
so labor shortages cannot block immigration), +3 for a staffed Airport, +1 for an open
Immigration Office, 0 if the office is closed, and 1 if the island has no gateway.
`expectedArrivals = capacity × clamp((score − 40) / 40)` × growth policy accumulates in
`immigrationCredit`; whole immigrants arrive through the existing dock arrival path.
After rent, `emigratingHouseholds` lets a household leave (25% monthly chance, at most two
households) when every adult's personal respect is below 25 and someone lacks a job or a
proper home; detained members or pending security orders keep it on the island.
`lastMigration` records the score, capacity, arrivals and departures for the Almanac.

## Land and resources

`resources.ts` turns a placement survey into stored site data. The scene samples tiles
(type and average corner height) before grading and calls `place(…, trees, survey)`:
farms get `soil` suitability per crop over the footprint and its field ring (terrain
preference table, coffee rewarded for altitude, other crops penalized above ~6 units,
water and rock unusable); mines get `deposit` reserves in loads from rock share and
altitude with deterministic positional noise (gold squared, so rarer), plus a seam of
up to 1.2× the mineral's scale from any `ore-veins.ts` vein under the survey (veins are
seeded per island on open, dry, non-rock land at least 14 tiles apart — iron 45%,
bauxite 40%, gold 15% — stored in the terrain save and drawn as small gray stones); logging camps get
`timber` (trees within 40 units, excluding the footprint); wharves get `fishing` 0.5–1.5
from water share and depth in front; ranches start with 6 `livestock`.

`siteYield` multiplies production in `calculate()`: farms `0.5 + soil[crop]` (zero before
`cropReadyAt`), mines 1 while the chosen ore remains, logging `min(1, timber / 2)`, wharves
their fishing quality, ranches `min(1.5, livestock / 12)`. Buildings without survey data
(showcase, tests) keep the base rate. Changing a surveyed farm's crop sets `cropReadyAt`
3 months ahead. `advanceResources` runs each month: mines subtract last month's output
from the chosen reserve (with a notice when exhausted), logging camps fell 2 trees per
load, each coming back as an entry in `saplings` (0–1, oldest first) that matures in about `regrowthMonths`, and staffed ranches grow herds 15% (at
least one animal) up to 20. The scene's `syncForestry` keeps the visible trees within
reach of each camp equal to its timber, removing the nearest when felled and drawing its
saplings at their size where trees were felled (deterministic free tiles otherwise). All values are Palmarico estimates.

Farm yield is also multiplied by `1 - fieldTrees`, the share of a farm's plot under trees. The scene
lays out the fields (`syncCropFields`) and reports it through `setFieldTrees`. `Terrain.scar` pits
the free ground around iron and bauxite mines every third month; scars save with the terrain.
Marked trees save as `marked` on the tree; `Residents` sends laborers and calls `onFelled`.

`aptitude.ts` holds who suits which work and study, rolled from the citizen id so it needs no saving.
`citizenCraving` in `thoughts.ts` picks the bubble over a head. `scene/close-up.ts` draws the round
window into a corner of the main canvas, copies it out, and the main view then paints over it.

## Treasury ledger

`ledger.ts` defines the categories. `GameState.note(category, amount)` records each
treasury change just before the `update` that applies it; `update` folds the notes into
`ledger.entries` and books any unexplained remainder as `other`, which tests require to
stay empty. `calculate()` returns `balanceBreakdown` (grant, tourism, interest, aid,
policy costs, wages, upkeep, export and visitor estimates, and other building income
including rounding) whose parts sum to `balance`. At month end `advanceMonth` books those
parts, replacing estimated exports with actual freighter and air-cargo sales plus
imports on inventory islands, dropping estimated visitor receipts where visits are paid,
and booking raids; rent follows. `closeLedgerMonth` then records the closing balance in
`ledgerHistory` (twelve months) and opens the next month at the current treasury, so
`opening + Σ entries = closing` for every month. Initialization opens the books without
booking the starting grant.

## Inventories, hauling, imports and exports

`inventory.ts` runs the monthly goods cycle when `economyMode` is `"inventory"` (new
normal islands). `calculate()` reports each building's export portion of gross income
(`buildingExportIncome`, `exportIncome`); inventory islands subtract it from the monthly
balance and are paid only by actual sales, so revenue is credited exactly once.

1. **Harvest:** each producing building adds `productivity` loads to its own stockpile
   (limit 8). Food crops and fish stock only the surplus after islanders eat. Full storage
   pauses production and is reported in `goodsFlow.fullStorage`.
2. **Process:** factories convert stocked inputs into their product one load for one,
   up to `2 × productivity` (×1.25 when powered), limited by 8 loads of output storage.
3. **Haul:** gateway yards first send imported inputs to factories; then producer and
   factory stock goes to the nearest factory that uses it, light valuables
   (jewelry, cigars, gold) to an operating Airport (12 loads), and everything else to
   a Dock (120 loads). Teamster's Offices carry `8 × 3` loads per full crew (×1.5 sweatshop, ×0.8 easy-does-it). A trip
   costs `1 + distance/150` load-efforts. The monthly allocator moves each load once,
   so goods cannot be collected or delivered twice. A producer still full afterwards sends
   one of its own workers with up to 1 load-effort (`route.self`); a gateway's crew does too.
4. **Trade:** each operating Airport sells up to `6 × staffing` loads a month at a 10%
   freight fee and flies in gold for factories set to `importInputs`. Every 3 months a
   freighter calls at each operating Dock, buys up to `60 × staffing` loads and
   delivers ordered inputs. Imports cost 25% over the export price, are limited by
   treasury funds and remaining input storage, and wait in `inbound` until hauled.

Each month also records `goodsFlow.routes` (source, destination, good, loads). The
scene's `Carts` sends up to three teamster trips per route: from the nearest staffed
Teamster's Office (capped by its teamsters) to the source, loaded to the destination and
back, along the residents' road-aware path (straight line if none). A `self` route is a
round trip by one of the producer's own workers. `initializeIsland` accepts the starting
`starterOffices` (Construction Office, Teamster's Office) after the dock and opens them
with `starterOfficeSlots` (4) jobs each, and one or more farms after the palace:
`starterFarmCount(population)` gives one farm per 20 founders (founders are 20, 30 or 40,
default 30, as `setup.ts` `startingPopulations`). And `Freighters` sends a ship to each staffed
Dock when `lastTrade.freighter` is set, and a liner or yacht when `tourismFlow` has guests
landing or leaving there (`TouristWalkers` wait for `passengersDue`). Both are visual only, cleared on load, and never
replay the loaded month. `ShipLoading` walks up to four free teamsters (else two
dockworkers) from yard to deck while `Freighters.visit(dockId)` says a ship is in, also visual only. New islands start with a finished, free Dock on the nearest
shore (east, south, west, then north); `initializeIsland` accepts it as an optional
third starting building so islands without a usable shore still start.

Prices reuse the aggregate per-load values: crop revenue, logs $160, fish $110, mine
prices, and products at a typical input price plus the factory's value added. Ranches,
markets, tourism and services keep their existing income. Demolition discards a
building's stock. Hauling capacity still uses straight-line distance, not the drawn route.
All limits, rates, timings and prices are Palmarico estimates.

## Roads and pedestrian travel

`placeRoadTiles` and `removeRoadTiles` process whole stroke batches. Paving deduplicates
existing tiles, rejects building overlaps or an unaffordable batch before allocating
identities, and charges construction policies once per new tile. Removal reuses
the same reference-remapping logic as demolition and never refunds construction.
The scene validates sequential grading on a terrain clone before committing a
stroke, keeping live pads unchanged on rejection.

Roads are optional walkable surfaces, not obstacles or required connections.
Residents and dispatched officers use weighted routes when roads can improve
travel time; distant irrelevant roads do not disable the direct-path shortcut.
Road-aware smoothing preserves paved corners. Movement integrates road/off-road
time at tile boundaries, with an estimated 1.5× road speed. Collision avoidance,
water/cliff restrictions and paused movement are preserved.
Road surfaces render in one instanced batch; invisible individual models retain
accurate inspection bounds. Dragging paves gap-free cardinal tiles, Shift-dragging
removes only roads, and cancellation restores camera controls. Road price ($10)
and speed are estimates; laborer-driven construction, carts and real hauling remain
future work.

## Versioned saves

`game-save.ts` persists authoritative simulation fields and private identity
allocators, partial-month time, warning state and permanent policy modifiers.
`GameState.restoreSave` validates before changing state and recalculates economy,
staffing, power and political ratings; derived arrays are not trusted input.
Tourist registrations must match recalculated accommodation counts.
`world-save.ts` defines version 23 of the complete JSON island format, including
terrain heights/types/locks, surviving tree appearances, camera/daylight/grid state
and resident/officer routines. Unknown versions and fields, broken dimensions,
duplicate IDs, invalid references, overlapping buildings and out-of-bounds routines
are rejected. Overlap validation indexes occupied tiles rather than comparing
every pair of buildings, keeping large road networks practical to save.
Version-1 files explicitly migrate to version 23: profiles receive
deterministic adult names/ages, a migration-date arrival record and zero cash.
Historical bribes/tax cuts are not replayed; version-2 profiles keep their names,
dates and cash. Both formats preserve pooled operation until explicit conversion,
so migration cannot unexpectedly change staffing, tourist registrations or wages.
Version-3 files keep their employment mode, wages, jobs and profiles, adding empty
dismissal history. Version 4 validates open-job limits and two-year reapplication
restrictions, including the identities of demolished former employers.
Version-4 files migrate with empty recruitment queues and zero paid overseas hires,
preserving wages, cash, jobs, routines and dismissal history. Version 5 persists
quoted recruitment fees, inbound orders and historic arrival docks. Loading does
not charge a fee, deliver a recruit or pay salary; arrival waits for a calendar tick.
Version-1–5 files preserve legacy monthly education credits, adding empty school
assignments. Version 6 persists attendance mode, enrollment, individual learning
progress, the last completed class month and pending indoor school visits. Mode
conversion is explicit and confirmed; loading never awards a class or degree.
Versions 1–6 retain legacy assigned-month professional experience on migration.
Version 7 persists the work-experience mode, last practiced month and pending
indoor shifts. Mid-shift loading preserves remaining dwell and does not award
experience or pay wages. Confirmed work conversion preserves existing skills,
cash, jobs, school enrollment and learning.
Versions 1–7 migrate with `constructionMode: "instant"` and no sites; legacy files
cannot smuggle in unfinished buildings. Version 8 persists the construction mode,
each site's paid cost, phase points, progress, priority and placement month, and the
`underConstruction` flag. Versions 1–8 migrate with `lifeMode: "adults"` and reject
family links. Version 9 persists the life mode and validates mutual, living, adult
marriages, parent identities and that children exist only on family islands.
Versions 1–9 migrate with `economyMode: "aggregate"`, no stock and no trade history.
Version 15 adds the immigration credit and last month's migration report.
Version 14 adds farm soil and replanting dates, mine reserves, logging timber,
fishing grounds and ranch herds to buildings.
Version 13 adds the treasury ledger and its twelve-month history; older files open
fresh books at their saved treasury.
Version 12 adds home maintenance and amenities, visit prices, the paid-services flag
and visit receipts; older versions load with paid services off.
Versions 1–10 migrate with `housingMode: "capacity"` and reject rents. Version 11
persists the housing mode, last month's rent and each home's rent setting.
Version 10 persists stockpiles, gateway import yards, factory import settings, the
next freighter call and the last freighter/trade summaries, and validates that stock
sits only in finished storing buildings within their limits. Validation requires every flagged building to have exactly
one unfinished site (and vice versa) and rejects workers, prisoners, security orders,
recruits or indoor residents at an unfinished building.
Roads use ordinary durable building records with 1×1, grid-centered footprints;
loading validates their coordinates and preserves routes without recharging paving.

Timed effects, treasury, routes and reservations remain intact. Future changes need explicit
migrations rather than silently guessing missing data.

Residents use a saved local RNG instead of global `Math.random`. Walking paths,
remaining indoor wait, pending service reward and dispatched unit positions/paths
are restored without another payment or a free service completion. Navigation
caches and decorative interior crowds are reconstructed. The scene validates state
and prepares replacement models before replacing the island; model elevations,
terrain pad locks, cleared trees and daylight are retained.

`save-storage.ts` uses IndexedDB (three manual slots and a separate autosave),
writing the island and slot header in one transaction. Header listings do not read
every full terrain. The existing HUD hosts the game menu; import/load and overwrites
require confirmation. File import is limited to 16 MB. Autosave captures after a
calendar update and every third month, not every render; loading does not immediately
overwrite the autosave. Storage denial/quota/load errors are visible, not successful
fallbacks. The autosave preference uses a small browser-local setting.

The snapshot exposes `buildingStaffing`, `buildingPayroll`, `buildingOperation`, `buildingIncome`, `goods`, `powered`, `power`, `ratings`, `educated`,
`factions`, `superpowers`, `tourists`, `tourismIncome`, `military`, `police`, `jailCapacity`, `rebels`,
`nextElectionYear`, `gameOver`, `activeEdicts`, `edictCooldowns`, `issuedOnce`, and `jailUsed`. `missingRequirement(type, state)` serves the construction menu and
`buildingCost(type, state)` includes construction-office discounts and active edict price modifiers. `game.issueEdict(id)` / `game.cancelEdict(id)` return `null` on success or an explanatory error string; active effects, expiry, cooldown and once-only state are in the snapshot.

## Citizen-targeted edicts

`selectEdictTarget(id)` arms a People Edict without payment; passing `null`
cancels. `issueEdict(id, citizenId)` requires a currently valid citizen for every
People Edict and atomically rechecks requirements and funds before payment.
`citizenIds` remain stable across population changes; departed IDs are never
reused. `targetingEdict` tracks the armed action, `lastCitizenEdict` records its
confirmed target, and timed bribes store their `citizenId` in `activeEdicts`
so their repeat restriction applies per person. `inspectCitizen(id)` opens the
citizen inspector; map clicks and the population readout provide access.
Construction, citizen inspection and building inspection are mutually exclusive.

Only Bribe and Heretic apply immediately. Arrest and Capture reserve a cell and
dispatch police from a staffed Police Station; Eliminate dispatches a soldier
from a staffed Guard Station (guard tower), not an Armory or Army Base.
`citizenOrders` holds stable targets, source facilities, reservations and progress.
The map simulation walks a uniformed unit along safe resident paths and reports
arrival through `completeCitizenOrder`. Calendar ticks alone never execute orders.
One unit operates per source facility, with further orders queued. Units chase
moving citizens, wait outside occupied buildings, and visit the detention facility
for an imprisoned elimination target. Unreachable routes retry with a visible
blocked status; lost staffing or prison capacity pauses the order.
These dispatched units remain facility-based visual proxies, not the individual
employee identities used for staffing and payroll.
The citizen inspector shows progress and offers cancellation. Payment is reserved
once on confirmation; cancellation or target emigration refunds it. Any Swiss skim
is settled only on successful completion, preventing cancellation from creating
money. Orange map tags distinguish pending orders from completed personal effects.

`prisoners` is the authoritative list of detained citizens, their facility and
release month. `jailUsed` and `jailReleases` are derived compatibility readouts.
Arrest requires a staffed prison cell; Capture requires a fort developed as a dungeon,
which holds `dungeonCells` × staffing. They cannot borrow capacity from each other or detain the same person twice.
Prisoners are hidden from street routines and interior crowds, cannot emigrate,
and are removed from available labor. Legacy aggregate educated worker pools scale
with the available population share. Individual mode keeps actual qualifications
and clears the detained citizen's workplace instead.
Existing inmates remain detained when staffing drops, but new admissions stop
when their own facility has no staffed free cells.

The official manual's edict table specifies seven years for Arrest and three for
Capture. The strategy guide describes variable arrest outcomes; this version
uses the manual's fixed terms and successful detention once the officer arrives.
Sentences begin at completion, not at order time. Sentence expiry
restores the same citizen and model. Open the Jails exiles the actual detainees.
Eliminate removes exactly the selected identity, recalculates population, and
discards that citizen's personal effects.

`citizen-profiles.ts` defines stored personal names, birth/arrival dates, birthplace
cash, education and retained profession experience, keyed by stable citizen ID. Starting residents are generated adults born
in Palmarico; new arrivals are generated adults born overseas. Names and dates
remain stable, age follows the calendar, departed profiles are removed and detention
preserves the profile. Families, children and retirement are not yet simulated;
personal rent and service charges are still pending.

## Individual employment

New normal islands use `employment.ts`: each citizen has at most one persistent
workplace, linked by durable building ID. Qualified applicants consider wages,
commute distance and service/job quality; existing jobs remain unless a meaningfully
better vacancy appears, the workplace closes/disappears, or detention prevents work.
Actual worker counts determine staffing, power, production and service capacity.
Street routines and inspector staff lists use those same assignments.

`citizenAppearance(id, profession)` shares occupational shirt colors and farmer
hats between street residents and bottom-inspector silhouettes, including service
guests who work elsewhere. Skin/body variation remains keyed by citizen ID.
Existing torso, sleeve and skirt meshes switch shared materials when jobs change;
no extra meshes or draw calls are introduced. Loading derives clothing from saved
jobs, and unemployment restores personal casual clothes. Medical, clergy,
police/prison, military, office/media and teaching palettes are original Palmarico
color cues; specialized profession geometry and life stages remain future work.

Monthly payroll is deducted once from the treasury and paid once to each assigned
worker's stored cash. New normal islands gain one experience month in the current
profession only after a completed indoor work shift, capped once per calendar
month across all employers and professions. Walking, unfinished shifts and
interrupted assignments earn nothing. Closure, demolition, dismissal and detention
cancel pending rewards; pause stops dwell. Experience survives changing jobs.
This growth rate is a Palmarico estimate, not a recovered original-game formula.
Versions 1–6 and the showcase retain assigned-month accrual until confirmed work
conversion. Wages are editable from $1 to $50 in the bottom inspector.
Default wages (uneducated $6, high school $9, college $12) and recruitment-score
weights are Palmarico balance estimates, not recovered original-game formulas.
Salary payment is not attendance-dependent. Actual assigned employees' profession-specific experience does
improve completed citizen service visits: each worker's credit is capped at 60
experience months, then averaged across staff, adding one quality point per four
average months (maximum +15, final quality capped at 100). These are balance
estimates, not recovered original-game formulas. Novices dilute the bonus; changing
building within the same profession retains it, while unrelated experience does
not count. `buildingWorkerSkill` calculates the shared per-building bonus once
for economic changes. `buildingSkill` is derived snapshot data, not trusted save
input. Completed shifts recalculate the economy only when the bounded bonus
actually changes, without rematching employment; visitors reuse the same bonus.
The shared quality calculation also supplies tourist-facility inspection, including
hotels and spas. Pooled quality is unchanged. Tourist movement, satisfaction,
arrivals and receipts do not yet use this rating. Attendance-dependent production,
construction and actual tourist-service consequences remain pending.

Individual farm/ranch food and raw production, fishing, mining and logging output,
and factory processing capacity multiply operational staffing by
`1 + buildingSkill / 100`. The bottom inspector shows this production efficiency.
Factory processing still consumes at most the available inputs; individual lumber
mills create lumber only from processed logs. Pooled production remains unchanged.
Payroll, upkeep, service capacity, education and power generation do not gain the
production bonus. Longer commutes delay skill growth rather than directly reducing
monthly output; real inventories, hauling and missed-shift penalties remain future
work. Production and service skill share the same explicitly estimated cap/rate.

Ordinary immigration and delegation education arrivals reuse the saved
`arrivalDockId` and resident dock-spawn path on individual islands. Creation
chooses an existing non-closed dock; routine movement and saved positions then
remain authoritative, even after that dock is demolished. Monthly creation uses
the next month's effective policies, including expired closures. Missing/closed
docks retain the old inland fallback and pooled islands retain their earlier
behavior. Paid recruits still wait for an open dock and pay only their confirmed
recruitment fee. Airports, ship schedules and general passenger queues remain
future work.

Shift-clicking assigned staff in the bottom inspector opens dismissal confirmation.
An ordinary dismissal leaves a vacancy other applicants can immediately fill;
dismiss-and-close also reduces the open-slot limit atomically. Occupied slots cannot
be silently closed. Staffing uses physical job capacity, so closing a vacancy reduces
maximum output rather than making a partly staffed building operate at 100%.
Fired citizens cannot reapply to that employer for exactly 24 months, as specified
by the official manual. Restrictions survive saves and demolition; a new building
has a fresh identity and is not barred. Citizen inspection shows remaining restrictions.
Special firing/family anger remains pending.

Individual job satisfaction is an explicitly approximate derived score: pay at the
education-specific default wage scores 50%, double that wage scores 100%, and
unemployment scores 20%. Its bounded -10 to +10 contribution affects personal
respect and election support, not the provisional aggregate approval formula.
Detention, enrolled students and pooled mode have no job adjustment.

Whole-person qualifications replace fractional worker identities in this mode.
The initial one college/one high-school qualification matches the previous pool.
Legacy monthly teaching credits carry fractions across months and promote actual
eligible people, prioritizing unemployed adults. They remain unchanged for saved
islands until explicit attendance conversion.
Trade delegation education rewards create two new overseas high-school graduates
in individual mode rather than modifying a pool reconciliation would discard.
These gift arrivals are immediate; their gateway travel remains pending.
Legacy pooled education rewards retain their previous behavior.

## School attendance

New normal islands use attendance-based education. `education.ts` enrolls unpaid,
unemployed adults (18+) into staffed high-school/college seats for better-paying
vacancies requiring the next degree, excluding vacancies reserved for inbound
recruits. Already-employed adults do not quit to study. Existing students retain
their seats while eligible and the school operates; younger adults have priority
for new admission. Intelligence, family/life stages and employed-worker enrollment
remain pending. The strategy guide establishes the job/pay incentive and youthful
preference, but these eligibility rules are a limited Palmarico implementation.

Students route through school instead of a workplace and enter with the distinct
`student` occupancy role. Only completed indoor waits emit attendance events.
Progress advances at most once per citizen per calendar month, even after transfer
or graduation. Estimated progress is school operation × education policy × months since
the last class (at most 12, `monthsStudied`) / 8 (high school) or / 16 (college); these are not verified original formulas.
Assigned teacher staffing controls seats and learning speed. Graduation promotes
the real profile and releases it for ordinary job applications; it neither pays
backdated wages nor automatically grants another degree.

Closures, missing staff, demolition and detention clear enrollment and interrupt
pending classes without discarding earned learning. Pause/game-over blocks awards.
Enrollment and course progress appear in bottom school/citizen inspection. Version
6 validates degree prerequisites, staffed seats, job/student exclusivity, learning
dates and pending course identity. Mid-class saves preserve the remaining wait and
reward exactly once after resuming. Legacy conversion retains qualifications and
clears unused global teaching fractions, with confirmation and a backup warning.

## Overseas recruitment

The bottom building inspector offers confirmed recruitment for high-school and
college workplaces, marked with blue/green mortarboards. This follows the official
manual's Employee Education Level section (printed pages 30–31) and the strategy
guide's overseas hiring rules. An open dock and an unreserved open vacancy are
required; current staff plus already-inbound recruits cannot exceed the open-slot
limit when ordering. A stale quote, insufficient treasury or unavailable vacancy
fails without charging or changing the queue.

The first high-school/college worker costs $500/$1,500; every paid hire raises both
prices by $100. These fees and next-month arrival timing are explicitly labeled
Palmarico estimates: the references establish escalating fees and dock arrivals,
not these exact formulas. Confirmation charges once and increments a persistent
lifetime hire counter. The travel fee is non-refundable; canceling confirmation
costs nothing. Ordinary immigration controls remain separate from paid recruitment.

Arrival allocates a fresh overseas adult profile with the requested degree, zero
cash and no professional experience. The citizen enters near an open dock and
applies through the normal employment model, rather than being forced into an
occupied or unsuitable job. No arrival-month wages are paid retrospectively.
Closing vacancies or demolishing the intended workplace does not cancel paid
travel; another suitable job may be taken. Without an open dock, recruits remain
queued with a visible waiting notice. Rebuilding a dock resumes arrivals through
its new identity. Inbound workers are listed in building inspection and the
almanac, including demolished intended employers.

Saved routines preserve arrival positions without respawning loaded citizens.
Freighter schedules, animated ships and actual passenger disembarkation remain
future transport work; currently arrivals use monthly ticks and walkable dock-adjacent land.

Legacy saves and the developer showcase remain in pooled mode. The game menu
offers explicit, confirmed conversion after advising a backup. Conversion maps
existing educated pools to actual people, preserves cash and treasury, and starts
payroll prospectively rather than retroactively. Existing pooled-model estimates
remain available for preview/backwards compatibility, not as a second workforce
inside individual-employment islands.

## Citizen wealth and personal effects

Bribe transfers $1,000 to its target once; Tax Cut transfers $100 per resident once.
Their treasury charges and repeat restrictions are atomic with the transfer.
Direct personal cash transfers do not also generate construction-permit Swiss
skim. Stored cash does not disappear when a respect modifier expires, and loads
do not pay again. Social Security remains a provisional aggregate policy until
students and retirees exist: actual wages are available, but recipient life stages
are not. The strategy guide specifies a $500
setup fee and two-thirds of average wage for students/retirees, not $1 for everyone.

`citizens.ts` derives personal status. Bribes give an estimated +25 respect
declining over 36 months. Its legacy `bribeBenefit` estimate is not a cash balance;
the inspector displays actual profile cash separately. Heresy is permanent,
lowers estimated personal respect by 25, and excludes its target from the pool
used for protest/rebel recruitment. Prison arrest applies an estimated -35 respect.
Personal respect adjustments influence the election estimate rather than adding
blanket loyalist/religious faction bonuses. The inspector's baseline respect uses
island approval; these numbers are explicit Palmarico balance approximations,
not the original game's private formulas. Family relations,
individual faction membership, dungeon-survival respect bonuses, prisoner
escort animations and resistance/escape AI are not yet modeled. Dispatched units
represent the facility's pooled staffing rather than additional citizen workers.
Gold and purple map tags identify bribed and heretic citizens;
the selection ring follows a visible inspected citizen.

This follows the official manual's **Individual Edicts** interaction and the
strategy guide's **Bribery and Intimidation** example: choose an edict, then
click a person on the main map.

## Individual needs and service attendance

The official manual's **Happiness**, **Food**, **Religion**, **Entertainment** and
**Health Care** sections (PDF page 10, printed pages 18-19) describe individual
satisfaction, better care from higher-quality facilities and the importance of
food access. The strategy guide's **Managing Food** describes free collection
from food producers and nearby markets; **Managing Religion** explicitly requires
attending a service rather than simply placing a church.

`citizen-needs.ts` defines four personal satisfaction scores and the shared service
catalog used by citizen planning and visit validation. `citizenNeeds` is keyed by
stable citizen ID: newcomers receive fresh scores, survivors retain their history
and departed citizens are removed. A new citizen starts at 80 in each category.
Monthly losses are food 4 (scaled by food-consumption policy), health care 1,
religion 2 and entertainment 3, floored at zero. Needs freeze while detained;
release restores civilian service seeking, without a free satisfaction refill.

`planCitizens` suggests useful operational services instead of round-robin visits.
On starting or replanning a service leg, residents choose again using their actual
position, current need deficits, service quality, distance and known unreachable
destinations. Calendar/edict updates do not reset unchanged walking routes.
Food can come from corn/fruit farms, ranches, wharves, markets or restaurants;
cash-crop farms cannot feed residents. Upscale pubs retain the existing
half-population eligibility approximation. A fully satisfied citizen does not
consume capacity merely to visit a lower-quality facility.

Service-leg entry records the specific need being served. Only after the indoor
dwell finishes does the scene emit a typed `service` event. `completeCitizenService`
rechecks identity, detention, facility type, operation (including electricity),
food availability, dress code, current capacity and repeat eligibility. Errors
return explanatory strings and the scene displays them through the normal notice.
Successful attendance raises only that person's selected score to 50 plus half the
facility's quality (`visitSatisfaction`); restaurants honor their table setting. Basic food collection quality is
55, with food-policy quality applied when higher.

`citizenServiceUsage` counts completed visits at each facility this month and resets
monthly; it is a statistic, not a limit. `citizenServiceCapacity` is a facility's
**seats**: how many guests fit inside at once (building-effect capacity; markets 40,
direct food producers 16), scaled by operation and rounded up. There are no queues or
reservations: a resident who arrives to find every seat taken by other guests does not
enter, remembers that facility as full for this outing, and walks to the next best
service (or home if none remains). The list clears when they get home. Staff and
residents do not take seats. Each citizen can fulfill a given need only once per
month, even across providers. Existing estimated
pub/restaurant receipts are unchanged: actual visits do not add more income.
Food remains an aggregate production availability check, not a local stockpile.

Wellbeing weights food/health/religion/entertainment by 35/25/20/20 percent.
Its respect contribution is `(wellbeing - 80) / 4`, separate from the existing
edict-only `respectAdjustment`, and both contribute to election forecasts.
The citizen inspector shows all four meters, last-visit tooltips and a suggested
service. Aggregate approval still uses the existing island-wide estimates.
These starting scores, rates, weights, distance penalties, throughput rounding
and detention handling are explicit Palmarico balance approximations, not original
game formulas. Individual importance/preferences, inventories, diseases, deaths,
prices/affordability and service reservations are not yet simulated.

Service planning reuses a snapshot-keyed weak lookup for citizen indices,
detention and available providers. Snapshots and their arrays must stay immutable:
operation changes, monthly usage and departures take effect through new snapshots,
without invalidating older snapshot results. Legacy round-robin service lists are
built once per resident-planning pass. `planCitizen` computes one citizen's
service suggestion for the HUD rather than planning the entire population.

`spatial-index.ts` supplies conservative collision candidates, never final
walkability decisions. Resident movement still uses the original exact separation
and segment checks. Street occupancy is rebuilt each movement update and updated
as each person moves, enters or exits, preserving sequential crowd avoidance.
Cached two-unit walking tiles reset on terrain invalidation and changed building
bounds. Large spatial queries fall back to all indexed items rather than scanning
huge rectangles of empty cells.

## Building occupants

The bottom inspector shows identifiable citizens using the same stable-ID
clothing, skin and skirt variants as their street models. Assigned workers come
from `planCitizenAssignments`, shared with resident routing; this is separate
from the existing education-adjusted pooled operational staffing estimate.
Dimmed workers are away from the building, not vacant jobs.

Residents record the purpose of each actual indoor stay: work, home or service.
Only arrived service visitors appear under Guests; suggested destinations and
monthly visit totals are not current occupancy. The scene publishes identities
for the inspected building through `building-occupants.ts`, notifying React only
when the selected building or its indoor membership/roles change, not every frame.

Lodging guest registrations track the existing tourist accommodation allocation.
Each tourist has a stable, separate ID during their stay; checkout removes it
and later arrivals receive new IDs. They do not consume citizen population or
jobs. Tourist travel and personal tourist needs are not yet simulated, and the
inspector labels them as registered tourists rather than physical indoor citizens.

## Elections

The official manual's **Elections** section (printed pages 39-41, especially
PDF page 21) establishes a twelve-month campaign, a fair-or-rigged decision one
month before polling, Martial Law cancellation and intimidation when actions
against the opponent actually succeed. The strategy guide's **Managing Elections**
and **Early Election** sections establish accept/refuse petitions, escalating
unrest after repeated refusals, and the edict's twelve-month delay/36-month cooldown.

`election` tracks petition, campaign and ballot phases, the exact polling month,
a stable opponent ID, ballot conduct and whether voters have been intimidated.
The first petition arrives in January 1953 for January 1954. Accepting resumes
the simulation with a twelve-month campaign. Petitions and undecided ballots
automatically pause; neither Pause nor direct clock advancement bypasses the
decision. `respondElection("hold" | "refuse" | "fair" | "rig")` validates the phase
and resumes after a valid response. Large time steps discard unused elapsed time
when interrupted, so responding cannot skip the campaign.

The election panel uses an independently styled native modal dialog: a centered
paper letter with a faint Palmarico seal, typewriter text, polling date, forecast
and opponent information. It does not inherit the bottom building inspector's
layout or the HUD's disabled pointer events. Native modal focus keeps keyboard
interaction inside the letter. Escape cannot dismiss required decisions.
Valid responses close the letter and resume through the existing election API;
ongoing campaigns reopen from a compact button. Inspect opponent closes the
campaign letter and opens that citizen's bottom-HUD details. A later mandatory
ballot always reopens even if the campaign was previously closed. The almanac
retains the last result after the letter closes.
`nextElectionAt` is the absolute polling month and `nextElectionYear` is derived.

Forecasts retain the aggregate faction-respect/approval formula and personal
respect adjustments. Rigging adds at most 15 percentage points, so overwhelming
opposition can still win. Fraud penalties apply at counting: -10 liberty,
-15 intellectual respect and -10 U.S. relations. A fair election adds 5 to each
of those values. Refusal costs 10 liberty, and U.S. relations and intellectual
respect fall by 10 times the consecutive refusal count. Protest pressure rises
by 10 times that count; further refusals also add up to three rebels immediately.

Only completed Arrest, Capture or Eliminate orders against the current opponent,
or an immediate Heretic edict, grant intimidation. Pending orders and natural
emigration do not. Each successful action costs 5 liberty, 10 intellectual
respect and 5 approval; the forecast bonus stays capped at 5 percentage points.
An ineligible or departed opponent is replaced by another free, non-heretic
citizen with the lowest estimated respect, never by reusing their array index.
No eligible opponent does not automatically award victory.

`lastElectionResult` records the date, support, final vote, conduct and outcome.
Losing ends and pauses the game. Another defeat such as invasion takes precedence
over an election result. Martial Law cancels petitions and campaigns immediately,
including paused decisions, suppresses new requests and clears forced triggers.
Early Elections starts its campaign on issue, rejects duplicate/suspended requests
before charging, and enforces a three-year cooldown.

The four-year regular polling cadence, annual repeat petitions after refusal,
numerical bonuses/penalties and deterministic aggregate vote counts are explicit
Palmarico balance approximations, not recovered original-game formulas.
Individual democratic expectations, faction membership, courage/intelligence,
candidate leadership and vote randomness are not yet simulated.

## Electricity

Staffed power plants supply a 24-tile radius. A substation inside a live plant's
or substation's coverage extends the grid by another 10 tiles; chains work in
any placement order, but disconnected loops cannot generate electricity.
Closed or unstaffed plants and closed substations cannot supply the network.

`buildingStaffing` tracks allocated workers. `buildingOperation` tracks the
operating fraction: buildings with a positive `powerDemand` operate at zero without
electricity, retaining their staff and normal staffed upkeep. Their services,
entertainment income, tourist beds and attractions stop until electricity returns.
Colleges and cathedrals do not require electricity; substations require a power plant
before construction. See the [official manual](../../docs/tropico1_manual_en.pdf),
Appendix A (PDF pages 29–30), and the [strategy guide](../../docs/manual.md),
infrastructure and human-services sections. Ordinary buildings and optional powered bonuses retain
their existing behavior. Building details and the almanac report outages.
Coverage radii are existing Palmarico balance values, not verified original-game
distances.

`power.ts` calculates connected grids, generation, demand and supplied MW.
Plants generate 100 MW at full staffing, following the official manual (PDF
page 30); connected plants pool generation, but separate grids cannot share it.
Overlapping supplier coverage joins grids. Nominal facility demands are defined
in `building-effects.ts`, using the manual's Appendix A and the strategy guide.
As a Palmarico aggregate-simulation simplification, both generation and facility
demand scale with allocated staffing; closed and unstaffed facilities draw no MW.
The existing optional power bonuses do not reserve additional MW.

When a grid is overloaded, facilities receive either their entire current load
or no power. Allocation follows placement order with the first consumer rotating
monthly, providing deterministic rolling blackouts. Same-month recalculations
do not rotate priority. `power.coverage` distinguishes lack of coverage from a
capacity blackout; `power.buildingGrid` indexes `power.grids`. Island totals
include disconnected demand, while each grid reports its own load and generation.
Details and the almanac show MW figures and the appropriate corrective action.
Worker skill and optional electrically powered building upgrades are not yet modeled.

## Edict integration hooks

Call `game.setSimulationModifiers(patch: Partial<IslandModifiers>)`; the merged values are available as
`GameSnapshot.modifiers` and affect the next simulation calculation/month:

- Numeric rating adjustments: `approvalModifier`, `crimeModifier`, `libertyModifier`,
  `tourismModifier`, `entertainmentModifier`, and `environmentModifier`.
- `tourismIncomeMultiplier`, `exportPriceMultiplier`, and `costMultiplier` scale tourism receipts,
  export revenue, and construction costs respectively (neutral value `1`).
- `superpowerAdjustments: { us, ussr }` adds monthly relation points; `factionAdjustments` is a
  partial `Record<FactionId, number>` of respect-point changes.
- `airPollutionStandards` halves pollution. `jailCapacity` adds cells; `rebelsModifier` and
  `protestChanceModifier` adjust rebel activity. `closedBuildingTypes`, `productivityMultiplier`,
  `educationMultiplier`, `foodQuality`, and `foodConsumptionMultiplier` affect operations and services.
- `monthlyIncome`, `monthlyCostPerResident`, `monthlyCostPerSecurityStaff`, and `factoryUpkeepMultiplier`
  apply recurring treasury changes. `halfPriceBuildingTypes`, `swissSkimRate`, and `costMultiplier`
  affect construction; `protectedSuperpowers` prevents the listed invasion check.
- `electionTrigger` starts one twelve-month campaign during the next month advance and is then
  cleared. An existing election or Martial Law consumes it without creating another campaign.
  The Early Elections edict starts its own campaign immediately and tracks its own cooldown.

Modifier fields are intentionally general-purpose; timed edict durations and cooldowns belong in the
edict layer, which should set/restore the relevant modifier values as effects activate and expire.
