import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TextureLoader } from "three";
import { EditorScene, oreColors, type EditorTool } from "../scene/EditorScene";
import { foundingProblem, IslandDraft, maxNameLength, newIslandId, openSea, parseCustomIsland, terrainOf, type CustomIsland, type GroundType } from "../logic/custom-island";
import { deleteIsland, listIslands, readIsland, writeIsland, type IslandHeader } from "../logic/island-storage";
import { tradeWind, windForSeed } from "../logic/climate";
import { createMapTerrain, mapDefinitions, mapIds, type MapId } from "../logic/maps";
import { mineResources } from "../logic/game";
import { islandSizeDetails, islandSizeOf, islandSizes, islandSizeTiles, mineralDetails, parseSetup, randomSeed, resolvedShape, setupParams, shapeChoices, shapeDetails, terrainStyleDetails, type IslandSize, type ShapeChoice } from "../logic/setup";
import { mineralRichnesses, Terrain, terrainStyles, type MineralRichness, type TerrainStyle } from "../logic/terrain";
import { launch } from "../scene/launch";
import "./game-menu.css";
import "./island-editor.css";
import { startAt } from "../logic/resume";

const shaping: { tool: EditorTool; label: string }[] = [
  { tool: { tool: "raise" }, label: "Raise" }, { tool: { tool: "lower" }, label: "Lower" },
  { tool: { tool: "smooth" }, label: "Smooth" }, { tool: { tool: "level" }, label: "Level" },
];
const grounds: { ground: GroundType; label: string; color: string }[] = [
  { ground: "grass", label: "Grass", color: "#83965b" }, { ground: "jungle", label: "Jungle", color: "#4f7344" },
  { ground: "dirt", label: "Dirt", color: "#9a7d55" }, { ground: "sand", label: "Sand", color: "#d5c695" }, { ground: "rock", label: "Rock", color: "#8d877a" },
];
/** Where the wind comes from, clockwise from north, as the bearing it blows toward. */
const winds = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"]
  .map((label, index) => ({ label, wind: (index * Math.PI / 4 + Math.PI / 2) % (Math.PI * 2) }));
const nearestWind = (wind: number) => winds.reduce((best, item) => Math.cos(item.wind - wind) > Math.cos(best.wind - wind) ? item : best).wind;

type Source = "sea" | MapId;

const draft = new IslandDraft();

