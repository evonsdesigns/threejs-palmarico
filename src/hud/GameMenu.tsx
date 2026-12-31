import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { reignScore } from "../logic/score";
import { game, starterFarmCount } from "../logic/game";
import { listSaveHeaders, onSavesChanged, readSave, saveSlots, writeSave, type SaveHeader, type SaveSlot } from "../logic/save-storage";
import { decodeWorldSave } from "../logic/world-save";
import GameScene from "../scene/GameScene";
import { sound } from "../sound/game-sound";
import { difficulties, difficultyDetails, islandSizeDetails, islandSizeOf, islandSizes, mineralDetails, parseSetup, resolvedShape, shapeChoices, shapeDetails, type ShapeChoice, randomSeed, setupDifficulty, setupParams, stabilities, stabilityDetails, startingPopulations, terrainStyleDetails, type Difficulty, type IslandSize, type Stability } from "../logic/setup";
import { mineralRichnesses, terrainStyles, type MineralRichness, type TerrainStyle } from "../logic/terrain";
import { backgroundIds, backgrounds, flawFunding, flawIds, flaws, leaderFactionTotals, leaderParams, maxFlaws, maxTraits, parseLeader, riseIds, rises, traitIds, traits, type BackgroundId, type FlawId, type Leader, type RiseId, type TraitId } from "../logic/leader";
import { defeatReport } from "../logic/elections";
import { factionName } from "../logic/politics";
import { circumstanceIds, circumstances, decrees, goalIds, goals, reckoningYear, type GoalId } from "../logic/rules";
import { mapDefinitions, mapIds, type MapId } from "../logic/maps";
import { scenarioUrl } from "../logic/scenarios";
import { listIslands, type IslandHeader } from "../logic/island-storage";
import { customIsland, launch } from "../scene/launch";
import ScenarioPicker from "./ScenarioPicker";
import { graphicsPresets, graphicsQualities, saveGraphicsQuality, type GraphicsQuality } from "../scene/graphics";
import "./game-menu.css";
import { markFreshStart, startAt } from "../logic/resume";

type MenuPage = "main" | "settings" | "save" | "load" | "new" | "scenarios" | "restart";

