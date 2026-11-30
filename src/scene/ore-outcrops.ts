import * as THREE from "three";
import type { MineResource } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import type { OreVein } from "../logic/ore-veins";

/** Rock tints that hint at the mineral below: rusty iron, red bauxite, quartz flecked with gold. */
const tints: Record<MineResource, number> = { iron: 0x6e4b3a, bauxite: 0xa4553a, gold: 0xb8a46a };
const stonesPerVein = 9;

function seeded(index: number, salt: number) {
  const value = Math.sin(index * 91.17 + salt * 13.73) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * A cluster of low boulders over each scattered ore vein, so players can spot them.
 * Stones under a building are left out.
 */
export function createOreOutcrops(veins: readonly OreVein[], heightAt: (x: number, z: number) => number | null,
  blocked: (x: number, z: number) => boolean): THREE.InstancedMesh {
  const geometry = new THREE.DodecahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.15, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, veins.length * stonesPerVein));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = "ore-outcrops";
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const color = new THREE.Color();
  let count = 0;
  veins.forEach((vein, index) => {
    for (let stone = 0; stone < stonesPerVein; stone++) {
      const salt = index * stonesPerVein + stone;
      const angle = seeded(salt, 1) * Math.PI * 2;
      const reach = Math.sqrt(seeded(salt, 2)) * vein.radius * GRID_TILE_SIZE;
      const x = vein.x * GRID_TILE_SIZE + Math.cos(angle) * reach;
      const z = vein.z * GRID_TILE_SIZE + Math.sin(angle) * reach;
      const ground = heightAt(x, z);
      if (ground === null || ground < 0.6 || blocked(x, z)) continue;
      const size = (1.3 + seeded(salt, 3) * 1.6) * (0.7 + vein.richness * 0.5);
      rotation.setFromEuler(new THREE.Euler(seeded(salt, 4) * 3, seeded(salt, 5) * 6, seeded(salt, 6) * 3));
      matrix.compose(new THREE.Vector3(x, ground + size * 0.25, z), rotation, new THREE.Vector3(size, size * 0.6, size * 0.9));
      mesh.setMatrixAt(count, matrix);
      mesh.setColorAt(count, color.setHex(tints[vein.resource]).offsetHSL(0, 0, (seeded(salt, 7) - 0.5) * 0.08));
      count++;
    }
  });
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}
