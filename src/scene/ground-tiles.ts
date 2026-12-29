import * as THREE from "three";
import { GRID_TILE_SIZE } from "../logic/grid";

/** Height the squares float above the ground, enough to clear it without showing a gap. */
export const groundTileLift = 0.2;

/**
 * Colored squares draped over the terrain (view overlays, soil and ore quality). Every
 * terrain tile a square covers gets its own two triangles, split along the same diagonal
 * as the ground, so squares bend with hills and valleys instead of lying flat.
 */
export class GroundTiles {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly heightAt: (x: number, z: number) => number | null;
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private readonly color = new THREE.Color();

  constructor(heightAt: (x: number, z: number) => number | null, opacity: number) {
    this.heightAt = heightAt;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity, depthWrite: false,
      // Wins against the ground at grazing angles and long range.
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }

  /** Starts a new set of squares. */
  clear() {
    this.positions = [];
    this.colors = [];
    this.indices = [];
  }

  /** A square `size` terrain tiles wide from tile (tx, tz), with `gap` world units left around it. Water is skipped. */
  add(tx: number, tz: number, size: number, gap: number, hex: number) {
    this.color.setHex(hex);
    const edge = (tile: number, at: number) => at * GRID_TILE_SIZE + (at === tile ? gap : at === tile + size ? -gap : 0);
    for (let ix = tx; ix < tx + size; ix++) {
      for (let iz = tz; iz < tz + size; iz++) {
        const [x0, x1, z0, z1] = [edge(tx, ix), edge(tx, ix + 1), edge(tz, iz), edge(tz, iz + 1)];
        const heights = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => this.heightAt(x, z));
        if (heights.some((height) => height === null) || Math.max(...heights as number[]) < 0) continue;
        const first = this.positions.length / 3;
        [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([x, z], corner) => {
          this.positions.push(x, Math.max(0.05, heights[corner]!) + groundTileLift, z);
          this.colors.push(this.color.r, this.color.g, this.color.b);
        });
        this.indices.push(first, first + 3, first + 1, first, first + 2, first + 3);
      }
    }
  }

  /** Shows the squares added since `clear`. */
  show() {
    this.mesh.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    this.mesh.geometry = geometry;
    this.mesh.visible = this.indices.length > 0;
    this.clear();
  }

  hide() {
    this.mesh.visible = false;
  }
}
