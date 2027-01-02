# Palmarico

Palmarico is an original island-management prototype inspired by classic city builders.

## Run

Development and production builds use Vite 8 (Node.js 20.19+ or 22.12+).
`npm run dev` enables Vite hot module replacement and React Fast Refresh, so UI
component and stylesheet edits appear without a full page reload.

```sh
npm install
npm run dev
```

Open the address printed by Vite. Run `npm run build` for a production build and
`npm test` for simulation and grid tests (Node.js 22.12 or newer).

Building footprints and grid rules follow the Tropico 1 reference in
[docs/game-info.md](docs/game-info.md).

## Play

The game opens on a **start screen**: found a new island, pick a scenario or an open-ended
game on one of three maps, load a save, or open the editor.

- **Scenarios** have goals, and a ruler who can fall: *Classic Palmarico* (no fixed goal), *Heritage Port: Old San
  Juan* (by 1965) and *Cruise Capital: St. Thomas* (by 1970).
- **Open-ended games** have a $25,000 treasury, no goals, and only a lost election ends the reign: rebels, coups
  and invasions are announced but change nothing. (This comes from the page's address, not the save.)

**Old San Juan, Puerto Rico** is San Juan harbour traced from an aerial view, on a large map: the walled city's islet
with Atlantic cliffs, El Morro and San Cristóbal (free historic forts), the harbour front and La Puntilla; Puerta de
Tierra, Isla Grande, Santurce and Condado's lagoon to the east; Isla de Cabras, Palo Seco and Cataño across the bay.
**St. Thomas, U.S.
Virgin Islands** is a long mountainous island running off the east and west edges: Charlotte Amalie's harbour on the
south coast with two free forts, Magens Bay to the north and Hassel and Water Islands offshore. Both are stylised, not
surveyed. Their land never changes; the seed scatters the ore.

In a game, **Game menu → Scenarios** reopens that list, and **Game menu → New island** sets up any of the three maps
by hand. A start can be linked: `?scenario=<id>` (see `src/logic/scenarios.ts`) or `?normal-start&map=old-san-juan`.
Scenarios and maps are defined in `src/logic/scenarios.ts` and `src/logic/maps.ts`.

**New island** opens El Presidente's desk. On the first map, pins set the vegetation, water
coverage, minerals, starting population (20 to 60), elevation and map size, beside the map, the shape of
the coast and the chart number (the seed: every one has its own warped coast, peninsulas and inlets). On
the second, they set the victory goal, a special circumstance, political stability, the economy (an empty
treasury to $20,000), random events (how often the weather turns) and the game length (10 to 70 years until
the goal is judged), or a $1,000,000 sandbox. The difficulty rating multiplies the final score. Then
pick El Presidente from the paper, look through the dossier and begin. The choices are kept in the page URL, so
a link reproduces the same start. Development builds start with $100,000 unless a
difficulty is chosen; the developer showcase with one of every building is an explicit
option (`?showcase`, or **Developer showcase** in Settings).

The town grows up around its harbour: the Dock goes on the shore nearest the island's
heart and the palace, farms and offices are laid out just inland from it, with the
founders' shacks around the palace. Each new island starts with 30 founders (20 to 60 on the New island map), a palace, one
farm per 20 founders (two by default), a Dock on the nearest shore, a Construction Office
and a Teamster's Office. The two offices open with four job slots each so the founders
still work the farms and Dock; open more slots in their panels as the island grows.
Residents without housing
automatically build shacks that shelter two people each, so thirty founders start out
in fifteen shacks. None of these starting buildings incur a construction charge.

Open **Build** and select a building image from its category; the bottom bar
shows the selected building and its cost. Find houses, apartments,
condominiums, bunkhouses, tenements and country houses under Housing; farms and ranches
under Farms and Mines; bungalows under Tourist Accommodations; pubs and restaurants under
Entertainment; the Teamster's Office under Infrastructure; and Marketplace and
Clinic under Human Services. Tourism requires staffed docks or airports and staffed accommodations; visitor totals and tourism income appear in the Almanac.
The island uses a square construction grid of 4-unit tiles. Each building
occupies the W×L tile footprint listed in `docs/game-info.md` (for example a
1×1 shack, 2×3 house, 4×3 farm or 6×5 palace); the faint terrain grid and
highlighted squares show placement. Press G to show the tile grid and C for the
yellow macro grid. The land is a Tropico-style height field of sand, grass,
jungle, dirt and rock tiles with a mountain in the north-west. Construction
grades each footprint to a level pad, and coastal buildings must sit on the shore
facing the sea (see `docs/game-info.md`). Press `[` or `]`, or right-click, while
placing to rotate the building 90 degrees, which swaps its width and length.
Move the cursor over dry land and click to mark a construction site; the price is charged once at placement. Green previews indicate valid sites; red previews
indicate an obstruction (another building or a resident), terrain too steep to grade, rock, water, or insufficient funds. Press
Escape or click the selected building again to cancel. Buildings need **one clear tile on
every side** (diagonals included) so they never touch; roads, plants, fountains, statues and
substations are exempt and may stand right beside anything.

On a normal island each new building (except roads and automatic shacks) starts
as a **construction site** and provides no jobs, housing, services or production
until it is finished. Construction Office laborers walk to the site and work on it with hammers; **a site
only advances while its laborers are standing on it**, never from afar. After a shift they see
to food and other needs on the way home. They fell any
trees on the footprint, level the ground and then raise the structure under
scaffolding: the building goes up from the ground in six courses, never stretched or
popped into place. Once work starts, after dark each site's two work lights cast warm pools over part of
the lot, leaving its far corners in shadow. A new farm's fields start as bare tilled soil and the crop grows in
over three months; **the first harvest comes only when it is grown**, including the
starting farm. While the crop grows, residents live off the food they have on hand,
which counts toward approval in place of the missing harvest. Each site takes up to 8 laborers, so several offices build several
sites at once; experienced laborers raise structures faster, while clearing and
leveling run at the same rate for everyone. Without a staffed Construction Office
the palace drafts two jobless adults who walk out and slowly build the first site in
the queue, so a
Construction Office is a sensible first project. Inspect a site to see its phase,
progress, crew, how many laborers are on site right now and estimated time, tick **High priority** to move it to the front
of the queue, or **Cancel construction** to refund the unspent share of its price.
Construction points, laborer rates and refunds are Palmarico estimates. Islands
saved before construction sites existed keep instant completion until you choose
**Enable construction sites** in the Game menu; the developer showcase also builds
instantly.

On a normal island citizens also form **families**. Three founding couples
start the island; single adults aged 18–50 may marry, and couples with a woman
aged 18–42 may have children when there is free housing. Children live with their
parents, cannot work or vote, and become adults at 18. Workers retire at 65 and
keep voting; old age (and very poor health in old age) can end a life, widowing
the spouse. Housing keeps each household together when a home has room. When
approval is very low, independent adults emigrate before children or their parents.
Citizen details show the life stage, spouse, parents, children and household with
links; children appear smaller and retirees gray-haired on the street and in
silhouettes. Marriage, birth and death rates are Palmarico estimates. Older saves
keep an all-adult population until **Enable families and life stages** is chosen
in the Game menu.

Housing is a **market** on normal islands. Each home has a quality (shack 15 up to
luxury house 90) and a rent you can set from $0 to $30 per household per month.
Households can afford rent up to an estimated 30% of their wages plus a twelfth of
their savings. **A household keeps the home it moves into**: it stays there until the
home is torn down, the rent outgrows what it can pay, or (looking once a month) a home
that suits it clearly better has room for everyone. What suits a household is the home's
quality and surroundings, a rent that leaves something over, a short walk to work and what
its adults believe in: a church nearby for the devout, a school for intellectuals, a base
for militarists, the loveliest spot for environmentalists. Newcomers and the homeless take the best home they can afford,
richest first, and anyone who cannot afford a home builds a free shack. Rent is
paid monthly from residents' cash into the treasury. A shack left empty for a year
falls into rubble that houses nobody and spoils the view until you demolish it, which
is free, or a construction office with nothing else to do clears it, so building better homes and waiting is cheaper than bulldozing occupied
shacks. Home quality sets each
citizen's housing satisfaction, which feeds their respect and election support.

**Unmet needs make citizens disgruntled.** Any part of life a citizen rates that falls
below 30% satisfied (food, health care, religion or entertainment going unserved, a shack
or no home at all, or an ugly, polluted, dangerous or repressive neighbourhood) becomes a
grievance. Each costs up to 10 respect, scaled by how much that citizen cares (a devout
citizen with no church sours far faster than an indifferent one), and up to 25 in all.
Basic services such as a clinic or pub (quality 35) count as being looked after. The
citizen inspector lists each grievance, the ★ figure in the HUD shows the average respect
of adult citizens each month, and deeply disgruntled households may emigrate.
Government approval itself also falls by up to 10 points each for health care, religion
and entertainment the island does not provide for its people (one seat looks after about
four citizens a month). The penalty grows with the island, so a new colony has time to
build, but a growing island left without a clinic, church or pub drifts toward protests
and a general strike. Hover the ★ to see which services are short.
Nobody protests in the first three years, and clinic, church and entertainment staff never
leave their posts to march. At work, people put in shift after shift until a need falls
below 50, then see to it straight from work; where a service is offered, they wait for a
colleague to be in before leaving, unless they have been on for four shifts. After two
shifts with nothing pressing they go home to rest.
Each rented home also has a **maintenance** level (minimal upkeep −10 quality at half
upkeep, well kept +10 quality at 1.75× upkeep) and a one-time **modern amenities**
upgrade (half the home's price, +15 quality, 25% more upkeep). Households also weigh
the **neighborhood**: crime radiating from tenements, shacks, pubs, nightclubs,
casinos and docks (reduced by staffed police and guard stations), beauty from
fountains, statues and preserves minus pollution from mines, factories and power
plants, and lost liberty next to police, army and prison buildings. These change
personal respect (up to ±8) and which homes the richest households pick, and appear
in home and citizen inspection. Entertainment and restaurants now **charge per
visit** ($1–$5 by default, settable $0–$10); citizens pay from their own cash for each
completed visit and stay home when they cannot afford it. Visit payments replace the
old monthly visitor-income estimate. Markets, clinics, hospitals and churches stay free.
Citizen details now show housing satisfaction and short **thoughts** explaining
what is wrong: hunger and other unmet needs (and missing services), rent they
cannot afford, unemployment or low pay. Older saves keep capacity-only housing until
**Enable rent and housing choice** is chosen in the Game menu.

**Factions are made of people.** Every adult has beliefs that follow their life:
being jobless, poorly paid or living in a shack pushes them toward the communists;
wealth and good pay toward the capitalists; schooling toward the intellectuals; police
and army jobs toward the militarists; island birth toward the nationalists; pollution
at home toward the environmentalists; and a personal disposition adds the rest.
Citizens belong to every faction they believe in strongly enough, each faction's
strongest believer is its leader (click their name in the Almanac), and faction
respect blends the island's record with how its members feel about you. At election
time each adult votes for El Presidente when their own respect, blended with their
factions' respect, reaches 50; the Almanac shows how a vote held today would go and
citizen details show each person's factions and voting intention. The Almanac's
**Political history** draws support over the last 24 months, explains the last three
months' change (which factions moved and which decisions came before it), lists past
elections and recent decisions such as edicts issued or cancelled, refused petitions
and rigged ballots.

**Edicts reach people.** Social Security pays retirees and students two thirds of the
average wage; Conscription fills empty posts at guard stations and army bases with draftees
for five years, some of whom flee abroad or to the rebels; Book BBQ halves intellectual beliefs;
the Inquisition strengthens religious and weakens intellectual beliefs; Prohibition
nudges people toward the religious. Literacy programs speed schooling and the
Contraception Ban raises births. Bribe and Tax Cut already pay real cash.

**History charts.** The View panel's History chart shows the last five years of
population, happiness, treasury, monthly net income, production, tourists, education
or election support, one at a time. Hover for any month's value; a table lists them all.

**Map overlays.** The View panel's Map overlay buttons colour the whole island from red
(poor) through yellow to green (good) for crime, pollution, beauty, liberty, police
coverage, service reach (staffed food, health, religion and entertainment nearby), jobs
(nearby jobs against nearby homes), soil for a chosen crop, or
ore. Profit colours only the ground under each building by its monthly income minus
upkeep and wages. They update as you build.

**Close-up.** The round window over the treasury shows whoever or whatever you clicked last, up
close. The padlock keeps it on them while you click elsewhere; clicking the picture takes you
there. Issuing an edict plays its scene there for a moment.

**Thought bubbles.** Zoom in close and people show what they crave: food, a doctor, church, fun,
rest, work or school.

**Yearly almanac.** The Almanac has pages, and opens by itself each January once you have nothing
else in hand. Treasury opens its Economics page, the date and slush fund the Overview, population
the Lists and the star Happiness.

**Bulldozing.** The bulldozer in the Infrastructure and Landscape menus demolishes any building you
click (Shift-click spares it until the crew starts), lifts roads you drag along, and marks trees (drag;
Shift unmarks). Laborers fell them between jobs, or idle adults if there is no Construction Office. Trees left
in a farm's fields shrink its harvest; its farmers clear about one a month themselves.

**Who does what.** Only women work as showgirls and only devout men as priests. Citizens need
the wits for high school or college. Soldiers, and other men a little, enjoy their work more with a cabaret on the island.

**Docks and mines.** Every ship that calls pays a $20 docking fee. Wharves dump their waste
unless set to clean disposal, which costs more. Iron and bauxite mines slowly scar the land around them.

**Palace guard.** The palace has four posts for high-school soldiers, filled when the island
is founded. They police the streets around it, fight rebels and plotters, and can take
special training like those at a guard station.

**Lost elections.** The end-of-reign page lists what voters held against you.

**Keyboard shortcuts.** Press **H** or **?** for the list. Space pauses, 1–5 set the
speed, B/E/V open the Build, Edicts and View panels, O opens Options, N names a place, the arrow keys or
WASD pan, comma and period rotate, + and − zoom, [ and ] rotate a building before placing,
and G and C toggle the grids. Shortcuts are ignored while typing or while a popup is open.

**Landscaping.** Flowers, hedges, shrubs, shade trees and palms sit in the Landscape menu.
They cost little, go in at once, need no upkeep, let people walk through and give way to any
building placed over them. Each comes in three plantings of tropical kinds (hibiscus, croton,
ginger, bougainvillea, flamboyant). Each adds a little beauty, less and less as planting spreads.

**Names.** Click a citizen's name to change it. Press **N** (or **Name a place** in the View
panel) to name the spot in the middle of the view; click a place name to change it, or clear
it to remove it. **Follow** in a citizen's panel keeps the camera with them until you move the view.

**Pay in bulk.** Under the wage coins, one click gives the same wage to every building of that
type, or to every job that needs the same schooling.

**Colonial Fort.** The old San Juan and St. Thomas maps have forts, and so do about half of all
generated islands. A fort can become a museum, a dungeon (the only place for Capture) or an
artifact dig, once and for good.

**Gunboats and allies.** A superpower whose relations fall below 20 sends gunboats to circle the
island (the Soviets only if they have a base there). They leave at 25; below 10 for six months
their marines land. An ally with a base may ask for a favour, shown in the View panel: meet it within 18
months for better relations, or refuse or miss it and lose standing and a quarter of the rent.

**Upkeep.** A small town pays 60% of each building's listed upkeep. Every 150 people add 15
percentage points, so big islands cost more to run. One starting farm grows a crop to sell, and a
notice warns you when the treasury is on course to run dry within a year.

**Weather.** Rain helps crops; droughts wither them. From June to November tropical storms and,
rarely, hurricanes keep ships and tourists away, flatten shacks and damage buildings. A hurricane
is announced a month ahead. A staffed Construction Office halves repair time.

**Sound.** Surf, rain, wind, birds, tree frogs and crowds follow what is in view; hammers, ships,
gunfire and thunder are heard from where they happen. Your adviser speaks up about famine,
elections, unrest, attacks, hurricanes and an empty treasury, in the browser's own Spanish voice.
The volume of both is under Options, Settings.
Music plays from the start; pause it with ♫.

**Battles.** Raids, uprisings, coups and landings are fought on the map over six months.
A red ring on the minimap marks the spot, and **See the fighting** in the notice goes there.
Your own soldiers and police fight, and those who fall are gone for good. An army and police
force stronger than 24 throws marines back into the sea.

**Spring breakers and eco-tourists.** The Spring Break Package brings students who fly in, spend
little and riot in crowds; the World Geographic Package brings guests who seek out nature and ruins.

**Notice history.** The notice box keeps the last 40 notices; click **History** under the
current notice to read them, newest first, with their dates. Placement prompts are left
out, and the history starts fresh when you load a save.

**Cargo ships and planes.** Freighters find their own way through deep water from the
open sea beyond the map edge, steering round peninsulas and headlands, and always moor
lying parallel to the Dock. With room to run alongside they come in along the Dock and
carry straight on out; with only one side open they back out and turn round in open
water; at a Dock tucked into a notch they come straight in, turn to line up and ease
sideways onto the berth as if pushed by tugs. No part of a hull ever crosses land, the
Dock or another ship: a ship waits out at sea until its whole visit is clear, and a Dock
no ship can reach gets none. Ships are as big as the water allows: tight inlets get a
smaller one. They rock gently while loading and trail foam that stays
small near shore.
When valuables fly out as air cargo, a jet glides down onto each staffed
Airport's runway, taxis to the terminal, is pushed back and takes off; the next waits until the
sky is clear. Both show navigation lights at night.

**Smoke.** Working factories, power plants, mines and logging camps puff grey smoke
that drifts on the wind, thicker the more fully staffed they are; idle or unfinished
ones stay clear, so you can see where pollution comes from.

**Coverage rings.** While placing a building, rings on the ground show what it would
cover: a solid green ring where its service is in easy reach and a dashed one where reach
ends, police patrol range or power supply, and an orange ring for how far its crime or
pollution would spoil homes. Existing buildings of the same type get faint rings so you
can space them out.

**Citizen ratings.** The View panel's Citizen ratings buttons put a coloured arrow over
every citizen, as in the original's info mode: pick happiness, respect for El Presidente,
or one factor (food, health care, religion, entertainment, housing, job, environment,
safety, liberty) and each arrow runs from red (unhappy) through yellow to green
(pleased). The panel counts how many are pleased, middling or unhappy and links to the
five least pleased, opening their details. Pause and zoom out to read the crowd.

**Tourists are individuals.** Each visitor has a home city, a class (budget, middle
or wealthy), a holiday budget and a stay of one to three months. They arrive through a
staffed Dock (up to 3 a month) or Airport (up to 8), scaled by the tourism rating and
the island's reputation, but only if a room of their class is free (budget travelers
prefer motels and bungalows, wealthy ones luxury hotels and villas); otherwise they are
turned away. Each month they pay for their room from their own budget and visit up to
two attractions they can afford until those are full, and you can watch them walk from
the dock to their hotel and out to the sights. Departing guests' satisfaction moves the
reputation, which drives future arrivals. When their stay ends they walk back to the
Dock or Airport they came through. Click a tourist on the map, or a guest's name in a
lodging panel, to open their details: class, origin, how they arrived, money left and
spent, satisfaction, departure date, lodging and the attractions they visited, with
Previous/Next to browse every visitor. Lodging panels list each guest; attractions
show visits and fees; the Almanac reports arrivals, departures, turned-away guests,
spending and reputation. Tourism income is exactly what visitors pay. Campaigns change
who comes: the Tourism Ad Campaign brings 50% more, wealthier guests with bigger
budgets; Spring Break brings 30% more budget travelers on one-month stays; Mardi Gras
lets guests fit in a third attraction; Headliner, the Pan-Caribbean Games and the World
Geographic package raise the tourism rating and so arrivals.

