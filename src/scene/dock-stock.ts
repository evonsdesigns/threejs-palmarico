import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import { commodityLabels, type Commodity, type Stock } from "../logic/inventory";
import { createCartLoad } from "./cart-loads";

/**
 * Goods waiting for export, stacked on each Dock's loading yards: one crate a load, three
 * high, grouped by good. Every crate is labelled, and the front stack of each good has its
 * top crate open with the goods showing.
 */
export const crateSize = 1.1;
const spacing = 1.22;
export const stackHeight = 3;
/** Top of the yard decking in the dock model. */
export const yardHeight = 0.42;

/** Stack positions in the dock's own frame: the yard right of the pier, then the one to its left; front rows first. */
export const yardSpots: { x: number; z: number }[] = [
  ...grid(5.95, 5, -1.15, 5),
  ...grid(-2.35, 3, -1.15, 5),
];
function grid(x0: number, columns: number, z0: number, rows: number) {
  return Array.from({ length: rows * columns }, (_, i) => ({ x: x0 + (i % columns) * spacing, z: z0 - Math.floor(i / columns) * spacing }));
}

export interface StackPlan { good: Commodity; crates: number; open: boolean; x: number; z: number }

/**
 * Which stacks stand where for a stock of goods, biggest piles first. `toward` is the way to
 * the viewer in the dock's frame: open crates go on the near side, where nothing hides them.
 */
export function planStacks(stock: Stock, toward: { x: number; z: number } = { x: 0, z: 1 }): StackPlan[] {
  const piles = (Object.entries(stock) as [Commodity, number][])
    // A part load still fills a crate once there is a fair amount in it.
    .map(([good, loads]) => ({ good, crates: loads >= 0.25 ? Math.max(1, Math.round(loads)) : 0 }))
    .filter((pile) => pile.crates > 0)
    .sort((a, b) => b.crates - a.crates || a.good.localeCompare(b.good));
  const stacks: StackPlan[] = [];
  // Every good's front stack goes along the front rows, where it can be seen; the rest fill in behind.
  for (const pile of piles) stacks.push({ good: pile.good, crates: Math.min(stackHeight, pile.crates), open: true, x: 0, z: 0 });
  for (const pile of piles) {
    for (let left = pile.crates - stackHeight; left > 0; left -= stackHeight) stacks.push({ good: pile.good, crates: Math.min(stackHeight, left), open: false, x: 0, z: 0 });
  }
  // Fill one yard before the other, keeping the ground nearest the pier's foot; then stand the
  // stacks in those spots nearest first, so the open ones face the viewer and the tall ones back them.
  const used = yardSpots.slice(0, stacks.length);
  const near = (spot: { x: number; z: number }) => spot.x * toward.x + spot.z * toward.z;
  const spots = [...used].sort((a, b) => near(b) - near(a) || a.x - b.x || a.z - b.z);
  return stacks.slice(0, spots.length).map((stack, i) => ({ ...stack, ...spots[i] }));
}

/** A freighter calling at a dock and how much of its cargo is aboard, 0 until it ties up to 1 as it casts off. */
export interface Caller { ship: number; loaded: number }

/**
 * What stands on a dock: its stock, plus what each freighter still to load has already
 * bought. Sales are booked at the month's turn, before the ship that collects them is in.
 */
export class DockLedger {
  private stock: Stock | null = null;
  private readonly bought = new Map<number, Stock>();

  /** What a ship has bought here, as booked. */
  boughtBy(ship: number): Stock {
    return this.bought.get(ship) ?? {};
  }

  /** `callers` are the ships yet to finish loading, latest last. */
  standing(stock: Stock, callers: readonly Caller[]): Stock {
    const latest = callers[callers.length - 1];
    if (this.stock && this.stock !== stock && latest) {
      for (const good of Object.keys(this.stock) as Commodity[]) {
        const sold = this.stock[good]! - (stock[good] ?? 0);
        if (sold <= 1e-6) continue;
        const cargo = this.bought.get(latest.ship) ?? {};
        this.bought.set(latest.ship, { ...cargo, [good]: (cargo[good] ?? 0) + sold });
      }
    }
    this.stock = stock;
    const loading = new Map(callers.map((caller) => [caller.ship, caller.loaded]));
    const result: Stock = { ...stock };
    for (const [ship, cargo] of this.bought) {
      const loaded = loading.get(ship);
      if (loaded === undefined) { this.bought.delete(ship); continue; }
      for (const good of Object.keys(cargo) as Commodity[]) result[good] = (result[good] ?? 0) + cargo[good]! * (1 - loaded);
    }
    return result;
  }
}

