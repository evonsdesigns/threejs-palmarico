import React, { useEffect, useState, useSyncExternalStore } from "react";
import { buildings, type BuildingType, buildingCost, game, missingRequirement, upkeepScale } from "../../logic/game";
import { ButtonData } from "./button-data";
import { buildingThumbnails } from "./building-thumbnails";
import "./build-tiles.css";

interface BuildTilesProps {
  buttons: ButtonData[];
  availableBuildings: Record<string, BuildingType>;
}

const BuildTiles: React.FC<BuildTilesProps> = ({ buttons, availableBuildings }) => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const { selected, placementRotations } = state;
  const [images, setImages] = useState<Map<BuildingType, string>>(new Map());
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    const types = buttons.map((button) => availableBuildings[button.id] ?? (button.id === "palace" ? "palace" : null))
      .filter((type): type is BuildingType => type !== null);
    try {
      setImages(buildingThumbnails(types, placementRotations));
      setImageError(false);
    } catch (error) {
      console.error("Unable to render building menu images:", error);
      setImageError(true);
    }
  }, [buttons, availableBuildings, placementRotations]);

  return (
    <div className="build-tiles" aria-label="Buildings">
      {imageError && <p className="build-tiles__error" role="status">Building images unavailable.</p>}
      {buttons.map((button) => {
        const type = availableBuildings[button.id];
        const previewType = type ?? (button.id === "palace" ? "palace" : null);
        const image = previewType ? images.get(previewType) : undefined;
        const definition = buildings.find((item) => item.id === type);
        const requirement = type ? missingRequirement(type, state) : null;
        const cost = type ? buildingCost(type, state) : 0;
        const placementRotation = type ? placementRotations[type] ?? 0 : 0;
        const description = definition
          ? `${button.name}: ${definition.description} ${requirement ? `${requirement}. ` : ""}Cost: $${cost}; upkeep: $${Math.round(definition.upkeep * upkeepScale(state))}/month.`
          : `${button.name}: Not available yet.`;
        return (
          <div className="build-tile-wrap" key={button.id} title={description}>
            <button
              type="button"
              id={button.id}
              className="build-tile"
              disabled={!type || Boolean(requirement)}
              aria-label={button.name}
              aria-pressed={type ? selected === type : undefined}
              onClick={() => {
                if (type) game.select(selected === type ? null : type);
              }}
            >
              {image ? <img src={image} alt="" /> : (
                <span className="build-tile__placeholder" aria-hidden="true">
                  <svg viewBox="0 0 80 50">
                    <path d="M7 25 36 8 72 22 43 40Z M7 25v10l36 12V40 M43 40l29-18v10L43 47" />
                  </svg>
                  <span>{type ? button.name : "Unavailable"}</span>
                </span>
              )}
              {(!type || requirement) && <span className="build-tile__unavailable" aria-hidden="true">{requirement ?? button.name}</span>}
            </button>
            {type && type !== "road" && !requirement && (
              <button
                type="button"
                className={`build-tile__rotate${selected === type ? " build-tile__rotate--active" : ""}`}
                aria-label={`Rotate ${button.name} (facing ${placementRotation * 90}°)`}
                title={`Rotate ${button.name} a quarter turn (Shift-click turns the other way). Currently ${placementRotation * 90}°.`}
                onClick={(event) => {
                  if (selected !== type) game.select(type);
                  game.rotatePlacement(event.shiftKey ? -1 : 1);
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${placementRotation * 90}deg)` }}>
                  <path d="M13 8a5 5 0 1 1-1.5-3.6" />
                  <path d="M12.5 1.5v3.4H9.1" />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default BuildTiles;
