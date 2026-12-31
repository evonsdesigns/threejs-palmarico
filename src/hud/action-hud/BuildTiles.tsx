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
  /** Offers to mark trees for felling too. */
  clearTrees?: boolean;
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

/** Not a building: turns the pointer into a brush that marks trees for the laborers. */
const ClearTreesTile: React.FC = () => {
  const active = useSyncExternalStore(GameScene.instance.onClearingTrees, () => GameScene.instance.clearingTrees);
  return (
    <div className="build-tile-wrap" title="Mark trees for the laborers to fell.">
      <button type="button" id="clear-trees" className="build-tile" aria-label="Clear trees" aria-pressed={active}
        onClick={() => GameScene.instance.setClearingTrees(!active)}>
        <svg className="build-tile__tool" viewBox="0 0 80 50" aria-hidden="true">
          <path d="M34 45V24h8v21Z" fill="#8a5a32" />
          <path d="M38 4c12 0 19 7 19 13s-7 11-19 11-19-5-19-11S26 4 38 4Z" fill="#4c7a3a" />
          <path d="M32 30h12v4H32Z" fill="#d8342c" />
          <path d="m50 44 14-22" stroke="#b98a55" strokeWidth="3" />
          <path d="m58 18 12 7c0 4-2 7-5 8l-9-9Z" fill="#c9ccd0" stroke="#4b4f55" />
        </svg>
      </button>
    </div>
  );
};

const BuildTiles: React.FC<BuildTilesProps> = ({ buttons, availableBuildings, clearTrees }) => {
  const [imageError, setImageError] = useState(false);
  const onImageError = React.useCallback(() => setImageError(true), []);
  return (
    <div className="build-tiles" aria-label="Buildings">
      {imageError && <p className="build-tiles__error" role="status">Building images unavailable.</p>}
      {buttons.map((button) => (
        <BuildTile key={button.id} id={button.id} name={button.name} type={availableBuildings[button.id]} onImageError={onImageError} />
      ))}
      {clearTrees && <ClearTreesTile />}
    </div>
  );
};

export default BuildTiles;
