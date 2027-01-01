import React, { useEffect, useState } from "react";
import Desk, { PinList, PinScale, Scroll, Stamp } from "./Desk";
import LeaderPortrait, { type PortraitLook } from "./LeaderPortrait";
import { backgroundIds, backgrounds, effectRows, flawFunding, flawIds, flaws, leaderOptions, leaderParams, maxFlaws, maxTraits, parseLeader, riseIds, rises, traitIds, traits, type Leader, type LeaderOption } from "../logic/leader";
import { mapDefinitions, mapIds, type MapId } from "../logic/maps";
import { listIslands, type IslandHeader } from "../logic/island-storage";
import { startAt } from "../logic/resume";
import { circumstanceIds, circumstances, eventDetails, eventOdds, goalIds, goals, reckoningYear, reignLengths, type CircumstanceId } from "../logic/rules";
import { coverLevels, difficulties, difficultyDetails, islandSizeDetails, islandSizeOf, islandSizes, mineralDetails, parseSetup, randomSeed, setupDifficulty, setupParams, shapeChoices, shapeDetails, stabilities, stabilityDetails, startingPopulations, terrainStyleDetails, vegetationDetails, waterDetails, type IslandSetup, type ShapeChoice } from "../logic/setup";
import { mineralRichnesses, terrainStyles } from "../logic/terrain";

const candidates: { name: string; look: PortraitLook; leader: Leader }[] = [
  { name: "Comandante Ríos", look: { hair: "swept", beard: "full", hat: "beret" }, leader: { background: "organizer", rise: "workersRevolt", traits: ["charismatic", "tireless"], flaws: ["hotTempered", "xenophobe"] } },
  { name: "Don Aurelio Paz", look: { hair: "short", moustache: true }, leader: { background: "planter", rise: "landslide", traits: [], flaws: [] } },
  { name: "Doña Inés Valdés", look: { hair: "bun", woman: true }, leader: { background: "professor", rise: "socialist", traits: ["bookish", "diplomat"], flaws: ["pompous"] } },
  { name: "General Montalvo", look: { hair: "short", moustache: true, hat: "cap", glasses: true }, leader: { background: "colonel", rise: "coup", traits: ["lawman", "organized"], flaws: ["paranoid", "drinker"] } },
  { name: "Papi Delgado", look: { hair: "bald", beard: "goatee", glasses: true }, leader: { background: "distiller", rise: "bought", traits: ["financier", "sociable"], flaws: ["gambler", "philanderer"] } },
  { name: "Marisol Luna", look: { hair: "curls", woman: true }, leader: { background: "crooner", rise: "uprising", traits: ["charismatic", "warm"], flaws: ["crowdPleaser"] } },
  { name: "Padre Anselmo", look: { hair: "bald", beard: "full" }, leader: { background: "seminarian", rise: "anointed", traits: ["incorruptible", "frugal"], flaws: ["zealot", "miser"] } },
];

const pages = ["background", "rise", "traits", "flaws", "summary"] as const;
type DossierPage = typeof pages[number];
const titles: Record<DossierPage, string> = { background: "Background", rise: "Rise to Power", traits: "Qualities", flaws: "Flaws", summary: "Summary" };
const lists: Record<Exclude<DossierPage, "summary">, { ids: readonly string[]; options: Record<string, LeaderOption> }> = {
  background: { ids: backgroundIds, options: backgrounds }, rise: { ids: riseIds, options: rises }, traits: { ids: traitIds, options: traits }, flaws: { ids: flawIds, options: flaws },
};

const Effects: React.FC<{ options: LeaderOption[] }> = ({ options }) => (
  <dl className="dossier__effects">{effectRows(options).map((row) => <div key={row.label}><dt>{row.label}</dt>{row.value && <dd>{row.value}</dd>}</div>)}</dl>
);