**Register.** The View panel's Register lists every citizen (age, job or school, home,
cash, wellbeing, happiness, respect), building (workers, operating level, income, costs, profit) or
tourist (class, lodging, money left, satisfaction, months left). Click a heading to
sort, type in the filter to narrow by any words, and click a name to open that
citizen, building (the camera moves to it) or tourist. Averages sit under each column,
recently opened entries are one click away, and the register keeps its list, sort and
filter while you look at an inspector.

**El Presidente's dossier.** The New island form chooses a background, a rise to power,
up to two traits and up to two flaws. Each choice has permanent, listed effects:
faction respect, U.S. and Soviet relations, approval, liberty, crime, tourism, export
prices, construction and factory costs, schooling speed, pollution, how often people
expect elections, or the output of farms, mines and factories. Some limit you: a miser
pays nobody over $12, a dim leader builds no colleges, an honest one keeps no Swiss
account. Flaws are pure drawbacks but each adds $1,500 to the
starting treasury. The form totals faction respect as you choose; the Almanac lists
the dossier during play, and it travels in the URL so Restart keeps it.

**Goals and special circumstances.** A new island can be played for a goal (history,
happiness, a Swiss retirement or wealth). The reign is scored in January 1970, or when
it falls, and harder setups multiply the score. Special circumstances close the shores to immigrants,
make rebels readier, put observers at the polls or place the island far from anywhere.

