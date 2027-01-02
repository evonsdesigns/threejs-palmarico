import PlaceNames, { namePlace } from "./PlaceNames";
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Box from "@mui/material/Box";
import Minimap from "./minimap/Minimap";
import StatsPanel from "./stats/StatsPanel";
import ActionHud, { type ActionMenu } from "./action-hud/ActionHud";
import GameMenu from "./GameMenu";
import NotificationsPanel from "./notifications/NotificationsPanel";
import { buildings, game, gameSpeeds, type GameSpeed } from "../logic/game";
import type { AlmanacPage } from "./Almanac";
import { shortcutList, typingTarget } from "./shortcuts";
import { edictDefinitions } from "../logic/edicts";
import ElectionPanel from "./ElectionPanel";
import ScenarioPanel from "./ScenarioPanel";
import { launch } from "../scene/launch";
import GameScene from "../scene/GameScene";
import { currentMonthIndex } from "../logic/edicts";
import { writeSave } from "../logic/save-storage";
import { useGame } from "./use-game";
import { warmThumbnails } from "./action-hud/building-thumbnails";
import CheatMenu from "./CheatMenu";
import "./hud-frame.css";

/** What is selected, along the bottom edge. */
const StatusLine: React.FC = () => {
  const [selected, targetingEdict, inspectedType, inspectedCitizen, inspectedTourist, placementSurvey] = useGame((state) => [
    state.selected, state.targetingEdict, state.inspectedBuilding === null ? null : state.placed[state.inspectedBuilding].type,
    state.inspectedCitizen, state.inspectedTourist, state.placementSurvey] as const);
  const bulldozing = useSyncExternalStore(GameScene.instance.onBulldozing, () => GameScene.instance.bulldozing);
  const targetEdict = edictDefinitions.find((edict) => edict.id === targetingEdict);
  const building = buildings.find((item) => item.id === selected);
  const inspectedName = inspectedType === null ? null : buildings.find((item) => item.id === inspectedType)!.name;
  return (
    <Box component="div" className="hud-status" role="status" aria-label="Building selection">
      {bulldozing ? "Click a building to demolish it, drag over roads or trees · Shift spares a building or trees · Esc cancels"
        : targetEdict ? `${targetEdict.name} · Click a citizen to pay and issue · Esc or right-click cancels`
        : building ? `${building.name} · ${building.tiles[0]}×${building.tiles[1]} tiles · $${building.cost.toLocaleString()} · ${placementSurvey ? `${placementSurvey} · ` : ""}${building.id === "road" ? "Drag to lay road, Shift-drag to remove · Esc cancels" : "Click to build, [ ] or right-click to rotate"}`
        : inspectedName ? `${inspectedName} · Building details · Esc to close`
        : inspectedCitizen !== null ? `Citizen #${inspectedCitizen} · Citizen details · Esc to close`
        : inspectedTourist !== null ? `Tourist #${inspectedTourist} · Tourist details · Esc to close`
        : ""}
    </Box>
  );
};