/** The dossier: a stack of pages, turned one at a time. */
const Dossier: React.FC<{ leader: Leader; onChange: (leader: Leader) => void; honest: boolean; onHint: (hint: string) => void; onDone: () => void }> = ({ leader, onChange, honest, onHint, onDone }) => {
  const [page, setPage] = useState<DossierPage>("background");
  const [read, setRead] = useState<string | null>(null);
  const turn = (next: DossierPage) => { setPage(next); setRead(null); };
  const at = pages.indexOf(page);
  const chosen = page === "summary" ? [] : ([] as string[]).concat(leader[page]);
  const limit = page === "traits" ? maxTraits : page === "flaws" ? maxFlaws : 1;
  const blocked = (id: string) => limit > 1 && !chosen.includes(id) && (chosen.length >= limit || id === "incorruptible" && !honest);
  const choose = (id: string) => {
    setRead(id);
    if (page === "background" || page === "rise") onChange({ ...leader, [page]: id });
    else if (!blocked(id)) onChange({ ...leader, [page]: chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id] });
  };
  const list = page === "summary" ? null : lists[page];
  const reading = list && (read ?? chosen.at(-1) ?? list.ids[0]);
  return (
    <div className="dossier">
      <div className="dossier__page dossier__page--left">
        {pages.slice(0, at).map((done) => <button key={done} type="button" className="dossier__tab dossier__tab--turned" onClick={() => turn(done)} aria-label={`Back to ${titles[done]}`}><span>{titles[done]}</span></button>)}
        <h2>{titles[page]}</h2>
        {list ? <div className={`dossier__list${list.ids.length > 20 ? " dossier__list--long" : ""}`} role="group" aria-label={titles[page]}>
          {list.ids.map((id) => <label key={id} className={blocked(id) ? "is-blocked" : undefined} onPointerEnter={() => { setRead(id); onHint(blocked(id) ? "" : `Click to ${chosen.includes(id) && limit > 1 ? "remove" : "choose"}`); }} onPointerLeave={() => onHint("")}>
            <input type={limit === 1 ? "radio" : "checkbox"} name={page} checked={chosen.includes(id)} disabled={blocked(id)} onChange={() => choose(id)} onFocus={() => setRead(id)} />
            <i aria-hidden="true" />{list.options[id].label}
          </label>)}
        </div> : <ul className="dossier__chosen">{leaderOptions(leader).map((option) => <li key={option.label}>{option.label}</li>)}</ul>}
        {limit > 1 && <p className="dossier__picks">Picks remaining: {limit - chosen.length}</p>}
      </div>
      <div className="dossier__page dossier__page--right">
        {pages.slice(at + 1).reverse().map((later) => <button key={later} type="button" className="dossier__tab" onClick={() => turn(later)}><span>{titles[later]}</span></button>)}
        <h2>{titles[page]}</h2>
        {list && reading ? <>
          <h3>{list.options[reading].label}</h3>
          <Effects options={[list.options[reading]]} />
          {page === "flaws" && <p>Campaign funds +${flawFunding.toLocaleString("en")}</p>}
        </> : <Effects options={leaderOptions(leader)} />}
        <Stamp onClick={() => { if (page === "summary") onDone(); else turn(pages[at + 1]); }} />
      </div>
      <i className="paper-clip" aria-hidden="true" />
    </div>
  );
};