**Cheats.** Press `~` for the cheat menu, in any game.

**Island editor.** Open it from the start screen or the Options menu. Start from open sea,
a generated island or one of the real maps, then raise, lower, smooth and level the land,
paint the ground (jungle grows trees), lay ore, choose the palace site and set the wind.
Hold the left button to use the brush, drag with the right to move the view, scroll to
zoom. Islands are kept in the browser, can be exported to a file, and appear under **Map**
in the New island form.

**How buildings are run.** Newspapers and stations choose a program, clinics and
hospitals a kind of care, schools and prisons a regime, power plants a fuel, docks and
airports what they carry, and ranches cattle or goats. Upgrades can change what a
factory makes: freeze-dried coffee, fine jewelry, machine-rolled cigars or spiced rum.
A trade delegation may bring home a better price for one export, or cheaper
construction, for three years.

**Weather and land.** A steady wind waters the windward slopes and carries smoke
downwind; the View menu shows rainfall. Crops want different rain and drainage, and a
crowded ranch wears out its pasture.

**Food and hunger.** Farms, ranches and wharves stock meals in their own pantries (up
to 40) and staffed markets buy from the nearest producers (up to 80). A fifth of stored
meals spoils each month and every meal eaten takes one, so an island needs steady food
production. Citizens eat at markets and producers; very hungry households also take a
meal home from the nearest stocked pantry. An empty pantry turns food visitors away.
Citizens whose food satisfaction stays below 15 go hungry, lose health each month and
say so in their thoughts; after two hungry months they may starve, children and elders
first. Pantry panels show stored meals, citizen panels show hunger, and the Almanac
reports meals produced, eaten and stored, the hungry and the dead.

