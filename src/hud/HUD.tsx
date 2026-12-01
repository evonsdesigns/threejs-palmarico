import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Box from "@mui/material/Box";
import Minimap from "./minimap/Minimap";
import StatsPanel from "./stats/StatsPanel";
import ActionHud, { type ActionMenu } from "./action-hud/ActionHud";
import GameMenu from "./GameMenu";
import NotificationsPanel from "./notifications/NotificationsPanel";
import { buildings, game, restaurantTableSettingDetails, teamsterWorkModeDetails } from "../logic/game";
import { edictDefinitions } from "../logic/edicts";
import ElectionPanel from "./ElectionPanel";
import GameScene from "../scene/GameScene";
import { currentMonthIndex } from "../logic/edicts";
import { writeSave } from "../logic/save-storage";
import "./hud-frame.css";

const HUD: React.FC = () => {
  const [gameMenuOpen, setGameMenuOpen] = useState(false);
  const [selectedMenu, setSelectedMenu] = useState<ActionMenu>("build");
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
          if (active) await writeSave("autosave", GameScene.instance.createSave());
        } catch (error) {
          game.notify(`Autosave failed; your previous save is unchanged: ${String(error)}`);
        } finally {
          saving = false;
        }
      });
    });
    return () => { active = false; unsubscribe(); };
  }, [autosaveEnabled]);
  const { selected, targetingEdict, farmCrop, pubDressCode, restaurantTableSetting, teamsterWorkMode, inspectedBuilding, inspectedCitizen, inspectedTourist, placed, gameOver, placementSurvey } = useSyncExternalStore(game.subscribe, game.getSnapshot);
  useEffect(() => {
    if (gameOver) {
      game.inspectBuilding(null);
      setGameMenuOpen(true);
    }
  }, [gameOver]);
  const targetEdict = edictDefinitions.find((edict) => edict.id === targetingEdict);
  const building = buildings.find((item) => item.id === selected);
  const inspectedName = inspectedBuilding === null ? null : buildings.find((item) => item.id === placed[inspectedBuilding].type)!.name;
  const option = selected === "farm" ? farmCrop
    : selected === "pub" ? (pubDressCode === "none" ? "no dress code" : "upscale dress code")
    : selected === "restaurant" ? restaurantTableSettingDetails[restaurantTableSetting].name.toLowerCase()
    : selected === "teamsters-office" ? teamsterWorkModeDetails[teamsterWorkMode].name.toLowerCase()
    : null;
  return (
    <Box className="hud-interface" sx={{ width: '100vw', height: '100vh', pointerEvents: 'none', position: 'fixed', top: 0, left: 0, zIndex: 10 }}>
      <div className="hud-foundation" aria-hidden="true" />
      <Box component="div" className="hud-status" role="status" aria-label="Building selection">
        {targetEdict ? `${targetEdict.name} · Click a citizen to pay and issue · Esc or right-click cancels`
          : building ? `${building.name}${option ? ` (${option})` : ""} · ${building.tiles[0]}×${building.tiles[1]} tiles · $${building.cost.toLocaleString()} · ${placementSurvey ? `${placementSurvey} · ` : ""}${building.id === "road" ? "Drag to pave, Shift-drag to remove · Esc cancels" : "Click to build, [ ] or right-click to rotate"}`
          : inspectedName ? `${inspectedName} · Building details · Esc to close`
          : inspectedCitizen !== null ? `Citizen #${inspectedCitizen} · Citizen details · Esc to close`
          : inspectedTourist !== null ? `Tourist #${inspectedTourist} · Tourist details · Esc to close`
          : "Select a building to build"}
      </Box>
      <Minimap />
      <NotificationsPanel />
      <ElectionPanel />
      <StatsPanel onGameMenu={() => { game.inspectBuilding(null); setGameMenuOpen(true); }} />
      <ActionHud selectedMenu={selectedMenu} onSelectMenu={setSelectedMenu} />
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