/** The island from the side: as high as its elevation and as wide as its map. */
const Profile: React.FC<{ setup: IslandSetup }> = ({ setup }) => {
  const right = 500 + islandSizes.indexOf(setup.size) / (islandSizes.length - 1) * 460;
  const top = 250 - terrainStyles.indexOf(setup.terrain) / (terrainStyles.length - 1) * 190;
  const half = right / 2 * (0.78 - (setup.water - 3) * 0.08);
  const rise = 275 - top;
  const ridge = [[-1, 0], [-0.86, 0.05], [-0.52, 0.2], [-0.4, 0.54], [-0.32, 0.6], [-0.22, 0.58], [-0.1, 0.86], [0, 1], [0.15, 0.84], [0.24, 0.55], [0.4, 0.55], [0.58, 0.38], [0.78, 0.15], [0.9, 0.06], [1, 0]]
    .map(([x, y]) => `${(right / 2 + x * half).toFixed(0)} ${(280 - y * rise).toFixed(0)}`);
  const trees = Array.from({ length: setup.vegetation ** 2 * 3 }, (_, index) => {
    const x = Math.sin(index * 91.7) * 0.8;
    return <circle key={index} cx={right / 2 + x * half} cy={276 - (1 - Math.abs(x)) ** 1.5 * rise * 0.75 * (Math.abs(Math.sin(index * 47.3)) * 0.9 + 0.05)} r="3" />;
  });
  return (
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="hillside" x2="0" y2="1"><stop stopColor="#8fa25c" /><stop offset="1" stopColor="#38581f" /></linearGradient></defs>
      <path d={`M0 264h${right}v20H0z`} fill="#1f5a8f" /><path d={`M0 264h${right}`} stroke="#14283d" strokeWidth="3" />
      <path d={`M${ridge.join("L")}Z`} fill="url(#hillside)" stroke="#1c2a10" strokeWidth="2" strokeDasharray="5 1" /><g fill="#1f3b12">{trees}</g>
      <path d={`M0 ${top}h${right}`} stroke="#b5533a" strokeWidth="2" /><path d={`M${right} 0v284`} stroke="#6d5f2b" strokeWidth="2" />
      <path d="M0 284h1000" stroke="#5f5620" strokeWidth="5" /><path d="M0 0v286" stroke="#a5604c" strokeWidth="5" />
    </svg>
  );
};

type Step = "island" | "rules" | "leader" | "dossier";