const box = new THREE.BoxGeometry(crateSize, crateSize, crateSize);
const board = new THREE.BoxGeometry(1, 1, 1);
const darkWood = new THREE.MeshStandardMaterial({ color: 0x6d4e2e, roughness: 0.95 });
const lid = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
const sides = new Map<Commodity, THREE.MeshStandardMaterial>();

/** Planked crate side with a pasted label naming the good; without `good`, a plain lid. */
function crateTexture(good: Commodity | null): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return null;
  let seed = 77;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5; i++) {
    const tone = 150 + random() * 26;
    context.fillStyle = `rgb(${tone + 18},${tone - 22},${tone - 72})`;
    context.fillRect(0, i * 51.2, 256, 51.2);
    context.fillStyle = "rgba(50,30,12,.75)";
    context.fillRect(0, i * 51.2, 256, 3);
    for (let grain = 0; grain < 12; grain++) {
      context.fillStyle = `rgba(70,42,18,${0.08 + random() * 0.14})`;
      context.fillRect(random() * 200, i * 51.2 + 4 + random() * 44, 30 + random() * 120, 1.5);
    }
  }
  // Corner posts, or battens across a lid.
  for (const x of [0, 230]) {
    context.fillStyle = "#8a6134";
    context.fillRect(x, 0, 26, 256);
    context.fillStyle = "rgba(40,24,8,.6)";
    context.fillRect(x === 0 ? 26 : 228, 0, 2, 256);
    context.fillStyle = "#3a2a1a";
    for (let y = 24; y < 256; y += 51) context.fillRect(x + 10, y, 6, 6);
  }
  if (good) {
    context.fillStyle = "rgba(40,24,8,.4)";
    context.fillRect(35, 81, 190, 100);
    context.fillStyle = "#f3e6c4";
    context.fillRect(33, 77, 190, 100);
    context.strokeStyle = "#8c3b30";
    context.lineWidth = 5;
    context.strokeRect(41, 85, 174, 84);
    context.fillStyle = "#2b211a";
    context.textAlign = "center";
    context.textBaseline = "middle";
    // Long names go on two lines, and every name fills the label as far as it can.
    const lines = commodityLabels[good].toUpperCase().split(" ");
    let size = lines.length > 1 ? 40 : 62;
    const fit = () => { context.font = `bold ${size}px Georgia, serif`; return Math.max(...lines.map((line) => context.measureText(line).width)); };
    while (fit() > 158 && size > 16) size -= 2;
    lines.forEach((line, i) => context.fillText(line, 128, 128 + (i - (lines.length - 1) / 2) * size));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function sideMaterial(good: Commodity) {
  let material = sides.get(good);
  if (!material) {
    const map = crateTexture(good);
    sides.set(good, material = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xa97f4e, map, roughness: 0.9 }));
  }
  return material;
}

/** The open crate: four labelled sides a little lower than a closed one, with the goods heaped inside. */
function openCrate(good: Commodity) {
  const crate = new THREE.Group();
  crate.name = "open-crate";
  crate.userData.good = good;
  const height = crateSize * 0.72;
  const panel = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(board, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    crate.add(mesh);
  };
  const half = crateSize / 2;
  for (const side of [-1, 1]) {
    panel(crateSize, height, 0.07, 0, height / 2, side * (half - 0.035), sideMaterial(good));
    panel(0.07, height, crateSize - 0.14, side * (half - 0.035), height / 2, 0, sideMaterial(good));
  }
  panel(crateSize - 0.1, 0.05, crateSize - 0.1, 0, height * 0.45, 0, darkWood);
  const goods = createCartLoad(good);
  goods.position.y = height * 0.48;
  goods.scale.setScalar(0.92);
  crate.add(goods);
  return crate;
}

/** One closed, labelled crate standing on y = 0. */
export function createCrate(good: Commodity): THREE.Object3D {
  if (!lid.map) lid.map = crateTexture(null);
  if (!lid.map) lid.color.setHex(0xa97f4e);
  const side = sideMaterial(good);
  const crate = new THREE.Group();
  const mesh = new THREE.Mesh(box, [side, side, lid, lid, side, side]);
  mesh.position.y = crateSize / 2;
  mesh.castShadow = true;
  crate.add(mesh);
  return crate;
}

