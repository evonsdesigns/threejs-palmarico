import * as THREE from "three";
import { GRID_TILE_SIZE, type GridTile } from "../logic/grid";
import type { Terrain } from "../logic/terrain";

/** How far the paving stands clear of the ground. */
const lift = 0.07;

/** Paving laid over the given tiles, lying on the ground whichever way it slopes. */
export function roadSurfaceGeometry(tiles: readonly GridTile[], terrain: Terrain): THREE.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const corners = new Map<string, number>();
  const corner = (x: number, z: number) => {
    const key = `${x},${z}`;
    let at = corners.get(key);
    if (at === undefined) {
      corners.set(key, at = positions.length / 3);
      positions.push(x * GRID_TILE_SIZE, terrain.cornerHeight(x, z) + lift, z * GRID_TILE_SIZE);
    }
    return at;
  };
  for (const { x, z } of tiles) {
    // Split along the same diagonal as the ground (see `Terrain.heightAt`), so neither pokes through the other.
    const [near, right, below, far] = [corner(x, z), corner(x + 1, z), corner(x, z + 1), corner(x + 1, z + 1)];
    index.push(near, far, right, near, below, far);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