/** Founding a new island: the map, the rules of the reign, then El Presidente. */
const NewIsland: React.FC<{ initial?: Partial<IslandSetup>; onCancel: () => void }> = ({ initial, onCancel }) => {
  const [setup, setSetup] = useState<IslandSetup>(() => {
    const params = new URLSearchParams(window.location.search);
    return { ...parseSetup(params), ...(params.has("seed") ? {} : { seed: randomSeed() }), ...initial };
  });
  const [step, setStep] = useState<Step>("island");
  const [hint, setHint] = useState("");
  const [leader, setLeader] = useState<Leader>(() => parseLeader(new URLSearchParams(window.location.search)) ?? candidates[0].leader);
  const [candidate, setCandidate] = useState(0);
  const [islands, setIslands] = useState<IslandHeader[]>([]);
  useEffect(() => { listIslands().then(setIslands, (error: unknown) => setHint(`Unable to list drawn islands: ${String(error)}`)); }, []);
  const change = (values: Partial<IslandSetup>) => { setSetup({ ...setup, ...values }); setHint(""); };
  const fixed = setup.map !== "palmarico" || Boolean(setup.custom);
  const go = (next: Step) => { setStep(next); setHint(""); };
  const back = () => step === "island" ? onCancel() : go(step === "rules" ? "island" : step === "leader" ? "rules" : "leader");
  const rating = <p className="scroll__rating">Difficulty Rating: {setupDifficulty(setup)}%</p>;
  const scale = <T,>(label: string, stops: readonly T[], value: T, detail: (value: T) => string, pick: (value: T) => Partial<IslandSetup>, options: { disabled?: boolean; vertical?: boolean } = {}) =>
    <PinScale label={label} stops={stops.length} value={Math.max(0, stops.indexOf(value))} detail={detail(value)} onHint={setHint} {...options}
      onChange={(index) => { const next = stops[index]; setSetup({ ...setup, ...pick(next) }); setHint(detail(next)); }} />;
  const show = (by: number) => {
    const next = (candidate + by + candidates.length) % candidates.length;
    setCandidate(next);
    setLeader(candidates[next].leader);
  };
  const begin = () => {
    const url = new URL(window.location.href);
    const params = setupParams(setup);
    leaderParams(setup.goal === "fortune" ? { ...leader, traits: leader.traits.filter((id) => id !== "incorruptible") } : leader, params);
    url.search = params.toString().replace(/=(&|$)/g, "$1");
    startAt(url.href);
  };
  return (
    <Desk hint={hint} onBack={back}>
      {step === "island" && <Scroll label="The island">
        <div className="scroll__top">
          <div className="scroll__seal"><small>Oficiado</small><b>Palmarico</b><small>Información</small></div>
          <div className="scroll__scales">
            {scale("Vegetation", coverLevels, setup.vegetation as 3, (value) => vegetationDetails[value - 1], (vegetation) => ({ vegetation }), { disabled: fixed })}
            {scale("Water Coverage", coverLevels, setup.water as 3, (value) => waterDetails[value - 1], (water) => ({ water }), { disabled: fixed })}
            {scale("Minerals", mineralRichnesses, setup.minerals, (value) => mineralDetails[value], (minerals) => ({ minerals }), { disabled: Boolean(setup.custom) })}
            {scale("Population", startingPopulations, setup.population as 30, (value) => `${value} people to start`, (population) => ({ population }))}
          </div>
        </div>
        <div className="scroll__chart">
          {scale("Elevation", terrainStyles, setup.terrain, (value) => terrainStyleDetails[value], (terrain) => ({ terrain }), { disabled: fixed, vertical: true })}
          <div className="scroll__profile"><Profile setup={setup} /></div>
          <div className="scroll__size">{scale("Map Size", islandSizes, setup.size, (value) => islandSizeDetails[value], (size) => ({ size }), { disabled: fixed })}</div>
        </div>
        <div className="scroll__foot">
          <svg className="scroll__compass" viewBox="0 0 160 110" aria-hidden="true"><path d="M70 2 62 30l8-4v60h2V4Z" fill="#1d1810" /><text x="52" y="62" fontFamily="Snell Roundhand, cursive" fontSize="34" fill="#1d1810">N</text>
            <path d="M5 98h22v8H5zm22-10h22v10H27zm22 10h42v8H49zm42-10h62v10H91z" fill="#1d1810" /></svg>
          <div className="scroll__land">
            <label>Map <select value={setup.custom ? `custom:${setup.custom}` : setup.map} onChange={({ target: { value } }) => {
              if (!value.startsWith("custom:")) { change({ map: value as MapId, custom: undefined, ...(value === "palmarico" ? {} : { size: mapDefinitions[value as MapId].size }) }); return; }
              const custom = value.slice(7);
              change({ map: "palmarico", custom, size: islandSizeOf(islands.find((island) => island.id === custom)?.size ?? 0) ?? setup.size });
            }}>
              {mapIds.map((id) => <option key={id} value={id}>{id === "palmarico" ? "Uncharted" : mapDefinitions[id].name}</option>)}
              {islands.map((island) => <option key={island.id} value={`custom:${island.id}`}>{island.name}</option>)}
              {setup.custom && !islands.some((island) => island.id === setup.custom) && <option value={`custom:${setup.custom}`}>Drawn island</option>}
            </select></label>
            <label>Coast <select value={setup.shape} disabled={fixed} onChange={(event) => change({ shape: event.target.value as ShapeChoice })}>
              {shapeChoices.map((shape) => <option key={shape} value={shape}>{shapeDetails[shape]}</option>)}
            </select></label>
            <label>Chart No. <input type="number" min={1} max={999999} value={setup.seed} onChange={(event) => change({ seed: Math.max(1, Math.floor(Number(event.target.value) || 1)) })} />
              <button type="button" onClick={() => change({ seed: randomSeed() })}>Another</button></label>
          </div>
          {rating}
          <Stamp onClick={() => go("rules")} />
        </div>
      </Scroll>}
      {step === "rules" && <Scroll label="The reign">
        <div className="scroll__rules">
          <div>
            <PinList label="Victory Goals" value={setup.goal} onHint={setHint} onChange={(goal) => change({ goal })}
              options={[...goalIds.filter((id) => id !== "open"), "open" as const].map((id) => ({ id, label: goals[id].label, detail: id === "open" ? goals[id].summary : `${goals[id].summary} Judged in ${reckoningYear(setup)}.` }))} />
            <PinList<CircumstanceId | "none"> label="Special Circumstances" value={setup.circumstances[0] ?? "none"} onHint={setHint} onChange={(id) => change({ circumstances: id === "none" ? [] : [id] })}
              options={[{ id: "none", label: "None", detail: "" }, ...circumstanceIds.map((id) => ({ id, label: circumstances[id].label, detail: circumstances[id].summary }))]} />
          </div>
          <div className="scroll__scales scroll__scales--tall">
            {scale("Political Stability", stabilities, setup.stability, (value) => stabilityDetails[value].label, (stability) => ({ stability }))}
            {scale("Economy", difficulties, setup.difficulty, (value) => difficultyDetails[value], (difficulty) => ({ difficulty }), { disabled: setup.sandbox })}
            {scale("Random Events", eventOdds.map((_, index) => index), setup.events, (value) => eventDetails[value], (events) => ({ events }))}
            {scale("Game Length", reignLengths, setup.years as 20, (value) => setup.goal === "open" ? "Open-ended games go on as long as you do" : `Judged after ${value} years`, (years) => ({ years }), { disabled: setup.goal === "open" })}
          </div>
        </div>
        <div className="scroll__foot">
          <svg className="scroll__crest" viewBox="0 0 120 110" aria-hidden="true" fill="none" stroke="#1d1810" strokeWidth="2">
            <path d="M30 30h60v36c0 20-16 30-30 36-14-6-30-16-30-36Z" /><path d="M34 34h52v31c0 17-14 26-26 31-12-5-26-14-26-31Z" strokeWidth="1" />
            <path d="M38 26 34 8l12 8L60 4l14 12 12-8-4 18Z" fill="#1d1810" /><text x="60" y="62" textAnchor="middle" stroke="none" fill="#1d1810" fontSize="9" fontFamily="Georgia, serif">PALMARICO</text>
            <path d="M28 40C8 48 4 74 14 96c2-10 10-14 16-12M14 70c-6 0-8-4-8-8M92 40c20 8 24 34 14 56-2-10-10-14-16-12m16-14c6 0 8-4 8-8M44 46h32M44 72h32" />
          </svg>
          <label className="scroll__sandbox" onPointerEnter={() => setHint("$1,000,000 to start")} onPointerLeave={() => setHint("")}><input type="checkbox" checked={setup.sandbox} onChange={(event) => change({ sandbox: event.target.checked })} /><i aria-hidden="true" />Sandbox</label>
          {rating}
          <Stamp onClick={() => go("leader")} />
        </div>
      </Scroll>}
      {step === "leader" && <div className="folder">
        <div className="clipping">
          <p className="clipping__name">DIARIO CARIBEÑO</p>
          <p className="clipping__date"><span>El pueblo</span><span>1 de enero de 1950</span></p>
          <p className="clipping__headline">Presidente de Palmarico toma posesión de su cargo</p>
          <div className="clipping__story">
            <div>
              <LeaderPortrait look={candidates[candidate].look} name={candidates[candidate].name} />
              <div className="clipping__pick">
                <button type="button" onClick={() => show(-1)} aria-label="Previous leader">◀</button>
                <b aria-live="polite">{candidates[candidate].name}</b>
                <button type="button" onClick={() => show(1)} aria-label="Next leader">▶</button>
              </div>
            </div>
            <p aria-hidden="true"><b>El nuevo presidente promete grandes cambios</b> Ante una plaza llena, el nuevo presidente juró ayer su cargo y prometió caminos, escuelas y pan para todos. La banda tocó hasta el amanecer y los barcos del puerto hicieron sonar sus bocinas. Los vecinos esperan que esta vez las promesas duren más que los fuegos artificiales.</p>
          </div>
        </div>
        <i className="paper-clip" aria-hidden="true" />
        <div className="folder__choices">
          <button type="button" className="stencil" onClick={() => go("dossier")}>View/Edit Dossier</button>
          <button type="button" className="stencil" onClick={begin}>Begin Regime</button>
        </div>
      </div>}
      {step === "dossier" && <Dossier leader={leader} onChange={setLeader} honest={setup.goal !== "fortune"} onHint={setHint} onDone={() => go("leader")} />}
    </Desk>
  );
};

export default NewIsland;
