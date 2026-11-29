import * as THREE from "three";
import { GRID_TILE_SIZE } from "../logic/grid";
import type { ConstructionPhase } from "../logic/construction";

const timber = new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.9 });
const stake = new THREE.MeshStandardMaterial({ color: 0xd9b25c, roughness: 0.8 });
const slab = new THREE.MeshStandardMaterial({ color: 0xb9ac92, roughness: 1 });

/**
 * Wraps a finished building model in a construction site: survey stakes, a leveled slab,
 * timber scaffolding and the structure itself, which rises as the crew works.
 * `sizeX`/`sizeZ` are the footprint in tiles at rotation 0 (the group is rotated by the caller).
 */
export function createConstructionSite(structure: THREE.Group, sizeX: number, sizeZ: number): THREE.Group {
  const site = new THREE.Group();
  const width = sizeX * GRID_TILE_SIZE;
  const depth = sizeZ * GRID_TILE_SIZE;
  const box = new THREE.Box3().setFromObject(structure);
  const height = Math.max(2.5, box.isEmpty() ? 3 : box.max.y + 0.4);

  const stakes = new THREE.Group();
  const post = new THREE.BoxGeometry(0.18, 1, 0.18);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const mesh = new THREE.Mesh(post, stake);
    mesh.position.set(x * (width / 2 - 0.2), 0.5, z * (depth / 2 - 0.2));
    stakes.add(mesh);
  }
  site.add(stakes);

  const foundation = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.16, depth - 0.3), slab);
  foundation.position.y = 0.08;
  foundation.receiveShadow = true;
  site.add(foundation);

  const scaffold = new THREE.Group();
  const pole = new THREE.CylinderGeometry(0.07, 0.07, height, 6);
  const beamX = new THREE.BoxGeometry(width - 0.2, 0.1, 0.1);
  const beamZ = new THREE.BoxGeometry(0.1, 0.1, depth - 0.2);
  const columnsX = Math.max(2, Math.round(width / 3) + 1);
  const columnsZ = Math.max(2, Math.round(depth / 3) + 1);
  const edgeX = width / 2 - 0.15;
  const edgeZ = depth / 2 - 0.15;
  for (let i = 0; i < columnsX; i++) {
    const x = -edgeX + (2 * edgeX * i) / (columnsX - 1);
    for (const z of [-edgeZ, edgeZ]) {
      const mesh = new THREE.Mesh(pole, timber);
      mesh.position.set(x, height / 2, z);
      scaffold.add(mesh);
    }
  }
  for (let i = 1; i < columnsZ - 1; i++) {
    const z = -edgeZ + (2 * edgeZ * i) / (columnsZ - 1);
    for (const x of [-edgeX, edgeX]) {
      const mesh = new THREE.Mesh(pole, timber);
      mesh.position.set(x, height / 2, z);
      scaffold.add(mesh);
    }
  }
  for (let level = 1; level <= Math.max(1, Math.floor(height / 2.2)); level++) {
    const y = Math.min(height - 0.1, level * 2.2);
    for (const z of [-edgeZ, edgeZ]) {
      const mesh = new THREE.Mesh(beamX, timber);
      mesh.position.set(0, y, z);
      scaffold.add(mesh);
    }
    for (const x of [-edgeX, edgeX]) {
      const mesh = new THREE.Mesh(beamZ, timber);
      mesh.position.set(x, y, 0);
      scaffold.add(mesh);
    }
  }
  site.add(scaffold);

  site.add(structure);
  site.userData.underConstruction = true;
  site.userData.parts = { stakes, foundation, scaffold, structure };
  site.userData.targetFraction = 0;
  setConstructionProgress(site, "clearing", 0, true);
  return site;
}

/** Shows the parts that exist in this phase and sets the structure's target height. */
export function setConstructionProgress(site: THREE.Group, phase: ConstructionPhase, fraction: number, immediate = false) {
  const parts = site.userData.parts as { stakes: THREE.Group; foundation: THREE.Mesh; scaffold: THREE.Group; structure: THREE.Group } | undefined;
  if (!parts) return;
  parts.stakes.visible = phase !== "building";
  parts.foundation.visible = phase !== "clearing";
  parts.scaffold.visible = phase === "building";
  site.userData.targetFraction = phase === "building" ? Math.max(0.03, fraction) : 0;
  if (immediate) applyStructureHeight(site, 1);
}

/** Eases the rising structure toward its target; returns false when the model is not a site. */
export function animateConstruction(site: THREE.Group, delta: number): boolean {
  if (!site.userData.underConstruction) return false;
  applyStructureHeight(site, Math.min(1, delta * 2.5));
  return true;
}

function applyStructureHeight(site: THREE.Group, blend: number) {
  const parts = site.userData.parts as { structure: THREE.Group } | undefined;
  if (!parts) return;
  const target = site.userData.targetFraction as number;
  const current = parts.structure.userData.fraction ?? 0;
  const next = current + (target - current) * blend;
  parts.structure.userData.fraction = next;
  parts.structure.visible = next > 0.005;
  parts.structure.scale.y = Math.max(0.001, next);
}
