import React, { useMemo, useState } from "react";
import { game, type GameSnapshot } from "../logic/game";
import { columnAverage, registerColumns, registerRows, sortRegister, type RegisterKind } from "../logic/registers";
import GameScene from "../scene/GameScene";

const kinds: { id: RegisterKind; label: string }[] = [
  { id: "citizens", label: "Citizens" },
  { id: "buildings", label: "Buildings" },
  { id: "tourists", label: "Tourists" },
];
const pageSize = 50;

interface RegisterView {
  open: boolean;
  kind: RegisterKind;
  sort: Record<RegisterKind, { key: string; descending: boolean }>;
  filter: string;
  shown: number;
  /** Recently opened entries, newest first. */
  history: { kind: RegisterKind; id: number; label: string }[];
}

// Kept outside the component so the register looks the same after visiting an inspector.
let saved: RegisterView = {
  open: false, kind: "citizens", filter: "", shown: pageSize, history: [],
  sort: { citizens: { key: "name", descending: false }, buildings: { key: "profit", descending: true }, tourists: { key: "satisfaction", descending: false } },
};

function openEntry(state: GameSnapshot, kind: RegisterKind, id: number) {
  if (kind === "citizens") {
    if (!state.citizenIds.includes(id)) return;
    game.inspectCitizen(id);
  } else if (kind === "tourists") {
    if (!state.visitors.some((tourist) => tourist.id === id)) return;
    game.inspectTourist(id);
  } else {
    const building = state.placed[id];
    if (!building) return;
    game.inspectBuilding(id);
    GameScene.instance.moveCameraTo(building.x, building.z);
  }
}

/** Sortable, filterable lists of citizens, buildings and tourists; a row opens its inspector. */
const Register: React.FC<{ state: GameSnapshot }> = ({ state }) => {
  const [view, setViewState] = useState(saved);
  const setView = (next: RegisterView) => { saved = next; setViewState(next); };
  const columns = registerColumns[view.kind];
  const sort = view.sort[view.kind];
  // Rows are rebuilt only while the register is open.
  const rows = useMemo(() => view.open ? registerRows(state, view.kind) : [], [state, view.open, view.kind]);
  const sorted = useMemo(() => sortRegister(rows, sort.key, sort.descending, view.filter), [rows, sort.key, sort.descending, view.filter]);

  const open = (id: number, label: string) => {
    setView({ ...view, history: [{ kind: view.kind, id, label }, ...view.history.filter((entry) => entry.kind !== view.kind || entry.id !== id)].slice(0, 6) });
    openEntry(state, view.kind, id);
  };

  return (
    <div className="almanac__section almanac__register" aria-label="Register">
      <button type="button" className="almanac__register-toggle" aria-expanded={view.open} onClick={() => setView({ ...view, open: !view.open })}>
        <strong>Register</strong> {view.open ? "▾" : "▸"}
      </button>
      {view.open && <>
        <div className="almanac__overlay-buttons" role="group" aria-label="Register list">
          {kinds.map((kind) => <button key={kind.id} type="button" aria-pressed={view.kind === kind.id}
            onClick={() => setView({ ...view, kind: kind.id, shown: pageSize })}>{kind.label}</button>)}
          <input className="almanac__register-filter" type="search" placeholder="Filter…" aria-label="Filter the register" value={view.filter}
            onChange={(event) => setView({ ...view, filter: event.target.value, shown: pageSize })} />
        </div>
        {view.history.length > 0 && <div className="almanac__note">Recently opened: {view.history.map((entry, index) => <React.Fragment key={`${entry.kind}-${entry.id}`}>
          {index > 0 && " · "}
          <button type="button" className="almanac__link" onClick={() => openEntry(state, entry.kind, entry.id)}>{entry.label}</button>
        </React.Fragment>)}</div>}
        <div className="almanac__note">{sorted.length} of {rows.length} {view.kind}. Click a heading to sort, a name to open it.</div>
        <div className="almanac__register-scroll">
          <table className="almanac__register-table">
            <thead>
              <tr>{columns.map((column) => <th key={column.key} scope="col" className={column.numeric ? "almanac__register-number" : undefined}
                aria-sort={sort.key === column.key ? (sort.descending ? "descending" : "ascending") : "none"}>
                <button type="button" onClick={() => setView({
                  ...view, sort: { ...view.sort, [view.kind]: { key: column.key, descending: sort.key === column.key ? !sort.descending : !!column.numeric } },
                })}>{column.label}{sort.key === column.key ? (sort.descending ? " ▼" : " ▲") : ""}</button>
              </th>)}</tr>
            </thead>
            <tbody>
              {sorted.slice(0, view.shown).map((row) => <tr key={row.id}>
                {columns.map((column, index) => {
                  const value = row.cells[column.key];
                  const text = typeof value === "number" && column.format ? column.format(value) : String(value);
                  return index === 0
                    ? <th key={column.key} scope="row"><button type="button" className="almanac__link" onClick={() => open(row.id, String(value))}>{text}</button></th>
                    : <td key={column.key} className={column.numeric ? "almanac__register-number" : undefined}>{text}</td>;
                })}
              </tr>)}
            </tbody>
            {sorted.length > 1 && <tfoot>
              <tr><th scope="row">Average</th>{columns.slice(1).map((column) => {
                const average = column.numeric ? columnAverage(sorted, column.key) : null;
                return <td key={column.key} className="almanac__register-number">{average === null ? "" : column.format ? column.format(average) : average.toFixed(1)}</td>;
              })}</tr>
            </tfoot>}
          </table>
        </div>
        {sorted.length > view.shown && <button type="button" className="almanac__link" onClick={() => setView({ ...view, shown: view.shown + pageSize })}>
          Show {Math.min(pageSize, sorted.length - view.shown)} more</button>}
      </>}
    </div>
  );
};

export default Register;