**Foreign aid and alliances.** U.S. or Soviet Development Aid now also pays $250 a
month for a year (paused in any month relations with the donor drop below 35) and sends
experts who settle: two American-trained engineers or four Soviet laborers. A trade
delegation may pay for your next clinic (U.S.) or high school (Soviet). An alliance
builds a foreign army base on the island, flying the ally's flag: 15 foreign soldiers
count toward your military at no wage or upkeep, it pays rent and protects against the
rival's invasion, but nationalists resent it, relations with the rival cool by 1 each
month, and it cannot be demolished.

**Banks have operating modes.** Each bank can earn treasury interest (1% a month per
staffed bank, up to $300 in all), run Urban Development (10% off construction per
staffed bank, up to 20%) or offer Offshore Banking (tourists deposit $3 each a month).
With a staffed bank you can also wire treasury money to your Swiss account from the
bank's panel; transfers are irreversible and appear in the ledger and policy log.

**Street crime happens to people.** Residents of high-crime neighborhoods may be
robbed (up to a 25% monthly chance), usually by a desperate jobless neighbor, losing
$2–$10 of their cash. A staffed police station solves up to 60% of cases next door,
fading over about 15 tiles; solved cases return the money and give the thief a
criminal record. Unsolved robberies cost the victim respect and show in their thoughts;
the Almanac reports last month's robberies and police stations their area's record.
After each spell at the station policemen walk a beat past up to three homes nearby,
rough or neglected streets first; robberies are half as likely around those homes that
month and the next. Security orders are carried out by one of the station's own staff.
Suspects who respect you go quietly, but below 55 respect some run for it and below 35
some fight the officer off. Experienced officers run faster and lose fewer struggles; a
suspect who stays free for 30 seconds gets away, usually to join the rebels, and the money is
spent. Those caught are walked to the cells. The suspect's family (−12 respect, −25 for an
elimination) and anyone who saw it (−4, −10) hold it against you, fading over a year.

