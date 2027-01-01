import * as THREE from "three";
import { buildings, type BuildingType } from "../../logic/game";
import type { Rotation } from "../../logic/grid";
import { createBuilding } from "../../scene/buildings";
import { createRoadSample } from "../../scene/road-surface";

const cache = new Map<string, string>();
const key = (type: BuildingType, rotation: Rotation) => `${type}:${rotation}`;

// One renderer for every picture: starting one takes far longer than drawing with it.
let studio: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } | null = null;
function openStudio() {
  if (studio && !studio.renderer.getContext().isContextLost()) return studio;
  studio?.renderer.dispose();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(180, 120);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4dd, 0x687d63, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(20, 40, 30);
  scene.add(sun);
  return studio = { renderer, scene };
}

/** The menu picture of a building turned this way, if it has been drawn. */
export const drawnThumbnail = (type: BuildingType, rotation: Rotation = 0) => cache.get(key(type, rotation));

/** The menu picture of a building, drawn now if need be. */
export function buildingThumbnail(type: BuildingType, rotation: Rotation = 0): string {
  const drawn = drawnThumbnail(type, rotation);
  if (drawn) return drawn;
  const { renderer, scene } = openStudio();
  const model = type === "road" ? createRoadSample() : createBuilding(type);
  model.rotation.y = rotation * Math.PI / 2;
  scene.add(model);
  try {
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const height = Math.max((size.x + size.z) * 0.8 / 1.5, (size.x + size.z) * 0.38 + size.y * 0.85) * 1.1;
    const camera = new THREE.OrthographicCamera(-height * 0.75, height * 0.75, height / 2, -height / 2, 0.1, 200);
    camera.position.copy(center).add(new THREE.Vector3(40, 50, 40));
    camera.lookAt(center);
    renderer.render(scene, camera);
    const image = renderer.domElement.toDataURL("image/png");
    cache.set(key(type, rotation), image);
    return image;
  } finally {
    scene.remove(model);
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (!child.userData.sharedGeometry) child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
}

const whenIdle = (work: () => void): (() => void) => {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(work, { timeout: 1000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(work, 60);
  return () => clearTimeout(id);
};

/** Draws a picture that is likely to be wanted next. */
export function prepareThumbnail(type: BuildingType, rotation: Rotation): () => void {
  if (drawnThumbnail(type, rotation)) return () => {};
  return whenIdle(() => {
    try {
      buildingThumbnail(type, rotation);
    } catch (error) {
      // The menu itself reports pictures that cannot be drawn.
      console.error("Unable to draw a building picture ahead of time:", error);
    }
  });
}

/** Draws every building's picture in spare moments, one at a time, so menus open with them ready. */
export function warmThumbnails(): () => void {
  const waiting = buildings.map((item) => item.id);
  let cancel = () => {};
  const next = () => {
    let type = waiting.shift();
    while (type && drawnThumbnail(type)) type = waiting.shift();
    if (!type) return;
    try {
      buildingThumbnail(type);
    } catch (error) {
      // The menu itself reports pictures that cannot be drawn.
      console.error("Unable to draw building pictures ahead of time:", error);
      return;
    }
    cancel = whenIdle(next);
  };
  cancel = whenIdle(next);
  return () => cancel();
}