/** The crates for one stock of goods, in the dock's own frame. */
export function buildCrates(stock: Stock, toward?: { x: number; z: number }): THREE.Group {
  const group = new THREE.Group();
  if (!lid.map) lid.map = crateTexture(null);
  if (!lid.map) lid.color.setHex(0xa97f4e);
  const closed = new Map<Commodity, THREE.Matrix4[]>();
  const place = new THREE.Object3D();
  planStacks(stock, toward).forEach((stack, spot) => {
    // Set down by hand, so never quite square.
    const nudge = (salt: number) => Math.abs(Math.sin((spot + 1) * 12.9898 + salt * 78.233) * 43758.5453) % 1 - 0.5;
    const solid = stack.crates - (stack.open ? 1 : 0);
    for (let level = 0; level < solid; level++) {
      place.position.set(stack.x + nudge(level) * 0.07, yardHeight + (level + 0.5) * crateSize, stack.z + nudge(level + 5) * 0.07);
      place.rotation.y = nudge(level + 9) * 0.12;
      place.updateMatrix();
      if (!closed.has(stack.good)) closed.set(stack.good, []);
      closed.get(stack.good)!.push(place.matrix.clone());
    }
    if (stack.open) {
      const crate = openCrate(stack.good);
      crate.position.set(stack.x, yardHeight + solid * crateSize, stack.z);
      crate.rotation.y = nudge(3) * 0.12;
      group.add(crate);
    }
  });
  for (const [good, matrices] of closed) {
    const side = sideMaterial(good);
    const mesh = new THREE.InstancedMesh(box, [side, side, lid, lid, side, side], matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.name = `crates-${good}`;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Keeps every Dock's crates in step with its stock. */
export class DockStock {
  private readonly docks = new Map<number, { group: THREE.Group; key: string; ledger: DockLedger }>();
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** `modelAt` gives a placed building's model and `view` the horizontal way to the camera. Returns whether anything changed (for the shadow map). */
  update(state: Pick<GameSnapshot, "placed" | "inventories">, modelAt: (index: number) => THREE.Object3D | undefined, callersAt: (dockId: number) => Caller[], view: { x: number; z: number } = { x: 0, z: 1 }): boolean {
    let changed = false;
    const present = new Set<number>();
    state.placed.forEach((building, index) => {
      if (building.type !== "dock" || building.underConstruction || building.demolishing) return;
      const model = modelAt(index);
      if (!model) return;
      present.add(building.id);
      const stock = state.inventories[building.id] ?? {};
      let dock = this.docks.get(building.id);
      if (!dock) this.docks.set(building.id, dock = { group: new THREE.Group(), key: "", ledger: new DockLedger() });
      const shown = dock.ledger.standing(stock, callersAt(building.id));
      // The view turned into the dock's frame, to the nearest eighth so small camera moves change nothing.
      const angle = Math.round((Math.atan2(view.x, view.z) - model.rotation.y) / (Math.PI / 4)) * Math.PI / 4;
      const toward = { x: Math.sin(angle), z: Math.cos(angle) };
      const key = `${Math.round(angle / (Math.PI / 4)) & 7}:` + planStacks(shown).map((stack) => `${stack.good}${stack.crates}`).join() + `@${model.position.toArray()},${model.rotation.y}`;
      if (key === dock.key) return;
      dock.key = key;
      changed = true;
      this.discard(dock.group);
      dock.group = buildCrates(shown, toward);
      dock.group.position.copy(model.position);
      dock.group.rotation.copy(model.rotation);
      this.scene.add(dock.group);
    });
    for (const [id, dock] of this.docks) if (!present.has(id)) { this.discard(dock.group); this.docks.delete(id); changed = true; }
    return changed;
  }

  /** The good with most of it still to go aboard a ship at this dock, or null when nothing is left. */
  cargoFor(dockId: number, ship: number, loaded: number): Commodity | null {
    const cargo = Object.entries(this.docks.get(dockId)?.ledger.boughtBy(ship) ?? {}) as [Commodity, number][];
    const [good, loads] = cargo.sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return good && loads * (1 - loaded) > 0.05 ? good : null;
  }

  /** Forgets everything, for a newly loaded island. */
  clear() {
    for (const dock of this.docks.values()) this.discard(dock.group);
    this.docks.clear();
  }

  private discard(group: THREE.Group) {
    this.scene.remove(group);
    // Geometry and materials are shared; only the instance buffers belong to the group.
    group.traverse((child) => { if (child instanceof THREE.InstancedMesh) child.dispose(); });
  }
}