**Rebels, strikes and coups build up.** The most disaffected adults (respect below
20, belonging to a faction that dislikes you, and without young children) may leave
town to join the rebels at a jungle hideout you can see grow, tent by tent. Each month
soldiers and police capture some; when rebels outnumber your soldiers they raid a
business for treasury money, and a bold band may try it against a stronger army and lose;
ten or more rebels outnumbering your forces two to one storm the palace. When
over 30% of adults are unhappy, strike pressure builds (with a warning at 60%) until a
two-month general strike cuts output. Unhappy militarists with an army behind them
plot a coup over several months, with rumors at 50% and open plotting at 80% before
they strike; soldiers whose respect for you is 50 or more, and the police, defend the palace. The Almanac's Security section shows rebels, forces and both meters.
Amnesty brings rebels home as the same people, but only those who can see that things
have improved: each rebel remembers the island's approval when they fled and accepts once
it is at least 5% higher (all of them at 10% or more, about half at 5–10%). After that,
rebels drift home on their own as conditions improve, four times as readily while Amnesty
lasts. Rates are Palmarico estimates.

**Immigration and emigration** follow how the island looks to outsiders. Each month
prospective immigrants rate its attractiveness from open jobs, average pay, homes with
room, residents' wellbeing and approval (shown in the Almanac's Migration section).
Below 40 nobody comes; at 80 the open gateways fill: a staffed Dock brings up to 2 a
month (1 if unstaffed), a staffed Airport 3 more and an open Immigration Office 1 more,
scaled by population-growth policy; closing the office stops arrivals. Households
whose adults all have very low respect and who lack a job or a proper home may
emigrate, up to two households a month. Weights and rates are Palmarico estimates.

**Land and resources** matter. When you place a farm, mine, logging camp or wharf,
the status bar shows a survey of the site, and for farms and mines coloured squares
around the footprint show each tile's quality (green good, yellow fair, red poor) for
the selected crop or for ore. Farms record how well the land suits each
crop (bananas and sugar like jungle, corn and tobacco open grass, coffee hills) and
yield from half to one and a half times the base harvest accordingly; changing crops
means replanting, with no harvest for 3 months. Mines record finite reserves of gold
(rare), iron and bauxite, richer on rocky high ground, and stop when the chosen ore
runs out. Small ore veins are also scattered across the lowlands, marked only by a few
small gray stones (the resource overlay shows them clearly): a mine on
one finds a rich seam of that mineral, often richer than the mountains. Logging camps fell 2 nearby trees per load and you can watch the forest
thin; each felled tree comes back as a sapling where it stood and is grown in about 4 years
(2 with a Horticulture Station), up to the original stand. Wharves
catch more over open, deep water. Ranches start with 6 animals and the herd grows to
20 while staffed, raising output. Inspect these buildings to see soil, reserves,
timber, fishing grounds or herd size. All of these values are Palmarico estimates.

The Almanac's **Treasury** table is a reconciled ledger: opening balance, income and
spending by category (exports, imports, rent, service visits, tourism, interest, the
monthly grant, aid, construction and upgrades, upkeep, wages, edicts, policy costs,
recruitment and raids) and closing balance, for this month so far and last month.
Twelve months are kept. Anything the ledger cannot explain shows as "Unexplained".

Normal islands also use an **inventory economy with imports and exports**. Farms,
mines, logging camps and wharves harvest into their own stockpile (8 loads); food
crops feed islanders first and only the surplus is stocked. Full storage pauses
production. Teamster's Offices carry the goods (fewer over long trips); a producer whose
storage is still full sends one of its own workers with a single load a month. Loads go first to factories that use
them, which turn inputs into rum, cigars, jewelry, furniture, lumber or canned goods
one load for one load. Light valuables (jewelry, cigars) go to the **Airport**,
whose monthly air cargo sells them for a 10% freight fee; everything else waits at
the **Dock** (120 loads) for a freighter, which calls every 3 months and buys what the
dockworkers can load. Export income is paid only when goods are sold. Tick
**Import missing inputs** on a factory to buy its inputs abroad at a 25% markup:
gold flies in monthly through the Airport and anything else arrives by freighter,
then teamsters carry it to the factory. Inspect a producer, factory, Dock or Airport
to see its stock, storage and trade status; the Almanac summarizes stock and last
month's trade. Storage, hauling, freighter timing and prices are Palmarico estimates.
Teamsters walk out from their Teamster's Office pushing handcarts, load up at the
producer, deliver along walkable, road-aware routes and walk back. Every cart is pushed by
one of the office's own employees, so there are never more carts out than teamsters: click
one to open their details. A producer whose storage fills up before
teamsters come sends one of its own workers off with a load.
Goods waiting at a Dock stand on its loading yards in labelled crates, one per load, the front
crate of each good open to show what it is. A farm's harvest is stacked in its yard the same way until the
town or a teamster's cart collects it. Teamsters set off from their office in time to meet the ship and carry the crates up its gangway, and carts arriving meanwhile go straight
aboard; if no teamster is free, dockworkers load it. Freighters visibly sail in to each staffed Dock, moor while loading and sail away.
When tourists land or leave, a liner calls at the dock they use (a yacht when everyone landing is wealthy),
and they come ashore once it has tied up.
Carts and ships are animations of the monthly result; they do not change the economy.
Older saves keep monthly export income until **Enable inventories and freighters**
is chosen in the Game menu.