/** The Options popup: a cabinet of large buttons over the island, each opening its own page. */
const GameMenu: React.FC<{
  onClose: () => void;
  onAlmanac: () => void;
  autosaveEnabled: boolean;
  onAutosaveChange: (enabled: boolean) => void;
}> = ({ onClose, onAlmanac, autosaveEnabled, onAutosaveChange }) => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const [headers, setHeaders] = useState<SaveHeader[]>([]);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ action: "save" | "load"; slot: SaveSlot } | null>(null);
  const [, setNewIsland] = useState<"new" | "restart" | null>(null);
  const [page, setPage] = useState<MenuPage>("main");
  const [graphics, setGraphics] = useState<GraphicsQuality>(() => GameScene.instance.graphicsQuality);
  const [volume, setVolume] = useState(sound.volume);
  const [decree, setDecree] = useState("");
  const defeat = state.gameOver && state.lastElectionResult?.won === false ? defeatReport(state) : null;
  const score = page === "main" ? reignScore(state) : null;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  // New-island choices start from the current island's setup.
  const [setup, setSetup] = useState(() => {
    const current = parseSetup(new URLSearchParams(window.location.search));
    return { map: launch.map, custom: customIsland()?.id, seed: current.seed, size: current.size, shape: current.shape, terrain: current.terrain, minerals: current.minerals, difficulty: current.difficulty, population: current.population, stability: current.stability, sandbox: current.sandbox, goal: current.goal, circumstances: current.circumstances };
  });
  const [islands, setIslands] = useState<IslandHeader[]>([]);
  useEffect(() => {
    if (page === "new") listIslands().then(setIslands, (error: unknown) => setError(`Unable to list drawn islands: ${String(error)}`));
  }, [page]);
  const drawn = islands.find((island) => island.id === setup.custom);
  const fixedLand = setup.map !== "palmarico" || Boolean(setup.custom);
  const [leader, setLeader] = useState<Leader>(() => parseLeader(new URLSearchParams(window.location.search)) ?? { background: "planter", rise: "landslide", traits: [], flaws: [] });
  const toggle = <T extends string>(list: T[], id: T, limit: number) => list.includes(id) ? list.filter((item) => item !== id) : list.length < limit ? [...list, id] : list;
  const factionTotals = Object.entries(leaderFactionTotals(leader)).filter(([, value]) => value);
  const [conversion, setConversion] = useState<"employment" | "schooling" | "work" | "construction" | "families" | "economy" | "housing" | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () => listSaveHeaders().then((headers) => {
      if (active) setHeaders(headers);
    }, (error: unknown) => {
      if (active) setError(`Unable to read save slots: ${String(error)}`);
    });
    void refresh().finally(() => { if (active) setBusy(false); });
    const unsubscribe = onSavesChanged(() => void refresh());
    return () => { active = false; unsubscribe(); };
  }, []);

  const execute = async (action: "save" | "load", slot: SaveSlot) => {
    setNewIsland(null);
    setConfirmation(null);
    setConversion(null);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "save") {
        await writeSave(slot, GameScene.instance.createSave());
        setMessage(`Saved to slot ${slot}.`);
      } else {
        const save = await readSave(slot);
        if (!save) throw new Error("This save slot is empty.");
        if (await GameScene.instance.restoreOrReload(save)) setMessage(`Loaded ${slot === "autosave" ? "autosave" : `slot ${slot}`}.`);
        else setMessage("This save is on a different-sized island; reloading to open it…");
      }
    } catch (error) {
      const message = `${action === "save" ? "Save" : "Load"} failed: ${String(error)}`;
      setError(message);
      game.notify(message);
    } finally {
      setBusy(false);
    }
  };


  const titles: Record<MenuPage, string> = {
    main: "Options", settings: "Settings", save: "Save island", load: "Load island", new: "New island", scenarios: "Scenarios", restart: "Restart island",
  };
  const open = (next: MenuPage) => {
    setConversion(null); setConfirmation(null); setNewIsland(next === "new" || next === "restart" ? next : null);
    setError(""); setMessage(""); setPage(next);
  };

  return (
    <dialog ref={dialog} className={`game-menu${page === "scenarios" || page === "new" ? " game-menu--wide" : ""}`} aria-labelledby="game-menu-title" onCancel={(event) => {
      event.preventDefault();
      if (busy) return;
      if (page === "main") onClose(); else open("main");
    }}>
      <div className="game-menu__crest" aria-hidden="true" />
      <header>
        <strong id="game-menu-title">{titles[page]}</strong>
      </header>
      <div className="game-menu__body">
        {page === "main" && <>
          {state.gameOver && <section className="game-menu__summary" aria-label="End of reign summary">
            <h3>End of reign</h3>
            <p>{state.gameOver}</p>
            <p>{state.month}/{state.year} · {state.population} citizens · {state.placed.length} buildings · Approval {state.averageRespect ?? state.approval}%</p>
            <p>Treasury ${state.money.toLocaleString()} · Swiss account ${state.slushFund.toLocaleString()}</p>
            {state.lastElectionResult && !defeat && <p>Last election: {state.lastElectionResult.vote}% of the vote ({state.lastElectionResult.rigged ? "rigged" : "fair"}).</p>}
            {defeat && <>
              <h4>{defeat.opponents} of {defeat.voters} voters opposed you</h4>
              <ul>
                {defeat.reasons.map((reason) => <li key={reason.text}><b>{reason.voters}</b> {reason.text}</li>)}
                {defeat.factions.map((faction) => <li key={faction.name}>The {faction.name.toLowerCase()} turned against you (respect {faction.respect})</li>)}
              </ul>
            </>}
          </section>}
          {score && <p>{goals[state.rules.goal].label}: {(state.rules.finalScore ?? score.total).toLocaleString()} points{state.rules.finalScore === undefined && !state.gameOver ? ` so far, judged in ${reckoningYear}` : ""} · {score.happy} happy, {score.content} content, {score.unhappy} unhappy</p>}
          <div className="game-menu__grid">
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={onAlmanac}>Almanac</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => open("settings")}>Settings</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => open("load")}>Load island</button>
            <button type="button" className="game-menu__plaque" disabled={busy || Boolean(state.gameOver)} onClick={() => open("save")}>Save island</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => open("new")}>New island</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => open("scenarios")}>Scenarios</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => open("restart")}>Restart</button>
            <button type="button" className="game-menu__plaque" disabled={busy} onClick={() => {
              if (!state.gameOver && !window.confirm("Leave this island? Unsaved progress will be lost.")) return;
              // The editor offers the land being played as its starting point.
              const url = new URL(window.location.href);
              const params = setupParams(setup);
              params.delete("normal-start");
              params.set("editor", "");
              url.search = params.toString();
              startAt(url.href);
            }}>Island editor</button>
          </div>
          <button type="button" className="game-menu__plaque game-menu__cancel" disabled={busy} onClick={onClose}>Back to island</button>
          {state.rules.sandbox && !state.gameOver && <form className="game-menu__field" onSubmit={(event) => {
            event.preventDefault();
            const error = game.decree(decree);
            setError(error ?? "");
            if (!error) { setDecree(""); onClose(); }
          }}>
            <label title={Object.entries(decrees).map(([id, effect]) => `${id}: ${effect}`).join("\n")}>Decree <input list="decrees" value={decree} onChange={(event) => setDecree(event.target.value)} /></label>
            <datalist id="decrees">{Object.entries(decrees).map(([id, effect]) => <option key={id} value={id}>{effect}</option>)}</datalist>
          </form>}
        </>}
        {page === "settings" && <>
          <label className="game-menu__check"><input type="checkbox" checked={autosaveEnabled} onChange={(event) => onAutosaveChange(event.target.checked)} /> Autosave every three game months</label>
          <label className="game-menu__field">Sound effects
            <input type="range" min="0" max="100" value={volume} onChange={(event) => {
              setVolume(Number(event.target.value));
              try { sound.setVolume(Number(event.target.value)); } catch (error) { setError(`Unable to keep the volume: ${String(error)}`); }
            }} onPointerUp={() => sound.play("notice")} />
          </label>
          <label className="game-menu__field">Graphics quality
            <select value={graphics} onChange={(event) => {
              const quality = event.target.value as GraphicsQuality;
              setGraphics(quality);
              GameScene.instance.applyGraphics(quality);
              try { saveGraphicsQuality(quality); } catch (error) { setError(`Unable to keep the graphics choice: ${String(error)}`); }
            }}>
              {graphicsQualities.map((quality) => <option key={quality} value={quality}>{graphicsPresets[quality].label}</option>)}
            </select>
          </label>
          <p className="game-menu__hint">Graphics settings change only how the island is drawn, never the simulation.</p>
        <p>Employment: {state.employmentMode === "individual" ? "Individual workers and monthly wages" : "Legacy pooled simulation (preserved for existing saves and the developer showcase)"}.</p>
        {state.employmentMode === "pooled" && !state.gameOver && <button type="button" disabled={busy} onClick={() => {
          setConfirmation(null); setNewIsland(null); setConversion("employment");
        }}>Enable individual employment</button>}
        {conversion === "employment" && <div className="game-menu__confirmation" role="status">
          <p>Convert this island to real worker assignments? Staffing will change and workers will receive monthly wages from the treasury. Save a backup first; conversion cannot be undone except by loading it.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableIndividualEmployment();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Individual employment enabled.");
          }}>Confirm individual employment</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel conversion</button>
        </div>}
        <p>Education: {state.schoolingMode === "attendance" ? "Actual enrollment and completed school visits" : "Legacy monthly graduation credits (preserved for existing saves)"}.</p>
        {state.employmentMode === "individual" && state.schoolingMode === "credits" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("schooling");
          }}>Enable school attendance</button>}
        {conversion === "schooling" && <div className="game-menu__confirmation" role="status">
          <p>Switch to actual school attendance? Unemployed adults enroll for better-paying educated vacancies. Students are unpaid and graduate only through completed classes. Existing degrees stay, but unused legacy teaching fractions are cleared. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableSchoolAttendance();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("School attendance enabled.");
          }}>Confirm school attendance</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel school conversion</button>
        </div>}
        <p>Professional experience: {state.workExperienceMode === "attendance" ? "Completed work shifts, capped once per month" : "Legacy assigned employment months"}.</p>
        {state.employmentMode === "individual" && state.workExperienceMode === "assigned" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("work");
          }}>Enable work attendance</button>}
        {conversion === "work" && <div className="game-menu__confirmation" role="status">
          <p>Earn profession experience through completed work shifts instead of assigned months? Existing experience, jobs and cash stay unchanged. Monthly wages are still paid by assignment; output is not yet attendance-dependent. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableWorkAttendance();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Work attendance enabled.");
          }}>Confirm work attendance</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel work conversion</button>
        </div>}
        <p>Construction: {state.constructionMode === "sites" ? `Construction sites built by laborers (${state.constructionSites.length} queued)` : "Legacy instant completion"}.</p>
        {state.constructionMode === "instant" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("construction");
          }}>Enable construction sites</button>}
        {conversion === "construction" && <div className="game-menu__confirmation" role="status">
          <p>Raise new buildings with Construction Office laborers instead of completing them instantly? Existing buildings stay finished. New buildings provide nothing until their crew finishes clearing, leveling and building; without a staffed office only a slow palace crew works. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableConstructionSites();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Construction sites enabled.");
          }}>Confirm construction sites</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel construction conversion</button>
        </div>}
        <p>Population: {state.lifeMode === "families" ? "Families, children, aging and deaths" : "Legacy all-adult citizens"}.</p>
        {state.employmentMode === "individual" && state.lifeMode === "adults" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("families");
          }}>Enable families and life stages</button>}
        {conversion === "families" && <div className="game-menu__confirmation" role="status">
          <p>Let adults marry and have children, keep households together in housing, retire workers at 65 and allow deaths in old age? Existing citizens keep their ages, jobs and cash; nobody is paired retroactively. Rates are estimates. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableFamilies();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Families and life stages enabled.");
          }}>Confirm families</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel families conversion</button>
        </div>}
        <p>Exports: {state.economyMode === "inventory" ? "Stocked goods sold to Dock freighters" : "Legacy monthly export income"}.</p>
        {state.economyMode === "aggregate" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("economy");
          }}>Enable inventories and freighters</button>}
        {conversion === "economy" && <div className="game-menu__confirmation" role="status">
          <p>Stock goods at producers, haul them to factories and the Dock, and earn export income only when a freighter buys them? Monthly income will drop until a staffed Dock and its first freighter (in 3 months) are in place. Storage, hauling and prices are estimates. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableInventoryEconomy();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Inventory economy enabled.");
          }}>Confirm inventories</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel economy conversion</button>
        </div>}
        <p>Housing: {state.housingMode === "market" ? `Rent and household choice ($${Math.round(state.lastRent)} collected last month)` : "Legacy capacity-only housing"}.</p>
        {state.employmentMode === "individual" && state.housingMode === "capacity" && !state.gameOver
          && <button type="button" disabled={busy} onClick={() => {
            setConfirmation(null); setNewIsland(null); setConversion("housing");
          }}>Enable rent and housing choice</button>}
        {conversion === "housing" && <div className="game-menu__confirmation" role="status">
          <p>Charge rent and let households move to the best home they can afford? Poorer households may move to shacks, and housing quality will affect respect. Rents and affordability are estimates. Save a backup first; loading it is the only way to undo conversion.</p>
          <button type="button" disabled={busy} onClick={() => {
            const error = game.enableHousingMarket();
            setConversion(null);
            if (error) { setError(error); game.notify(error); }
            else setMessage("Rent and housing choice enabled.");
          }}>Confirm housing market</button>
          <button type="button" onClick={() => setConversion(null)}>Cancel housing conversion</button>
        </div>}
        </>}
        {page === "save" && <>
          <p>Save slots stay in this browser. Export a file for backups or another computer.</p>
        {saveSlots.filter((slot) => slot !== "autosave").map((slot) => {
          const header = headers.find((header) => header.slot === slot);
          return (
            <div className="game-menu__slot" key={slot}>
              <span><b>{slot === "autosave" ? "Autosave" : `Slot ${slot}`}</b>
                <small>{header ? `${header.month}/${header.year} · ${header.population} citizens · ${new Date(header.savedAt).toLocaleString()}` : "Empty"}</small></span>
              {slot !== "autosave" && <button type="button" disabled={busy} aria-label={`Save to slot ${slot}`}
                onClick={() => { setConversion(null); setNewIsland(null); if (header) setConfirmation({ action: "save", slot }); else void execute("save", slot); }}>Save</button>}
            </div>
          );
        })}
        {confirmation && <div className="game-menu__confirmation" role="status">
          <p>{confirmation.action === "save" ? "Overwrite this save slot?" : "Replace the current island? Unsaved progress will be lost."}</p>
          <button type="button" disabled={busy} onClick={() => void execute(confirmation.action, confirmation.slot)}>Confirm {confirmation.action}</button>
          <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
        </div>}
          <div className="game-menu__files">
          <button type="button" disabled={busy} onClick={() => {
            setError("");
            try {
              const save = GameScene.instance.createSave();
              const file = new Blob([JSON.stringify(save)], { type: "application/json" });
              if (file.size > 16000000) throw new Error("This island exceeds the 16 MB export/import limit. Keep it in a browser save slot.");
              const url = URL.createObjectURL(file);
              const link = document.createElement("a");
              link.href = url;
              link.download = `palmarico-${save.game.state.year}-${save.game.state.month}.json`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setMessage("Save file exported.");
            } catch (error) {
              setError(`Export failed: ${String(error)}`);
            }
          }}>Export save file</button>
          </div>
        </>}
        {page === "load" && <>
          <p>Loading replaces the current island; unsaved progress is lost.</p>
        {saveSlots.map((slot) => {
          const header = headers.find((header) => header.slot === slot);
          return (
            <div className="game-menu__slot" key={slot}>
              <span><b>{slot === "autosave" ? "Autosave" : `Slot ${slot}`}</b>
                <small>{header ? `${header.month}/${header.year} · ${header.population} citizens · ${new Date(header.savedAt).toLocaleString()}` : "Empty"}</small></span>
              <button type="button" disabled={busy || !header} aria-label={`Load ${slot === "autosave" ? "autosave" : `slot ${slot}`}`}
                onClick={() => { setConversion(null); setNewIsland(null); setConfirmation({ action: "load", slot }); }}>Load</button>
            </div>
          );
        })}
        {confirmation && <div className="game-menu__confirmation" role="status">
          <p>{confirmation.action === "save" ? "Overwrite this save slot?" : "Replace the current island? Unsaved progress will be lost."}</p>
          <button type="button" disabled={busy} onClick={() => void execute(confirmation.action, confirmation.slot)}>Confirm {confirmation.action}</button>
          <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
        </div>}
          <div className="game-menu__files">
          <label>Import save file (replaces current island)
            <input type="file" accept=".json,application/json" disabled={busy} onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setConversion(null);
              setNewIsland(null);
              setConfirmation(null);
              setBusy(true);
              setError("");
              setMessage("");
              try {
                if (file.size > 16000000) throw new Error("Save file exceeds the 16 MB limit.");
                const save = decodeWorldSave(await file.text());
                if (!window.confirm("Replace the current island with this file? Unsaved progress will be lost.")) return;
                if (await GameScene.instance.restoreOrReload(save)) setMessage("Save file imported. Save it to a slot to keep it in this browser.");
                else setMessage("This save is on a different-sized island; reloading to open it…");
              } catch (error) {
                const message = `Import failed: ${String(error)}`;
                setError(message);
                game.notify(message);
              } finally {
                setBusy(false);
              }
            }} />
          </label>
          </div>
        </>}
        {page === "new" && <div className="game-menu__confirmation game-menu__setup" role="group" aria-label="New island setup">
          <p>Start a new island with a palace, farm and dock. Unsaved progress will be lost; browser save slots are kept.</p>
          <label>Map
            <select value={setup.custom ? `custom:${setup.custom}` : setup.map} onChange={(event) => {
              const { value } = event.target;
              if (!value.startsWith("custom:")) { setSetup({ ...setup, map: value as MapId, custom: undefined }); return; }
              const custom = value.slice(7);
              const size = islandSizeOf(islands.find((island) => island.id === custom)?.size ?? 0);
              setSetup({ ...setup, map: "palmarico", custom, size: size ?? setup.size });
            }}>
              {mapIds.map((id) => <option key={id} value={id}>{id === "palmarico" ? "Generated island" : mapDefinitions[id].name}</option>)}
              {islands.map((island) => <option key={island.id} value={`custom:${island.id}`}>{island.name}</option>)}
              {setup.custom && !drawn && <option value={`custom:${setup.custom}`}>{customIsland()?.name}</option>}
            </select>
          </label>
          {setup.map !== "palmarico" && <p className="game-menu__hint">{mapDefinitions[setup.map].blurb} The land is fixed; the seed scatters its ore.</p>}
          <label>Map seed
            <span className="game-menu__seed">
              <input type="number" min={1} max={999999} value={setup.seed}
                onChange={(event) => setSetup({ ...setup, seed: Math.max(1, Math.floor(Number(event.target.value) || 1)) })} />
              <button type="button" onClick={() => setSetup({ ...setup, seed: randomSeed() })}>Random</button>
            </span>
          </label>
          <label>Island size
            <select value={setup.map === "palmarico" ? setup.size : mapDefinitions[setup.map].size} disabled={fixedLand} onChange={(event) => setSetup({ ...setup, size: event.target.value as IslandSize })}>
              {islandSizes.map((value) => <option key={value} value={value}>{islandSizeDetails[value]}</option>)}
            </select>
          </label>
          <label>Island shape
            <select value={setup.shape} disabled={fixedLand} onChange={(event) => setSetup({ ...setup, shape: event.target.value as ShapeChoice })}>
              {shapeChoices.map((value) => <option key={value} value={value}>{shapeDetails[value]}{value === "varied" ? ` (this seed: ${shapeDetails[resolvedShape({ seed: setup.seed, shape: "varied" })].toLowerCase()})` : ""}</option>)}
            </select>
          </label>
          <label>Terrain
            <select value={setup.terrain} disabled={fixedLand} onChange={(event) => setSetup({ ...setup, terrain: event.target.value as TerrainStyle })}>
              {terrainStyles.map((value) => <option key={value} value={value}>{terrainStyleDetails[value]}</option>)}
            </select>
          </label>
          <label>Mineral veins
            <select value={setup.minerals} disabled={Boolean(setup.custom)} onChange={(event) => setSetup({ ...setup, minerals: event.target.value as MineralRichness })}>
              {mineralRichnesses.map((value) => <option key={value} value={value}>{mineralDetails[value]}</option>)}
            </select>
          </label>
          <label>Difficulty
            <select value={setup.difficulty} disabled={setup.sandbox} onChange={(event) => setSetup({ ...setup, difficulty: event.target.value as Difficulty })}>
              {difficulties.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)} ({difficultyDetails[value]})</option>)}
            </select>
          </label>
          <label>Starting population
            <select value={setup.population} onChange={(event) => setSetup({ ...setup, population: Number(event.target.value) })}>
              {startingPopulations.map((value) => <option key={value} value={value}>{value} citizens · {starterFarmCount(value)} farm{starterFarmCount(value) === 1 ? "" : "s"}</option>)}
            </select>
          </label>
          <label>Political stability
            <select value={setup.stability} onChange={(event) => setSetup({ ...setup, stability: event.target.value as Stability })}>
              {stabilities.map((value) => <option key={value} value={value}>{stabilityDetails[value].label}</option>)}
            </select>
          </label>
          <label>Goal
            <select value={setup.goal} onChange={(event) => setSetup({ ...setup, goal: event.target.value as GoalId })}>
              {goalIds.map((id) => <option key={id} value={id}>{goals[id].label}</option>)}
            </select>
            <span className="game-menu__hint">{goals[setup.goal].summary}{setup.goal !== "open" && ` Judged in ${reckoningYear}; scores ×${(setupDifficulty(setup) / 100).toFixed(2)}.`}</span>
          </label>
          <fieldset className="game-menu__dossier">
            <legend>Special circumstances</legend>
            {circumstanceIds.map((id) => <label key={id} className="game-menu__check">
              <input type="checkbox" checked={setup.circumstances.includes(id)}
                onChange={() => setSetup({ ...setup, circumstances: toggle(setup.circumstances, id, circumstanceIds.length) })} /> {circumstances[id].label} <small>{circumstances[id].summary}</small></label>)}
          </fieldset>
          <fieldset className="game-menu__dossier">
            <legend>El Presidente's dossier</legend>
            <label>Background
              <select value={leader.background} onChange={(event) => setLeader({ ...leader, background: event.target.value as BackgroundId })}>
                {backgroundIds.map((id) => <option key={id} value={id}>{backgrounds[id].label}</option>)}
              </select>
              <span className="game-menu__hint">{backgrounds[leader.background].summary}</span>
            </label>
            <label>Rise to power
              <select value={leader.rise} onChange={(event) => setLeader({ ...leader, rise: event.target.value as RiseId })}>
                {riseIds.map((id) => <option key={id} value={id}>{rises[id].label}</option>)}
              </select>
              <span className="game-menu__hint">{rises[leader.rise].summary}</span>
            </label>
            <div role="group" aria-label={`Traits, up to ${maxTraits}`}>
              <span>Traits (up to {maxTraits})</span>
              {traitIds.map((id: TraitId) => <label key={id} className="game-menu__check" title={traits[id].summary}>
                <input type="checkbox" checked={leader.traits.includes(id)} disabled={!leader.traits.includes(id) && (leader.traits.length >= maxTraits || (id === "incorruptible" && setup.goal === "fortune"))}
                  onChange={() => setLeader({ ...leader, traits: toggle(leader.traits, id, maxTraits) })} /> {traits[id].label} <small>{traits[id].summary}</small></label>)}
            </div>
            <div role="group" aria-label={`Flaws, up to ${maxFlaws}`}>
              <span>Flaws (up to {maxFlaws}, +${flawFunding.toLocaleString()} each)</span>
              {flawIds.map((id: FlawId) => <label key={id} className="game-menu__check" title={flaws[id].summary}>
                <input type="checkbox" checked={leader.flaws.includes(id)} disabled={!leader.flaws.includes(id) && leader.flaws.length >= maxFlaws}
                  onChange={() => setLeader({ ...leader, flaws: toggle(leader.flaws, id, maxFlaws) })} /> {flaws[id].label} <small>{flaws[id].summary}</small></label>)}
            </div>
            <p className="game-menu__hint">Faction respect: {factionTotals.length ? factionTotals.map(([id, value]) => `${factionName(id as never)} ${value > 0 ? "+" : "−"}${Math.abs(value)}`).join(", ") : "no change"}</p>
          </fieldset>
          <label className="game-menu__check"><input type="checkbox" checked={setup.sandbox} onChange={(event) => setSetup({ ...setup, sandbox: event.target.checked })} /> Sandbox ($1,000,000 treasury)</label>
          <div>
            <button type="button" onClick={() => {
              const url = new URL(window.location.href);
              const params = setupParams(setup);
              leaderParams(setup.goal === "fortune" ? { ...leader, traits: leader.traits.filter((id) => id !== "incorruptible") } : leader, params);
              url.search = params.toString().replace(/=(&|$)/g, "$1");
              startAt(url.href);
            }}>Start new island</button>
            <button type="button" onClick={() => setPage("main")}>Cancel</button>
            {import.meta.env.DEV && <button type="button" onClick={() => {
              const url = new URL(window.location.href);
              url.search = "?showcase";
              startAt(url.href);
            }}>Developer showcase</button>}
          </div>
        </div>}
        {page === "scenarios" && <div className="game-menu__confirmation" role="group" aria-label="Scenarios">
          <p>Unsaved progress will be lost; browser save slots are kept.</p>
          <ScenarioPicker onPick={(scenario) => startAt(scenarioUrl(scenario.id, window.location.href))} />
        </div>}
        {page === "restart" && <div className="game-menu__confirmation" role="status">
          <p>Restart this island's starting setup? Unsaved progress will be lost. Browser save slots are kept.</p>
          <button type="button" onClick={() => { markFreshStart(); window.location.reload(); }}>Confirm restart</button>
          <button type="button" onClick={() => setPage("main")}>Cancel</button>
        </div>}
        {busy && <p role="status">Working...</p>}
        {error && <p role="alert" className="game-menu__error">{error}</p>}
        {!error && message && <p role="status">{message}</p>}
        {page !== "main" && <button type="button" className="game-menu__plaque game-menu__cancel" disabled={busy} onClick={() => open("main")}>Back</button>}
      </div>
    </dialog>
  );
};

export default GameMenu;