const NewIsland: React.FC<{ onDone: () => void; onCancel?: () => void }> = ({ onDone, onCancel }) => {
  const [setup, setSetup] = useState(() => parseSetup(new URLSearchParams(window.location.search)));
  const [source, setSource] = useState<Source>(setup.map);
  const generated = source === "palmarico";
  const fixed = source !== "sea" && !generated;
  return (
    <form className="game-menu__setup" onSubmit={(event) => {
      event.preventDefault();
      if (draft.getSnapshot().dirty && !window.confirm("Discard unsaved changes?")) return;
      const size = islandSizeTiles[setup.size];
      if (source === "sea") draft.replace(openSea(size));
      else if (generated) {
        draft.replace(Terrain.generate(setup.seed, size, { style: setup.terrain, minerals: setup.minerals, vegetation: setup.vegetation, water: setup.water, shape: resolvedShape(setup) }), { wind: nearestWind(windForSeed(setup.seed)) });
      } else {
        const { name, origin } = mapDefinitions[source];
        draft.replace(createMapTerrain(source, setup.seed, setup.minerals), { name, wind: tradeWind, start: { tx: Math.round(origin.tx), tz: Math.round(origin.tz) } });
      }
      onDone();
    }}>
      <label>Start from
        <select value={source} onChange={(event) => setSource(event.target.value as Source)}>
          <option value="sea">Open sea</option>
          {mapIds.map((id) => <option key={id} value={id}>{id === "palmarico" ? "Generated island" : mapDefinitions[id].name}</option>)}
        </select>
      </label>
      {!fixed && <label>Size
        <select value={setup.size} onChange={(event) => setSetup({ ...setup, size: event.target.value as IslandSize })}>
          {islandSizes.map((value) => <option key={value} value={value}>{islandSizeDetails[value]}</option>)}
        </select>
      </label>}
      {generated && <>
        <label>Shape
          <select value={setup.shape} onChange={(event) => setSetup({ ...setup, shape: event.target.value as ShapeChoice })}>
            {shapeChoices.map((value) => <option key={value} value={value}>{shapeDetails[value]}</option>)}
          </select>
        </label>
        <label>Terrain
          <select value={setup.terrain} onChange={(event) => setSetup({ ...setup, terrain: event.target.value as TerrainStyle })}>
            {terrainStyles.map((value) => <option key={value} value={value}>{terrainStyleDetails[value]}</option>)}
          </select>
        </label>
      </>}
      {source !== "sea" && <>
        <label>Mineral veins
          <select value={setup.minerals} onChange={(event) => setSetup({ ...setup, minerals: event.target.value as MineralRichness })}>
            {mineralRichnesses.map((value) => <option key={value} value={value}>{mineralDetails[value]}</option>)}
          </select>
        </label>
        <label>Seed
          <span className="game-menu__seed">
            <input type="number" min={1} max={999999} value={setup.seed} onChange={(event) => setSetup({ ...setup, seed: Math.max(1, Math.floor(Number(event.target.value) || 1)) })} />
            <button type="button" onClick={() => setSetup({ ...setup, seed: randomSeed() })}>Random</button>
          </span>
        </label>
      </>}
      <div className="island-editor__row">
        <button type="submit">Create</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
};

const OpenIsland: React.FC<{ onDone: () => void; onError: (message: string) => void }> = ({ onDone, onError }) => {
  const [islands, setIslands] = useState<IslandHeader[] | null>(null);
  const [doomed, setDoomed] = useState<string | null>(null);
  const refresh = () => listIslands().then(setIslands, (error: unknown) => onError(`Unable to list islands: ${String(error)}`));
  useEffect(() => { void refresh(); }, []);
  const show = (island: CustomIsland, imported = false) => {
    if (draft.getSnapshot().dirty && !window.confirm("Discard unsaved changes?")) return;
    // An imported island never overwrites one already here.
    draft.replace(terrainOf(island), { ...island, id: imported ? newIslandId() : island.id, dirty: imported });
    onDone();
  };
  return <>
    {islands?.length === 0 && <p>No saved islands.</p>}
    {islands?.map((island) => (
      <div className="game-menu__slot" key={island.id}>
        <span><b>{island.name}</b><small>{new Date(island.savedAt).toLocaleString()}</small></span>
        <button type="button" aria-label={`Open ${island.name}`} onClick={() => {
          readIsland(island.id).then((found) => { if (found) show(found); }).catch((error: unknown) => onError(`Unable to open: ${String(error)}`));
        }}>Open</button>
        <button type="button" aria-label={doomed === island.id ? `Confirm deleting ${island.name}` : `Delete ${island.name}`} onBlur={() => setDoomed(null)} onClick={() => {
          if (doomed !== island.id) { setDoomed(island.id); return; }
          deleteIsland(island.id).then(refresh).catch((error: unknown) => onError(`Unable to delete: ${String(error)}`));
        }}>{doomed === island.id ? "Really?" : "Delete"}</button>
      </div>
    ))}
    <div className="game-menu__files">
      <label>Import file
        <input type="file" accept=".json,application/json" onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          try {
            if (file.size > 16_000_000) throw new Error("the file is over 16 MB.");
            show(parseCustomIsland(JSON.parse(await file.text())), true);
          } catch (error) {
            onError(`Import failed: ${String(error)}`);
          }
        }} />
      </label>
    </div>
  </>;
};