With no construction
selected, click a building to inspect it and change a farm's crop, a pub's
dress code, a restaurant's table setting or a Teamster's Office's work hours.
Building and citizen details replace the middle of the bottom HUD, between the
minimap and island stats; they no longer open side popups. Building inspection
shows finances, service visits/quality, staffing and available operating options.
**Demolish building** in that same bottom panel marks it at once. There is no construction
refund. On a normal island the building is not
removed at once: it joins the construction queue and laborers from a Construction
Office (or the palace crew) come and take it down course by course inside scaffolding,
which takes about 40% of the work of building it. It keeps working until then, the
High priority box moves the job up the queue. Builders set out ten seconds later; until they
start, **Cancel demolition** stops it. New buildings can be plotted over shacks and rubble:
the shacks are marked with a red cross and the new building's crew takes them down first.
Roads are lifted at once. When it comes down, residents are evicted: they move to
another home (or build shacks if needed) and resent it, losing up to 15 respect that
fades over a year. Unfinished visits stop, affected
security orders refund their reserved funds, and inmates in a removed prison are
released. The palace and pre-placed historic landmarks are protected.
The small **Game menu** button beside the pause control opens the **Options** popup
over the island, a wooden cabinet of large buttons; the island pauses while it is open
and Esc steps back. **Almanac** opens the View panel; **Settings** holds autosave and
the simulation conversions; **Save island** writes three browser slots or exports a
JSON backup (up to 16 MB); **Load island** restores a slot, the autosave or an imported
file; **New island** and **Restart** start over; **Back to island** closes it.
Loading or replacing a slot requires confirmation. Autosave runs every three game
months and can be turned off in Settings; the preference is kept in this browser.
Opening the page picks up an autosave from the last two hours (`src/logic/resume.ts`),
unless a new island, scenario or restart was chosen since, or that reign is over.
Settings also chooses **graphics quality**: High (sharp, soft shadows, smoke), Balanced
(slightly softer image, lighter shadows) or Performance (no shadows or smoke, standard
resolution). It changes only the drawing, never the simulation.
When a reign ends the popup opens with an end-of-reign summary. Starting over does not delete your save slots.
Saves include modified terrain, surviving trees, building identities/options,
individual needs, indoor visits/routes, security reservations/units, edicts,
elections, RNG, calendar/daylight timing and camera view. Invalid files and storage
failures are reported without silently discarding the current island or prior slot.
Citizen inspection shows personal needs, home/work and edict/order status.
Close the details or press Escape to return to the previous menu; Build, Edicts
and View also leave inspection. Drag or use the arrow
keys to pan; scroll or use the minimap buttons to zoom. The minimap buttons also
rotate the camera. The minimap outlines the camera's view at sea level; click
the map to move there, or focus it and use the arrow keys to pan. In the stats panel, click the green bars to select game speed
from 1× to 5×; the pause button pauses or resumes at the selected speed. Building options include crops, pub dress code, restaurant table settings, teamster work hours, and immigration policy. Open **Edicts** to browse the five policy categories; each entry shows its cost, requirements, effect, active status, and cooldown, and toggle edicts can be cancelled.

The visual day–night cycle lasts two minutes at 1× speed, follows the selected
simulation speed and pauses with the game. Buildings and trees cast sunlight
shadows; the water darkens at night. Windows and lamps glow after dusk, with
local exterior lighting on buildings near the camera.

Open the music player with the music-note button in the bottom-right panel.
Playback starts when you press Play and continues independently of simulation
pause. The player cycles through audio files in `public/sounds/music`; add or
remove MP3, OGG, WAV, M4A, AAC, FLAC or WebM files and restart the development
server (or rebuild for production) to refresh the playlist. Supported playback
formats depend on the browser.

Choose a crop when placing a farm: corn, pineapple, coffee, sugar, tobacco,
papaya or bananas. As in Tropico 1, a farm's 4×3 footprint holds the farmhouse,
and it plants up to 24 tiles of its crop on open, dry, fairly level land within
two tiles of the farmhouse (away from trees and other buildings). Neighbouring
farms do not share tiles. You may build over crop tiles; the crops give way, and
residents' automatically built shacks avoid them. Field size is visual only and
does not yet change production. The starting farm grows corn. Change crops by inspecting a placed farm. Corn and
fruit provide food and income, while coffee, sugar and tobacco are cash crops
that provide more income but no food. The crop selector shows each crop's
monthly income and food output at full staffing, before upkeep; actual output
scales with the island-wide staffing ratio. These values are prototype balancing,
not a simulation of crop inventories or market prices. Farms cost $1,000 and
provide four jobs.

Pubs cost $800, provide two jobs, and have a capacity of eight and base service
quality of 35. Choose a dress code when placing or inspecting one. As a temporary
aggregate model, half the residents (rounded down) are eligible for upscale
pubs; everyone can visit pubs with no dress code. Each resident makes at most
one estimated pub visit per month. Upscale pubs are allocated eligible visitors
first, then unrestricted pubs use the remaining residents; each group is
allocated in construction order. Capacity is reduced by the island-wide
staffing ratio, rounded down, and each visit earns $15 before upkeep. Inspect a
pub to see its estimated visits and income. These are prototype assumptions:
individual citizens, actual wealth, tourists and service quality effects are
not included in pub income estimates yet. Actual citizen service trips separately
consider personal needs, quality, distance, operation, capacity and dress code.

Restaurants cost $2,000, provide two cook jobs, and seat up to ten diners with
base service quality 40. Choose a table setting when placing or inspecting one:
paper placemats halve upkeep but reduce quality by 10%; cloth napkins keep the
listed $40 upkeep and quality; linen tablecloths raise upkeep by 50% and quality
by 20%. As a temporary aggregate model, each resident makes at most one
estimated restaurant visit per month, residents fill higher-quality restaurants
first (then in construction order), capacity is reduced by the island-wide
staffing ratio, and each visit earns $20 before upkeep.

Teamster's Offices cost $2,000, provide eight teamster jobs and $40 monthly
upkeep, and occupy 3×2 tiles. As a temporary aggregate model of teamsters
hauling goods, each staffed office raises farm and ranch income: normal hours
by 10%; Sweat Shop (extra long hours) by 15% but lowers approval by 3; and
Easy-Does-It (workers leave 20% earlier) by 8% while raising approval by 2. The
combined bonus is capped at 30% and scales with the island-wide staffing ratio.
Choose work hours when placing or inspecting an office. Individual teamsters,
goods and job happiness are not simulated yet.

Mines produce one load per month at full staffing. Inspect a mine to select
gold, iron or bauxite: their estimated raw export prices are $260, $160 and
$200 per load respectively, before bonuses and upkeep. Jewelry factories use
gold but not iron or bauxite. Existing mines default to gold. This selector is
provisional: mineral deposits, depletion and deposit-dependent placement are
not yet simulated.