const HUD: React.FC = () => {
  const [gameMenuOpen, setGameMenuOpen] = useState(false);
  const [selectedMenu, setSelectedMenu] = useState<ActionMenu | null>("build");
  const [almanacPage, setAlmanacPage] = useState<AlmanacPage>("overview");
  // Picking the open menu again closes it and drops whatever was in hand.
  const openMenu = useRef(selectedMenu);
  openMenu.current = selectedMenu;
  const toggleMenu = (menu: ActionMenu) => {
    const state = game.getSnapshot();
    const inspecting = state.inspectedBuilding !== null || state.inspectedCitizen !== null || state.inspectedTourist !== null;
    const closing = !inspecting && openMenu.current === menu;
    if (inspecting || closing) game.inspectBuilding(null);
    if (closing) {
      GameScene.instance.setBulldozing(false);
      if (menu === "viewMenu" && state.overlay) game.setOverlay(null);
    }
    setSelectedMenu(closing ? null : menu);
  };
  const openAlmanac = (page: AlmanacPage) => {
    game.inspectBuilding(null);
    setAlmanacPage(page);
    setSelectedMenu("viewMenu");
  };
  // Each January the almanac opens by itself, once the player has nothing else in hand.
  useEffect(() => {
    let year = game.getSnapshot().year;
    let due = false;
    const unsubscribe = game.subscribe(() => {
      const state = game.getSnapshot();
      if (state.year !== year) {
        due = state.year === year + 1 && state.month === 1;
        year = state.year;
      }
      const busy = state.selected || state.targetingEdict || state.inspectedBuilding !== null || state.inspectedCitizen !== null
        || state.inspectedTourist !== null || GameScene.instance.bulldozing || typingTarget(document.activeElement);
      if (!due || busy || state.gameOver) return;
      due = false;
      setAlmanacPage("overview");
      setSelectedMenu("viewMenu");
    });
    return () => { unsubscribe(); };
  }, []);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cheatsOpen, setCheatsOpen] = useState(false);
  // Keyboard shortcuts (listed in shortcuts.ts); the scene keeps its own keys for grids and rotation.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typingTarget(event.target)) return;
      // The tilde key types other things on some keyboards.
      const key = event.code === "Backquote" ? "`" : event.key;
      const pan = 24;
      const actions: Record<string, () => void> = {
        " ": () => game.togglePause(),
        b: () => toggleMenu("build"),
        e: () => toggleMenu("edicts"),
        v: () => toggleMenu("viewMenu"),
        n: () => namePlace(),
        o: () => { game.inspectBuilding(null); setGameMenuOpen(true); },
        h: () => setHelpOpen((open) => !open),
        "`": () => setCheatsOpen((open) => !open),
        "?": () => setHelpOpen((open) => !open),
        ArrowLeft: () => GameScene.instance.pan(-pan, 0), a: () => GameScene.instance.pan(-pan, 0),
        ArrowRight: () => GameScene.instance.pan(pan, 0), d: () => GameScene.instance.pan(pan, 0),
        ArrowUp: () => GameScene.instance.pan(0, pan), w: () => GameScene.instance.pan(0, pan),
        ArrowDown: () => GameScene.instance.pan(0, -pan), s: () => GameScene.instance.pan(0, -pan),
        ",": () => GameScene.instance.rotate(Math.PI / 8), ".": () => GameScene.instance.rotate(-Math.PI / 8),
        "+": () => GameScene.instance.zoom(1.15), "=": () => GameScene.instance.zoom(1.15), "-": () => GameScene.instance.zoom(1 / 1.15),
      };
      const speed = Number(key);
      const action = actions[key.length === 1 ? key.toLowerCase() : key]
        ?? (gameSpeeds.some((option) => option === speed) ? () => game.setSpeed(speed as GameSpeed) : undefined);
      if (key === "Escape" && helpOpen) { setHelpOpen(false); return; }
      if (key === "Escape" && cheatsOpen) { setCheatsOpen(false); return; }
      // In a dialog, space presses the button it is on.
      if (!action || key === " " && document.activeElement?.closest("dialog")) return;
      event.preventDefault();
      // Space belongs to the pause: some browsers would also press the last button clicked.
      if (key === " " && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
      if (!event.repeat || key !== " ") action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen, cheatsOpen]);
  // The Options popup pauses the island while it is open, like the original.
  const pausedByMenu = useRef(false);
  useEffect(() => {
    if (!gameMenuOpen) return;
    if (!game.getSnapshot().paused) {
      game.togglePause();
      pausedByMenu.current = true;
    }
  }, [gameMenuOpen]);
  const closeGameMenu = () => {
    setGameMenuOpen(false);
    if (pausedByMenu.current && game.getSnapshot().paused && !game.getSnapshot().gameOver) game.togglePause();
    pausedByMenu.current = false;
  };
  const [autosaveEnabled, setAutosaveEnabled] = useState(true);
  useEffect(() => {
    try {
      const stored = localStorage.getItem("palmarico-autosave");
      if (stored !== null && stored !== "on" && stored !== "off") throw new Error("Invalid autosave preference.");
      if (stored !== null) setAutosaveEnabled(stored === "on");
    } catch (error) {
      game.notify(`Unable to read autosave preference; autosave is enabled: ${String(error)}`);
    }
  }, []);
  useEffect(() => {
    let lastMonth = currentMonthIndex(game.getSnapshot());
    let saving = false;
    let active = true;
    const unsubscribe = game.subscribe(() => {
      const state = game.getSnapshot();
      const month = currentMonthIndex(state);
      if (month === lastMonth) return;
      lastMonth = month;
      if (!autosaveEnabled || saving || month % 3 !== 0 || state.notice === "Island loaded.") return;
      saving = true;
      queueMicrotask(async () => {
        try {
          if (active) await writeSave("autosave", GameScene.instance.createSave(), window.location.search);
        } catch (error) {
          game.notify(`Autosave failed; your previous save is unchanged: ${String(error)}`);
        } finally {
          saving = false;
        }
      });
    });
    return () => { active = false; unsubscribe(); };
  }, [autosaveEnabled]);
  const gameOver = useGame((state) => state.gameOver);
  useEffect(() => warmThumbnails(), []);
  useEffect(() => {
    if (gameOver) {
      game.inspectBuilding(null);
      setGameMenuOpen(true);
    }
  }, [gameOver]);
  return (
    <Box className="hud-interface" sx={{ width: '100vw', height: '100vh', pointerEvents: 'none', position: 'fixed', top: 0, left: 0, zIndex: 10 }}>
      <PlaceNames />
      <div className="hud-foundation" aria-hidden="true" />
      <StatusLine />
      <Minimap />
      <div className="hud-corner">
        {launch.scenario && <ScenarioPanel scenario={launch.scenario} />}
        <ElectionPanel />
      </div>
      <NotificationsPanel />
      {cheatsOpen && !gameOver && <CheatMenu />}
      {helpOpen && <section className="hud-shortcuts" aria-label="Keyboard shortcuts" onClick={() => setHelpOpen(false)}>
        <strong>Keyboard shortcuts</strong>
        <dl>{shortcutList.map((entry) => <React.Fragment key={entry.keys}><dt>{entry.keys}</dt><dd>{entry.action}</dd></React.Fragment>)}</dl>
        <small>Click or press H to close.</small>
      </section>}
      <StatsPanel onAlmanac={openAlmanac} onGameMenu={() => { game.inspectBuilding(null); setGameMenuOpen(true); }} />
      <ActionHud selectedMenu={selectedMenu} onSelectMenu={toggleMenu} almanacPage={almanacPage} onAlmanacPage={setAlmanacPage} />
      {gameMenuOpen && <GameMenu onClose={closeGameMenu}
        onAlmanac={() => { closeGameMenu(); game.inspectBuilding(null); setSelectedMenu("viewMenu"); }}
        autosaveEnabled={autosaveEnabled} onAutosaveChange={(enabled) => {
          try {
            localStorage.setItem("palmarico-autosave", enabled ? "on" : "off");
            setAutosaveEnabled(enabled);
          } catch (error) {
            game.notify(`Unable to change autosave preference: ${String(error)}`);
          }
        }} />}
    </Box>
  );
};

export default HUD;
