import * as THREE from "three";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createNoise, type CornerBounds, type Terrain } from "../logic/terrain";

/** Each tile of the shore is cut this many times each way. */
const cuts = 4;
/** How many tiles either side of the waterline are smoothed. */
const reach = 2;

/** Pieces of a cubic curve drawn near four heights in a row, never through a corner. */
function spline(t: number): [number, number, number, number] {
  const u = 1 - t;
  return [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, t * t * t / 6];
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * The strip of land and seabed along the waterline, drawn far finer than the tiles and rounded off,
 * so the coast winds in and out instead of running straight from corner to corner. Away from the
 * water and around building sites it runs level into the plain terrain.
 */
export class Shore {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly terrain: Terrain;
  private readonly noise = createNoise(41);
  /** 1 at corners that may be smoothed, 0 elsewhere. */
  private readonly loose: Uint8Array;
  private readonly tiles = new Map<number, { positions: Float32Array; normals: Float32Array }>();

  constructor(terrain: Terrain, material: THREE.Material) {
    this.terrain = terrain;
    this.loose = new Uint8Array((terrain.size + 1) ** 2);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.receiveShadow = true;
    const { half } = terrain;
    this.update({ minX: -half, maxX: half, minZ: -half, maxZ: half });
  }

  has(tx: number, tz: number) {
    return this.tiles.has(this.terrain.tileIndex(tx, tz));
  }

  /** Draws the shore afresh where corners have moved; returns the tiles that may have joined or left it. */
  update(bounds: CornerBounds): CornerBounds {
    const { half } = this.terrain;
    const within = (margin: number) => ({
      minX: Math.max(-half, bounds.minX - margin), maxX: Math.min(half, bounds.maxX + margin),
      minZ: Math.max(-half, bounds.minZ - margin), maxZ: Math.min(half, bounds.maxZ + margin),
    });
    const corners = within(reach);
    for (let z = corners.minZ; z <= corners.maxZ; z++) for (let x = corners.minX; x <= corners.maxX; x++) this.loose[this.terrain.cornerIndex(x, z)] = this.isLoose(x, z) ? 1 : 0;
    const around = within(reach + 3);
    let changed = false;
    for (let z = around.minZ; z < around.maxZ; z++) for (let x = around.minX; x < around.maxX; x++) {
      const index = this.terrain.tileIndex(x, z);
      if (this.looseAt(x, z) || this.looseAt(x + 1, z) || this.looseAt(x, z + 1) || this.looseAt(x + 1, z + 1)) {
        this.tiles.set(index, this.cut(x, z));
        changed = true;
      } else if (this.tiles.delete(index)) changed = true;
    }
    if (changed) this.assemble();
    return around;
  }

  private looseAt(x: number, z: number) {
    return this.loose[this.terrain.cornerIndex(x, z)];
  }

  private isLoose(x: number, z: number): boolean {
    const { terrain } = this;
    if (Math.max(Math.abs(x), Math.abs(z)) >= terrain.half - 1 || terrain.onPad(x, z)) return false;
    let wet = false;
    let dry = false;
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      if (Math.max(Math.abs(x + dx), Math.abs(z + dz)) > terrain.half) continue;
      if (terrain.cornerHeight(x + dx, z + dz) < 0) wet = true; else dry = true;
    }
    return wet && dry;
  }

  /** How far the ground at a point, in tiles, gives way to the rounded shape. */
  private give(x: number, z: number, height: number): number {
    const tx = Math.floor(x), tz = Math.floor(z);
    const u = x - tx, v = z - tz;
    const loose = (this.looseAt(tx, tz) * (1 - u) + (u && this.looseAt(tx + 1, tz) * u)) * (1 - v)
      + (v && (this.looseAt(tx, tz + 1) * (1 - u) + (u && this.looseAt(tx + 1, tz + 1) * u)) * v);
    return smooth(0, 0.35, loose) * (1 - smooth(1, 3, height));
  }

  private heightAt(x: number, z: number): [height: number, give: number] {
    const { terrain, noise } = this;
    const plain = terrain.heightAt(x * GRID_TILE_SIZE, z * GRID_TILE_SIZE) ?? 0;
    const give = this.give(x, z, plain);
    if (!give) return [plain, 0];
    // The rounded shape, pushed about a little so no stretch of it is even.
    const gx = x + noise(x * 0.55, z * 0.55) * 0.5 + noise(x * 1.7 + 9, z * 1.7) * 0.16;
    const gz = z + noise(x * 0.55 + 40, z * 0.55) * 0.5 + noise(x * 1.7, z * 1.7 + 70) * 0.16;
    const tx = Math.floor(gx), tz = Math.floor(gz);
    const across = spline(gx - tx), along = spline(gz - tz);
    const clamp = (corner: number) => Math.max(-terrain.half, Math.min(terrain.half, corner));
    let rounded = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) rounded += across[i] * along[j] * terrain.cornerHeight(clamp(tx + i - 1), clamp(tz + j - 1));
    return [plain + (rounded - plain) * give, give];
  }

  private cut(tx: number, tz: number) {
    const side = cuts + 1;
    // One ring of points beyond the tile gives the slopes at its edges.
    const ring = cuts + 3;
    const points = Array.from({ length: ring * ring }, (_, i) => this.heightAt(tx + (i % ring - 1) / cuts, tz + (Math.floor(i / ring) - 1) / cuts));
    const positions = new Float32Array(side * side * 3);
    const normals = new Float32Array(side * side * 3);
    const step = GRID_TILE_SIZE / cuts;
    const [a, b, c, d] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, z]) => this.terrain.slopeAt(tx + x, tz + z));
    const normal = new THREE.Vector3();
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const at = (j + 1) * ring + i + 1;
      const out = (j * side + i) * 3;
      const [height, give] = points[at];
      positions.set([(tx + i / cuts) * GRID_TILE_SIZE, height, (tz + j / cuts) * GRID_TILE_SIZE], out);
      normal.set(points[at - 1][0] - points[at + 1][0], step * 2, points[at - ring][0] - points[at + ring][0]).normalize().multiplyScalar(Math.min(1, give * 3));
      // Towards the plain terrain the light falls as it does there.
      const rest = 1 - Math.min(1, give * 3);
      const [u, v] = [i / cuts, j / cuts];
      for (const [corner, share] of [[a, (1 - u) * (1 - v)], [b, u * (1 - v)], [c, (1 - u) * v], [d, u * v]] as const) {
        normal.x += corner.x * share * rest;
        normal.y += corner.y * share * rest;
        normal.z += corner.z * share * rest;
      }
      normal.normalize().toArray(normals, out);
    }
    return { positions, normals };
  }

  private assemble() {
    const side = cuts + 1;
    const size = side * side;
    const positions = new Float32Array(this.tiles.size * size * 3);
    const normals = new Float32Array(positions.length);
    const index = new Uint32Array(this.tiles.size * cuts * cuts * 6);
    let tile = 0;
    let corner = 0;
    for (const part of this.tiles.values()) {
      positions.set(part.positions, tile * size * 3);
      normals.set(part.normals, tile * size * 3);
      for (let j = 0; j < cuts; j++) for (let i = 0; i < cuts; i++) {
        const a = tile * size + j * side + i;
        for (const vertex of [a, a + side + 1, a + 1, a, a + side, a + side + 1]) index[corner++] = vertex;
      }
      tile++;
    }
    this.mesh.geometry.dispose();
    const geometry = this.mesh.geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }
}