At 1× speed, one month passes every ten seconds (`monthSeconds` in `src/logic/calendar.ts`);
higher speeds accelerate the calendar, walking and building work alike. Construction costs are paid immediately;
each month the treasury receives a $100 grant plus building revenue minus
operating upkeep and active edict costs, with recurring edict income added. Farms
supply food, houses provide capacity, and clinics improve approval. Ranches also
produce food and income. Production scales with the population available for all
jobs. The slush fund starts at $0 and receives proceeds from the Special Building
Permit edict. If
approval is at least 60%, residents arrive when there are spare homes and jobs;
if it falls below 35%, residents leave.

Visible residents move between assigned homes, jobs and available services
such as clinics, marketplaces, pubs and restaurants. Residents appear when the island starts
and as the population grows. They take varied routes around buildings, trees
and one another on dry land, including gaps between buildings that are wide
enough to pass. When they reach a home, workplace or service they go inside and
disappear from view for a while before stepping out again. Residents only enter
their own home; they never go inside other residents' housing. Individual movement
now drives personal service satisfaction, but not production or aggregate pub and
restaurant income estimates. The game has versioned save/load and optional roads.
Elections and superpower relations create win/loss conditions.

Build → Infrastructure → Road places 1×1 dirt-road tiles (the only kind of road, as in
the original). Drag to lay a continuous route, which passes over anything in the way; Shift-drag removes only roads.
Roads lie on the slope as it is instead of levelling it, and cannot climb cliffs.
Laying road charges once
per new tile, including current construction-cost policies; overlapping existing
roads costs nothing. Roads can also be inspected and demolished in the bottom HUD.
People, dispatched officers and teamsters with their handcarts go out of their way
to take a road and move 50% faster on road tiles, returning to ordinary speed at road edges.
Off-road travel still works. The $10 base price and speed bonus are Palmarico estimates.
Roads persist in saves and render as a batched surface rather than one
draw call per tile.

Citizen details also show a persistent generated name, calendar age, birthplace
and actual personal cash. Bribe pays its target $1,000 once; Tax Cut pays every
resident $100 once. Cash survives expiry of the temporary respect effects and
save/load. Version-1/2 saves migrate to version 23 without replaying historical
edict payments; version 1 receives generated adult profiles and zero initial cash.

New normal islands use individual employment: one qualified job per citizen,
matching staff silhouettes and operational staffing, editable monthly wages
($1–$50), actual treasury payroll and persistent professional experience. Open a
worker's building in the bottom inspector to change pay or open-job limits. Pay is
set on a grid of 50 coins, one per dollar: click a coin to pay up to it (hover
previews; arrow keys step $1, Page Up/Down $10).
Shift-click a worker silhouette to confirm dismissal, optionally closing the vacancy.
Fired workers cannot reapply to that employer for two years; replacing a demolished
building creates a different employer. These controls and restrictions survive saves;
version-3 saves migrate with their existing jobs and an empty dismissal history.
Citizen inspection shows reapplication restrictions and estimated job satisfaction:
pay relative to education and unemployment affect personal respect and election support.
Industries also sell **upgrades** in their panel, from the original's building
reference: a Toolshop (+40% logging) and Horticulture Station (forest regrows twice as
fast) for logging camps, a Crusher (+15% iron) and Screener (+10% bauxite and gold) for
mines, a Smokehouse (+20%) for ranches, Skylights (+15 job satisfaction) for cigar and
jewelry factories, a Jeweler's Guild and Finishing Shop for jewelers, Mulching Machinery
(+20%) for lumber mills and furniture factories and a Flash Freezer for canneries.
Upgrades marked with MW draw that much electricity and do nothing without power.
Logging camps can also switch to **selective harvest**: 30% less timber, but only half as
many trees felled per load, so the forest lasts far longer.
Farms, ranches, mines, logging camps, wharves, factories and construction offices can be
switched from **Sweat shop** to **Easy-does-it** in their panel: 20% less output (or slower
building) but +15 job satisfaction for their workers, handy before an election.
A long walk from home to work also lowers it: past 20 tiles each 2 more tiles cost a
point (up to 20), so housing near jobs keeps workers content.
Detained citizens and enrolled students receive no extra unemployment penalty; pooled islands retain their
previous ratings. Educated-worker delegation rewards create two real high-school
graduates in individual mode; these delegation gifts still arrive immediately.
Educated workplaces also hire from abroad with one click, with estimated
escalating fees and a saved next-month arrival queue. Recruits enter near an open
dock as real qualified citizens; missing docks delay them. Fees are charged once,
and closing/demolishing the intended workplace does not cancel paid travel or
guarantee a job. Inbound workers appear in inspection and the almanac. Version-4
saves migrate without inventing historical hiring fees or arrivals.
Ordinary immigrants and delegation arrivals on individual islands also enter near
an open Dock when available, then walk to their routines. Existing citizens are
not relocated, and reloading preserves arrivals' saved positions. Without an open
Dock these arrivals retain the inland fallback; only paid recruits wait for a
Dock. Airport passenger travel and actual ship schedules remain unimplemented.
Street characters and bottom-inspector silhouettes share occupational clothing
colors for medical, clergy, police/prison, military, office/media and teaching
staff. Farmers go barefoot in wide straw hats, with a blue shirt and rolled brown trousers or a blue
dress; teamsters wear a red billed cap, khaki shirt and jeans, in the street and behind a handcart. Changing jobs or becoming unemployed updates
clothes while preserving identity; saved jobs reconstruct the same appearance.
These are Palmarico-specific color cues, not completed profession/life-stage models.
Two years in a row in the same line of work make someone a **senior** (silver in the staff
list): 10% more pay, from the treasury, and 1.25× the work. Four years make them **elite**
(gold): 25% more pay and 1.75× the work. That covers goods, building, hauling, teaching and
seeing visitors. A different job, or a month without one, starts the count again.
Retained professional experience improves completed citizen services, with a bounded
estimated quality bonus shown in building inspection. Novices dilute the bonus and
experience in unrelated professions does not count.
New normal islands earn one profession-experience month only after completing
an indoor work shift, capped once per calendar month even after changing jobs.
Travel and unfinished or interrupted shifts earn nothing. This growth rate is a
Palmarico estimate. Version-1–6 saves and the showcase retain assigned-month
experience until confirmed conversion in the Game menu; existing skills, jobs
and cash stay intact. Version 7 saves pending shifts and the last practiced month,
including mid-shift export/import without replaying rewards.
Monthly payroll and base production remain assignment-based, not attendance-based.
Individual farm, ranch, fishing, mining, logging and factory output now includes
the same bounded profession-skill estimate: up to +15%, averaged across current
staff with each worker capped at 60 practiced months. Novices dilute it; unrelated
experience does not count. Production efficiency appears in bottom inspection.
Raw output and food supply increase together; skilled factory capacity still
requires available inputs. Individual lumber mills no longer create lumber without
processing logs. Pooled economies retain their old rates. Longer commutes delay
skill growth, but there is not yet a direct missed-shift production penalty or
real goods inventory/hauling.
Tourist-facility inspection uses the same bounded staff-skill quality estimate.
Novices dilute it; unrelated experience does not count, and pooled quality is
unchanged. Tourist movement, satisfaction, arrivals and receipts are still
aggregate estimates and do not yet use this rating.
Existing saves and the developer showcase retain the old pooled economy until you explicitly enable
individual employment in the Game menu; save a backup before converting.
New normal islands also use actual school attendance. Unemployed adults enroll
when staffed seats and better-paying educated vacancies are available. Students
walk to school, appear as distinct student silhouettes in bottom inspection, and
earn learning progress only after completed classes, at most once each month.
Estimated courses take 12 high-school or 24 college monthly visits at full staffing
and normal education policy; partial staffing slows progress. Graduates apply for
real jobs, and interrupted enrollment retains learning progress across saves.
Version-1–5 saves keep legacy graduation credits until you explicitly enable
school attendance in the Game menu. Conversion preserves degrees but clears unused
teaching fractions; save a backup first. Employed-adult enrollment, intelligence
and original graduation formulas remain provisional. Children, families, retirement, rent and personal service charges
remain future work.