/** The island editor: sculpt land, paint ground, lay ore and choose where the founders settle. */
const IslandEditor: React.FC = () => {
  const state = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  const [scene, setScene] = useState<EditorScene | null>(null);
  const [tool, setTool] = useState<EditorTool>({ tool: "raise" });
  const [radius, setRadius] = useState(8);
  const [strength, setStrength] = useState(5);
  const [page, setPage] = useState<"new" | "open" | null>(null);
  const [message, setMessage] = useState("");
  const [started, setStarted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    let built: EditorScene | null = null;
    (async () => {
      const container = document.querySelector<HTMLDivElement>("#app");
      if (!container) throw new Error("Unable to find the game container.");
      const id = launch.custom;
      const [ground, island] = await Promise.all([new TextureLoader().loadAsync("textures/g1.png"), id ? readIsland(id) : null]);
      if (!active) return;
      if (island) draft.replace(terrainOf(island), island);
      built = new EditorScene(container, draft, ground);
      setScene(built);
      setStarted(island !== null);
      if (!island) setPage("new");
    })().catch((error: unknown) => setMessage(`Unable to open the editor: ${String(error)}`));
    return () => { active = false; built?.dispose(); };
  }, []);
  useEffect(() => {
    if (!scene) return;
    scene.setTool(tool);
    scene.radius = radius;
    scene.strength = strength / 10;
  }, [scene, tool, radius, strength]);
  useEffect(() => { if (page) dialog.current?.showModal(); }, [page]);
  useEffect(() => setMessage(""), [state.revision]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (draft.getSnapshot().dirty) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const save = async (): Promise<CustomIsland | null> => {
    try {
      const island = draft.createIsland();
      await writeIsland(island);
      draft.markSaved();
      return island;
    } catch (error) {
      setMessage(`Save failed: ${String(error)}`);
      return null;
    }
  };
  const play = async () => {
    const problem = foundingProblem(draft.terrain, state.start);
    if (problem) { setMessage(problem); return; }
    const island = await save();
    if (!island) return;
    const url = new URL(window.location.href);
    url.search = setupParams({ ...parseSetup(new URLSearchParams()), size: islandSizeOf(island.terrain.size)!, custom: island.id }).toString();
    startAt(url.href);
  };
  const exportFile = () => {
    const island = draft.createIsland();
    const url = URL.createObjectURL(new Blob([JSON.stringify(island)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${island.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "island"}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const same = (other: EditorTool) => JSON.stringify(other) === JSON.stringify(tool);
  const choice = (item: EditorTool, label: string, color?: string) => (
    <button key={label} type="button" aria-pressed={same(item)} onClick={() => setTool(item)}>
      {color && <i style={{ background: color }} aria-hidden="true" />}{label}
    </button>
  );
  const close = () => { dialog.current?.close(); setPage(null); };
  const done = () => { setStarted(true); close(); };

  return <>
    {started && <section className="island-editor" aria-label="Island editor">
      <input className="island-editor__name" aria-label="Island name" maxLength={maxNameLength} value={state.name} onChange={(event) => draft.setName(event.target.value)} />
      <div className="island-editor__row">
        <button type="button" onClick={() => setPage("new")}>New</button>
        <button type="button" onClick={() => setPage("open")}>Open</button>
        <button type="button" disabled={!state.dirty} onClick={() => void save()}>Save</button>
        <button type="button" onClick={exportFile}>Export</button>
      </div>
      <div className="island-editor__tools" role="group" aria-label="Land">{shaping.map((item) => choice(item.tool, item.label))}</div>
      <div className="island-editor__tools" role="group" aria-label="Ground">
        {grounds.map((item) => choice({ tool: "ground", ground: item.ground }, item.label, item.color))}
      </div>
      <div className="island-editor__tools" role="group" aria-label="Ore">
        {mineResources.map((ore) => choice({ tool: "ore", ore }, ore[0].toUpperCase() + ore.slice(1), `#${oreColors[ore].toString(16)}`))}
        {choice({ tool: "ore", ore: "none" }, "Clear ore")}
        <button type="button" onClick={() => draft.scatterOre(randomSeed())}>Scatter ore</button>
      </div>
      <div className="island-editor__tools">
        {choice({ tool: "start" }, "Palace site")}
        {choice({ tool: "move" }, "Move view")}
      </div>
      <label>Brush size <input type="range" min={1} max={30} value={radius} onChange={(event) => setRadius(Number(event.target.value))} /></label>
      <label>Strength <input type="range" min={1} max={10} value={strength} onChange={(event) => setStrength(Number(event.target.value))} /></label>
      <label>Wind from
        <select value={nearestWind(state.wind)} onChange={(event) => draft.setWind(Number(event.target.value))}>
          {winds.map((item) => <option key={item.label} value={item.wind}>{item.label}</option>)}
        </select>
      </label>
      <div className="island-editor__row">
        <button type="button" disabled={!state.canUndo} onClick={() => draft.undo()}>Undo</button>
        <button type="button" disabled={!state.canRedo} onClick={() => draft.redo()}>Redo</button>
        <button type="button" aria-label="Rotate left" onClick={() => scene?.rotate(Math.PI / 4)}>↺</button>
        <button type="button" aria-label="Rotate right" onClick={() => scene?.rotate(-Math.PI / 4)}>↻</button>
      </div>
      <div className="island-editor__row">
        <button type="button" className="island-editor__play" onClick={() => void play()}>Play</button>
        <button type="button" onClick={() => startAt(window.location.pathname)}>Exit</button>
      </div>
    </section>}
    {message && <p className="island-editor__message" role="alert">{message}</p>}
    {page && <dialog ref={dialog} className="game-menu" aria-labelledby="island-dialog-title" onCancel={(event) => { event.preventDefault(); if (started) close(); }}>
      <div className="game-menu__crest" aria-hidden="true" />
      <header><strong id="island-dialog-title">{page === "new" ? "New island" : "Open island"}</strong></header>
      <div className="game-menu__body island-editor__dialog">
        {page === "new" ? <NewIsland onDone={done} onCancel={started ? close : undefined} /> : <OpenIsland onDone={done} onError={(text) => { close(); setMessage(text); if (!started) setPage("new"); }} />}
        {!started && <div className="island-editor__row">
          <button type="button" onClick={() => setPage(page === "new" ? "open" : "new")}>{page === "new" ? "Open island" : "New island"}</button>
          <button type="button" onClick={() => startAt(window.location.pathname)}>Exit</button>
        </div>}
        {started && page === "open" && <button type="button" onClick={close}>Cancel</button>}
      </div>
    </dialog>}
  </>;
};

export default IslandEditor;
