import React, { useEffect, useState } from "react";
import Desk from "./Desk";
import NewIsland from "./NewIsland";
import ScenarioPicker from "./ScenarioPicker";
import { scenarioUrl } from "../logic/scenarios";
import "./start-screen.css";
import { startAt } from "../logic/resume";
import { listSaveHeaders, readSave, writePendingLoad, type SaveHeader } from "../logic/save-storage";

/** Shown before any island is built, when no scenario has been chosen. */
const StartScreen: React.FC = () => {
  const [page, setPage] = useState<"main" | "new" | "scenarios" | "load">("main");
  const [saves, setSaves] = useState<SaveHeader[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { listSaveHeaders().then(setSaves, (error: unknown) => setError(`Unable to read saves: ${String(error)}`)); }, []);
  const back = () => { setPage("main"); setError(""); };
  const load = async ({ slot, page }: SaveHeader) => {
    try {
      const save = await readSave(slot);
      if (!save) throw new Error("This save is empty.");
      await writePendingLoad(save);
      const url = new URL(window.location.href);
      url.search = page ?? "?normal-start";
      startAt(url.href);
    } catch (error) {
      setError(`Unable to load: ${String(error)}`);
    }
  };
  if (page === "new") return <NewIsland onCancel={back} />;
  return (
    <Desk hint={error} onBack={page === "main" ? undefined : back}>
      {page === "scenarios" ? <div className="folder folder--wide"><h1 className="stencil">Scenarios</h1><ScenarioPicker onPick={(scenario) => startAt(scenarioUrl(scenario.id, window.location.href))} /></div>
        : <div className="folder">
          <h1 className="folder__title"><small>República de</small>Palmarico</h1>
          <div className="folder__choices">
            {page === "main" ? <>
              <button type="button" className="stencil" onClick={() => setPage("new")}>New Island</button>
              <button type="button" className="stencil" onClick={() => setPage("scenarios")}>Scenarios</button>
              {saves.length > 0 && <button type="button" className="stencil" onClick={() => setPage("load")}>Load Island</button>}
              <button type="button" className="stencil" onClick={() => startAt(new URL("?editor", window.location.href).href)}>Island Editor</button>
            </> : saves.map((header) => <button type="button" key={header.slot} className="folder__save" onClick={() => void load(header)}>
              <b>{header.slot === "autosave" ? "Autosave" : `Slot ${header.slot}`}</b> {header.month}/{header.year}, {header.population} citizens</button>)}
          </div>
        </div>}
    </Desk>
  );
};

export default StartScreen;