Click a citizen, or the population readout, to inspect their food, health care,
religion and entertainment meters. These decline over time. During service trips,
citizens favor useful nearby facilities, including food farms, ranches, fishing
wharves and markets. Satisfaction improves only after completing a visit inside;
better-quality facilities can restore a higher score. Closed, unstaffed or
unpowered services cannot help, and food services require island food production.
Monthly capacity is shared between actual visitors, with at most one successful
visit per need per citizen each month. These visits do not charge service fees a
second time. Personal wellbeing affects estimated respect and election support;
placing a building alone does not replenish these four meters.

Every citizen has **priorities**: they weigh food, health care, religion, entertainment,
housing, their job, environment, safety and liberty differently (the devout care about
church, the green about pollution, older people about health, the young about fun,
the educated about liberty, married couples about housing). The citizen inspector shows
their **happiness** (satisfaction in each part of life, weighted by those priorities),
the two things they care about most, their political **respect**, and any **temporary**
effects such as a bribe, prison or an unsolved robbery, with months left. Unmet
favourite needs cost more respect; a bribe raises respect but not happiness.
A completed visit leaves that need at 50 plus half the building's quality, so a plain clinic
(35) gives 67 and a good hospital (90) 95. While out, people go on to any other need below 70
(up to three more stops) before heading home. Needs pause while detained and resume after release. Decay, capacity rounding and
wellbeing weights are prototype balance values; individual inventories, illnesses
and starvation deaths are not yet simulated. The existing aggregate approval and
production estimates remain in place.

Citizens petition for elections before polling day. Accept for a twelve-month
campaign, or refuse: liberty and U.S. relations fall, and every adult respects you less,
the more so the more they care about liberty and expect elections, until a vote is held.
Refusing twice in a row brings people into the streets and recruits to the rebels. Petitions and the fair-or-rigged ballot decision one month before polling
pause the simulation until you respond. These prompts appear as centered, textured
paper letters with keyboard-accessible choices. Required decisions cannot be
dismissed with Escape; ongoing campaign letters can be closed and reopened without
blocking normal island play. The letter shows estimated support and lets you
inspect the opponent in the bottom HUD; completed actions against that citizen
can intimidate voters, but queued police or military orders do not.
Early Elections starts a campaign immediately and has a three-year cooldown.
Martial Law cancels an upcoming election. Results remain in the Almanac.

Ground textures: [Cethiel's texture collection](https://opengameart.org/content/textures-collection).

Newly added buildings pay operating upkeep in proportion to their staffed fraction (staffless landscape items retain fixed upkeep), keeping the development showcase affordable while preserving the original buildings’ monthly balance rules.

Building inspection shows individual, clickable citizen silhouettes for assigned
staff and current indoor guests, plus residents at home. Their appearance matches
the street models. Tourist lodging displays individually registered guests
separately; tourist movement is not simulated.

## Performance checks

Crowd collision checks use nearby-person and building spatial indexes instead of
scanning the whole island for every step. Walking tiles and service-provider
lookups are cached, with invalidation when terrain, buildings or snapshots change.
Citizen and election inspectors plan only their displayed citizen's service trip.

Route searches settle for a good way over the very best (`haste`), look over a limited
amount of ground each frame (`routeTilesPerFrame`; whoever is left waits a frame) and
remember walled-in ground, so nobody searches the whole island for a way there. What each
building does to its surroundings is worked out once for all homes.

A building's plain parts are joined into a few meshes (`src/scene/bake.ts`); models of one
type share that geometry, flagged `sharedGeometry`, which must never be disposed of. All
the people in view are drawn together (`src/scene/crowd.ts`), trees are drawn in patches
with sparser leaves from far off, and only the crop fields that changed are drawn again.

Like parts of all finished buildings are drawn together too (`src/scene/building-batches.ts`);
whatever adds to or takes from a finished model must call `redecorated`. The scene, finished
buildings and trees are not placed anew each frame, so moving one needs `updateMatrixWorld`.
Citizens are rated once per snapshot (`settleRatings`).

Building pictures share one renderer and are drawn one at a time in idle moments after
loading, so build tabs open with them ready. HUD parts read only what they show through
`useGame` (`src/hud/use-game.ts`), so an update of the game does not redraw the whole HUD.

Run the synthetic CPU benchmark with:

```sh
node --experimental-strip-types --import ./tests/ts-resolve.mjs tests/residents.bench.mjs
```

It measures planning and steady walking for 100, 400 and 800 citizens with 256
buildings, reporting median milliseconds and a deterministic position checksum.
It does not measure rendered FPS, GPU cost or worst-case pathfinding spikes.
