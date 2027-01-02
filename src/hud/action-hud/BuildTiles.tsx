import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import GameScene from "../../scene/GameScene";
import { buildings, type BuildingType, buildingCost, game, missingRequirement, upkeepScale } from "../../logic/game";
import type { Rotation } from "../../logic/grid";
import { ButtonData } from "./button-data";
import { buildingThumbnail, drawnThumbnail, prepareThumbnail } from "./building-thumbnails";
import { useGame } from "../use-game";
import "./build-tiles.css";

interface BuildTilesProps {
  buttons: ButtonData[];
  availableBuildings: Record<string, BuildingType>;
  /** Offers the bulldozer too. */
  bulldoze?: boolean;
}

interface BuildTileProps {
  id: string;
  name: string;
  type: BuildingType | undefined;
  onImageError: () => void;
}

/** One building; it redraws only when its own price, picture or availability changes. */
const BuildTile = React.memo<BuildTileProps>(({ id, name, type, onImageError }) => {
  const [selected, rotation, requirement, cost, scale] = useGame((state) => type
    ? [state.selected === type, state.placementRotations[type] ?? 0, missingRequirement(type, state), buildingCost(type, state), upkeepScale(state)] as const
    : [false, 0, null, 0, 1] as const);
  const previewType = type ?? (id === "palace" ? "palace" : null);
  const [, redraw] = useState(0);
  const image = previewType ? drawnThumbnail(previewType, rotation) : undefined;
  // Pictures are normally drawn ahead of time; one that is not follows the tile rather than holding it up.
  useEffect(() => {
    if (!previewType || image) return;
    const timer = setTimeout(() => {
      try {
        buildingThumbnail(previewType, rotation);
        redraw((count) => count + 1);
      } catch (error) {
        console.error("Unable to render building menu images:", error);
        onImageError();
      }
    });
    return () => clearTimeout(timer);
  }, [previewType, rotation, image, onImageError]);
  // Whoever turns a building once tends to turn it again.
  useEffect(() => type && selected ? prepareThumbnail(type, (rotation + 1) % 4 as Rotation) : undefined, [type, selected, rotation]);
  // While a newly turned building is drawn, the last picture stays up.
  const lastImage = useRef(image);
  useEffect(() => { if (image) lastImage.current = image; }, [image]);
  const shown = image ?? lastImage.current;
  const definition = buildings.find((item) => item.id === type);
  const description = definition
    ? `${name}: ${definition.description} ${requirement ? `${requirement}. ` : ""}Cost: $${cost}; upkeep: $${Math.round(definition.upkeep * scale)}/month.`
    : `${name}: Not available yet.`;
  return (
    <div className="build-tile-wrap" title={description}>
      <button
        type="button"
        id={id}
        className="build-tile"
        disabled={!type || Boolean(requirement)}
        aria-label={name}
        aria-pressed={type ? selected : undefined}
        onClick={() => {
          if (type) game.select(selected ? null : type);
        }}
      >
        {shown ? <img src={shown} alt="" decoding="sync" /> : (
          <span className="build-tile__placeholder" aria-hidden="true">
            <svg viewBox="0 0 80 50">
              <path d="M7 25 36 8 72 22 43 40Z M7 25v10l36 12V40 M43 40l29-18v10L43 47" />
            </svg>
            <span>{type ? name : "Unavailable"}</span>
          </span>
        )}
        {(!type || requirement) && <span className="build-tile__unavailable" aria-hidden="true">{requirement ?? name}</span>}
      </button>
      {type && type !== "road" && !requirement && (
        <button
          type="button"
          className={`build-tile__rotate${selected ? " build-tile__rotate--active" : ""}`}
          aria-label={`Rotate ${name} (facing ${rotation * 90}°)`}
          title={`Rotate ${name} a quarter turn (Shift-click turns the other way). Currently ${rotation * 90}°.`}
          onPointerEnter={() => prepareThumbnail(type, (rotation + 1) % 4 as Rotation)}
          onClick={(event) => {
            if (!selected) game.select(type);
            game.rotatePlacement(event.shiftKey ? -1 : 1);
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${rotation * 90}deg)` }}>
            <path d="M13 8a5 5 0 1 1-1.5-3.6" />
            <path d="M12.5 1.5v3.4H9.1" />
          </svg>
        </button>
      )}
    </div>
  );
});

/** Not a building: turns the pointer into a bulldozer for buildings, roads and trees. */
const BulldozeTile: React.FC = () => {
  const active = useSyncExternalStore(GameScene.instance.onBulldozing, () => GameScene.instance.bulldozing);
  return (
    <div className="build-tile-wrap" title="Bulldoze">
      <button type="button" id="bulldoze" className="build-tile" aria-label="Bulldoze" aria-pressed={active}
        onClick={() => GameScene.instance.setBulldozing(!active)}>
        <svg className="build-tile__tool" viewBox="0 0 80 50" aria-hidden="true">
          <path d="M30 20V7h20v13" fill="#7fa3ad" stroke="#4b3a14" strokeWidth="2" />
          <path d="M27 5h26v3H27Z" fill="#c98a1e" />
          <path d="M20 20h36v12H20Z" fill="#e0a02c" stroke="#4b3a14" strokeWidth="1.5" />
          <path d="M23 9h3v11h-3Z" fill="#4b4f55" />
          <rect x="17" y="31" width="42" height="14" rx="7" fill="#3a3a3a" />
          <g fill="#8d9196"><circle cx="24" cy="38" r="4" /><circle cx="38" cy="38" r="4" /><circle cx="52" cy="38" r="4" /></g>
          <path d="M20 29 9 35" stroke="#4b4f55" strokeWidth="3" />
          <path d="M10 22c-3 8-3 16 0 23H4c-2-8-1-16 2-23Z" fill="#c9ccd0" stroke="#4b4f55" />
        </svg>
      </button>
    </div>
  );
};

const BuildTiles: React.FC<BuildTilesProps> = ({ buttons, availableBuildings, bulldoze }) => {
  const [imageError, setImageError] = useState(false);
  const onImageError = React.useCallback(() => setImageError(true), []);
  return (
    <div className="build-tiles" aria-label="Buildings">
      {imageError && <p className="build-tiles__error" role="status">Building images unavailable.</p>}
      {bulldoze && <BulldozeTile />}
      {buttons.map((button) => (
        <BuildTile key={button.id} id={button.id} name={button.name} type={availableBuildings[button.id]} onImageError={onImageError} />
      ))}
    </div>
  );
};

export default BuildTiles;
