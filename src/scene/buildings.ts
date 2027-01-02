import { weatherBuilding } from "./grit";
import { bake } from "./bake";
import * as THREE from "three";
import { BuildingType, FarmCrop } from "../logic/game";
import { createPalace } from "./palace";
import { createSettlementBuilding, designsOf } from "./settlement-buildings";

export function createBuilding(type: BuildingType, ghost = false, crop: FarmCrop = "corn", kind = 0): THREE.Group {
  const model = type === "palace" ? createPalace(ghost) : createSettlementBuilding(type, ghost, crop, kind);
  // The placement preview changes colour as a whole, so it stays in pieces.
  return ghost ? model : weatherBuilding(bake(model, `${type}:${crop}:${kind % designsOf(type)}`));
}
