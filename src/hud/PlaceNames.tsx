import React, { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { game } from "../logic/game";
import GameScene from "../scene/GameScene";
import EditableName from "./EditableName";
import "./place-names.css";

const listeners = new Set<() => void>();
/** Opens a field in the middle of the view to name the place there. */
export function namePlace() {
  for (const listener of listeners) listener();
}

/** Names of towns and districts written over the island. Click one to change it; an empty name removes it. */
const PlaceNames: React.FC = () => {
  const { places } = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const [spot, setSpot] = useState<{ x: number; z: number } | null>(null);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => GameScene.instance.onCameraChange(redraw), []);
  useEffect(() => {
    const open = () => {
      const { x, z } = GameScene.instance.cameraTarget;
      setSpot({ x, z });
    };
    listeners.add(open);
    return () => { listeners.delete(open); };
  }, []);
  const at = (x: number, z: number) => {
    const point = GameScene.instance.screenPoint(x, z);
    return point && { left: point.x, top: point.y };
  };
  return (
    <div className="place-names">
      {places.map((place) => {
        const style = at(place.x, place.z);
        return style && <div key={`${place.id}:${place.name}`} className="place-names__place" style={style}>
          <EditableName name={place.name} label="Place name" onRename={(name) => game.renamePlace(place.id, name)} />
        </div>;
      })}
      {spot && <div className="place-names__place" style={at(spot.x, spot.z) ?? undefined}>
        <EditableName name="" label="Place name" editing onCancel={() => setSpot(null)} onRename={(name) => {
          setSpot(null);
          if (!name.trim()) return;
          const error = game.addPlace(name, spot.x, spot.z);
          if (error) game.notify(error);
        }} />
      </div>}
    </div>
  );
};

export default PlaceNames;
