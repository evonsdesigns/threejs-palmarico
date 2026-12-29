import { buildingFootprint, buildings, placementConflict, starterBuildings, starterDock, starterOffices, type BuildingType, type MineResource, type PlacedBuilding } from "./game";
import { footprintAt, footprintCenter, GRID_TILE_SIZE, rotatedTiles, type Rotation } from "./grid";
import { islandSizeOf } from "./setup";
import { nullable, numberValue, objectValue, stringValue, invalidSave } from "./save-validation";
import { DRY_HEIGHT, parseTerrainSave, smoothstep, Terrain, terrainTypes, type CornerBounds, type TerrainSave, type TerrainType } from "./terrain";
import type { OreVein } from "./ore-veins";
import { tradeWind } from "./climate";

/** An island drawn in the editor: its land and ore, the wind, and where the founders settle. */
export interface CustomIsland {
  id: string;
  name: string;
  savedAt: string;
  terrain: TerrainSave;
  /** Bearing the wind blows toward, in radians. */
  wind: number;
  /** Tile the palace is built near; null lets the game choose. */
  start: { tx: number; tz: number } | null;
}

export const maxNameLength = 60;

export function parseCustomIsland(value: unknown): CustomIsland {
  const island = objectValue({
    id: stringValue, name: stringValue, savedAt: stringValue, terrain: parseTerrainSave as (value: unknown, path: string) => TerrainSave,
    wind: numberValue(-10, 10), start: nullable(objectValue({ tx: numberValue(-256, 256, true), tz: numberValue(-256, 256, true) })),
  })(value, "island");
  if (!island.id) invalidSave("island.id", "expected an identity");
  if (!island.name.trim() || island.name.length > maxNameLength) invalidSave("island.name", `expected a name of at most ${maxNameLength} characters`);
  if (!islandSizeOf(island.terrain.size)) invalidSave("island.terrain.size", "unsupported island size");
  const half = island.terrain.size / 2;
  if (island.start && (Math.abs(island.start.tx + 0.5) > half || Math.abs(island.start.tz + 0.5) > half)) invalidSave("island.start", "outside the island");
  return island;
}

export function terrainOf(island: CustomIsland): Terrain {
  const terrain = new Terrain(island.terrain.size);
  terrain.restoreSave(island.terrain);
  return terrain;
}

/** Sea floor of an empty map, matching the open sea round generated islands. */
const seaFloor = -5;
const lowest = -6.5;
const highest = 60;
/** World units a second a full-strength brush moves the ground. */
const sculptRate = 16;
/** Ground passes quickly through sea level, so drawn coasts drop off like natural ones and docks fit on them. */
const coastRush = (height: number) => height > -3 && height < 1.2 ? 3 : 1;
const undoLimit = 40;
const maxVeins = 300;

export function openSea(size: number): Terrain {
  const terrain = new Terrain(size);
  terrain.heights.fill(seaFloor);
  return terrain;
}

export const sculptTools = ["raise", "lower", "smooth", "level"] as const;
export type SculptTool = typeof sculptTools[number];
export type GroundType = Exclude<TerrainType, "water">;
export type Brush =
  | { tool: SculptTool }
  | { tool: "ground"; ground: GroundType }
  | { tool: "ore"; ore: MineResource | "none" }
  | { tool: "start" };

/** The ground nature gives a tile by its shape; painted ground lasts until this changes. */
function landform(terrain: Terrain, tx: number, tz: number): GroundType | "water" {
  const corners = terrain.tileCorners(tx, tz);
  if (corners[0] + corners[1] + corners[2] + corners[3] < 0) return "water";
  const low = Math.min(...corners);
  if (low < DRY_HEIGHT + 0.9) return "sand";
  return Math.max(...corners) - low > 2.4 ? "rock" : "grass";
}

interface Snapshot { heights: Float32Array; types: Uint8Array; veins: OreVein[]; start: CustomIsland["start"] }

export interface DraftState {
  /** Rises whenever a finished change, undo or redo alters the land. */
  revision: number;
  name: string;
  wind: number;
  start: CustomIsland["start"];
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
}

/** The island on the editor's table. Points and radii are in tiles. */
export class IslandDraft {
  terrain: Terrain;
  private id: string | null = null;
  private name = "New island";
  private wind = tradeWind;
  private start: CustomIsland["start"] = null;
  private revision = 0;
  private dirty = false;
  private readonly past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private stroke: { before: Snapshot; brush: Brush; level: number; last: { x: number; z: number }; changed: boolean } | null = null;
  private readonly listeners = new Set<() => void>();
  private state: DraftState;

  constructor(terrain: Terrain = openSea(256)) {
    this.terrain = terrain;
    this.state = this.describe();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = () => this.state;

  private describe(): DraftState {
    return { revision: this.revision, name: this.name, wind: this.wind, start: this.start, canUndo: this.past.length > 0, canRedo: this.future.length > 0, dirty: this.dirty };
  }

  private publish() {
    this.state = this.describe();
    this.listeners.forEach((listener) => listener());
  }

  /** Puts another island on the table. */
  replace(terrain: Terrain, details: { id?: string; name?: string; wind?: number; start?: CustomIsland["start"]; dirty?: boolean } = {}) {
    this.terrain = terrain;
    this.id = details.id ?? null;
    this.name = details.name ?? "New island";
    this.wind = details.wind ?? tradeWind;
    this.start = details.start ?? null;
    this.dirty = details.dirty ?? false;
    this.past.length = 0;
    this.future = [];
    this.stroke = null;
    this.revision++;
    this.publish();
  }

  /** The island as it would be saved; the first call gives it its identity. */
  createIsland(): CustomIsland {
    this.id ??= newIslandId();
    const { size, heights, types, veins } = this.terrain.createSave();
    return {
      id: this.id, name: this.name.trim() || "New island", savedAt: new Date().toISOString(), wind: this.wind, start: this.start,
      // Trees and buildings are not part of a drawn island, so nothing is locked.
      terrain: { size, heights: heights.map((height) => Math.round(height * 100) / 100), types, locked: heights.map(() => 0), veins },
    };
  }

  markSaved() { this.dirty = false; this.publish(); }
  setName(name: string) { this.name = name.slice(0, maxNameLength); this.dirty = true; this.publish(); }
  setWind(wind: number) { this.wind = wind; this.dirty = true; this.publish(); }

  private capture(): Snapshot {
    return { heights: this.terrain.heights.slice(), types: this.terrain.types.slice(), veins: this.terrain.veins.map((vein) => ({ ...vein })), start: this.start };
  }

  private apply(snapshot: Snapshot) {
    this.terrain.heights.set(snapshot.heights);
    this.terrain.types.set(snapshot.types);
    this.terrain.veins = snapshot.veins;
    this.start = snapshot.start;
    this.terrain.touch();
    this.dirty = true;
    this.revision++;
    this.publish();
  }

  undo() {
    const snapshot = this.stroke ? undefined : this.past.pop();
    if (!snapshot) return;
    this.future.push(this.capture());
    this.apply(snapshot);
  }

  redo() {
    const snapshot = this.stroke ? undefined : this.future.pop();
    if (!snapshot) return;
    this.past.push(this.capture());
    this.apply(snapshot);
  }

  private commit(before: Snapshot) {
    // Ground that sank takes its ore and the founders' landing with it.
    this.terrain.veins = this.terrain.veins.filter((vein) => this.dry(Math.floor(vein.x), Math.floor(vein.z)));
    if (this.start && !this.dry(this.start.tx, this.start.tz)) this.start = null;
    this.past.push(before);
    if (this.past.length > undoLimit) this.past.shift();
    this.future = [];
    this.dirty = true;
    this.revision++;
    this.publish();
  }

  private dry(tx: number, tz: number) {
    return this.terrain.containsTile(tx, tz) && Math.min(...this.terrain.tileCorners(tx, tz)) >= DRY_HEIGHT;
  }

  /** Scatters ore over the whole island in place of what is there. */
  scatterOre(seed: number) {
    const before = this.capture();
    this.terrain.scatterVeins(seed);
    this.commit(before);
  }

  begin(brush: Brush, x: number, z: number) {
    this.end();
    this.stroke = { before: this.capture(), brush, level: this.terrain.heightAt(x * GRID_TILE_SIZE, z * GRID_TILE_SIZE) ?? 0, last: { x, z }, changed: false };
  }

  /** Works the ground under the brush for `seconds`; `strength` is 0–1. */
  dab(x: number, z: number, radius: number, strength: number, seconds: number) {
    const stroke = this.stroke;
    if (!stroke) return;
    const { brush, last } = stroke;
    // Fast strokes leave no gaps.
    const steps = brush.tool === "ground" || (brush.tool === "ore" && brush.ore === "none") ? Math.max(1, Math.ceil(Math.hypot(x - last.x, z - last.z) / Math.max(0.5, radius / 2))) : 1;
    for (let step = 1; step <= steps; step++) {
      const px = last.x + (x - last.x) * step / steps;
      const pz = last.z + (z - last.z) * step / steps;
      if (brush.tool === "ground") stroke.changed = this.paint(px, pz, radius, brush.ground) || stroke.changed;
      else if (brush.tool === "ore") stroke.changed = this.placeOre(px, pz, radius, brush.ore) || stroke.changed;
      else if (brush.tool === "start") stroke.changed = this.placeStart(px, pz) || stroke.changed;
      else stroke.changed = this.sculpt(brush.tool, px, pz, radius, strength, seconds, stroke.level) || stroke.changed;
    }
    stroke.last = { x, z };
  }

  end() {
    const stroke = this.stroke;
    this.stroke = null;
    if (stroke?.changed) this.commit(stroke.before);
  }

  private bounds(x: number, z: number, radius: number): CornerBounds {
    const { half } = this.terrain;
    const clamp = (value: number) => Math.max(-half, Math.min(half, value));
    return { minX: clamp(Math.floor(x - radius)), maxX: clamp(Math.ceil(x + radius)), minZ: clamp(Math.floor(z - radius)), maxZ: clamp(Math.ceil(z + radius)) };
  }

  private sculpt(tool: SculptTool, x: number, z: number, radius: number, strength: number, seconds: number, level: number): boolean {
    const { terrain } = this;
    const { half, heights } = terrain;
    const area = this.bounds(x, z, radius);
    // Tiles that share a moved corner, one further out on the low side.
    const tiles = { minX: Math.max(-half, area.minX - 1), maxX: Math.min(half, area.maxX + 1), minZ: Math.max(-half, area.minZ - 1), maxZ: Math.min(half, area.maxZ + 1) };
    const forms: (GroundType | "water")[] = [];
    for (let tz = tiles.minZ; tz < tiles.maxZ; tz++) for (let tx = tiles.minX; tx < tiles.maxX; tx++) forms.push(landform(terrain, tx, tz));
    const reach = sculptRate * strength * seconds;
    const moved: [number, number][] = [];
    for (let cz = area.minZ; cz <= area.maxZ; cz++) {
      for (let cx = area.minX; cx <= area.maxX; cx++) {
        const distance = Math.hypot(cx - x, cz - z) / radius;
        if (distance >= 1) continue;
        const index = terrain.cornerIndex(cx, cz);
        const here = heights[index];
        let next: number;
        if (tool === "raise") next = here + reach * coastRush(here) * smoothstep(1, 0, distance);
        else if (tool === "lower") next = here - reach * coastRush(here) * smoothstep(1, 0, distance);
        else if (tool === "level") {
          const most = reach * smoothstep(1, 0.6, distance);
          next = here + Math.max(-most, Math.min(most, level - here));
        } else {
          let sum = 0;
          let count = 0;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            if (Math.abs(cx + dx) > half || Math.abs(cz + dz) > half) continue;
            sum += terrain.cornerHeight(cx + dx, cz + dz);
            count++;
          }
          next = here + (sum / count - here) * Math.min(1, strength * seconds * 14) * smoothstep(1, 0.3, distance);
        }
        next = Math.max(lowest, Math.min(highest, next));
        if (Math.abs(next - here) > 1e-4) moved.push([index, next]);
      }
    }
    if (!moved.length) return false;
    for (const [index, height] of moved) heights[index] = height;
    let tile = 0;
    for (let tz = tiles.minZ; tz < tiles.maxZ; tz++) for (let tx = tiles.minX; tx < tiles.maxX; tx++) {
      const form = landform(terrain, tx, tz);
      if (form !== forms[tile++]) terrain.setTileType(tx, tz, form);
    }
    terrain.touch(tiles);
    return true;
  }

  private paint(x: number, z: number, radius: number, ground: GroundType): boolean {
    const { terrain } = this;
    const area = this.bounds(x, z, radius);
    const value = terrainTypes.indexOf(ground);
    let changed = false;
    for (let tz = area.minZ; tz < area.maxZ; tz++) {
      for (let tx = area.minX; tx < area.maxX; tx++) {
        const index = terrain.tileIndex(tx, tz);
        if (terrain.types[index] === value || terrain.types[index] === 0) continue;
        if (Math.hypot(tx + 0.5 - x, tz + 0.5 - z) > Math.max(radius, 0.75)) continue;
        terrain.types[index] = value;
        changed = true;
      }
    }
    if (changed) terrain.touch(area);
    return changed;
  }

  private placeOre(x: number, z: number, radius: number, ore: MineResource | "none"): boolean {
    const { terrain } = this;
    if (ore === "none") {
      const kept = terrain.veins.filter((vein) => Math.hypot(vein.x - x, vein.z - z) > radius + vein.radius);
      if (kept.length === terrain.veins.length) return false;
      terrain.veins = kept;
      return true;
    }
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    const reach = Math.max(1.5, Math.min(8, radius));
    if (!this.dry(tx, tz) || terrain.veins.length >= maxVeins) return false;
    // Dragging lays veins side by side rather than on top of one another.
    if (terrain.veins.some((vein) => Math.hypot(vein.x - tx - 0.5, vein.z - tz - 0.5) < vein.radius + reach)) return false;
    terrain.veins = [...terrain.veins, { x: tx + 0.5, z: tz + 0.5, radius: reach, resource: ore, richness: 0.9 }];
    return true;
  }

  private placeStart(x: number, z: number): boolean {
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    if (!this.dry(tx, tz) || (this.start?.tx === tx && this.start.tz === tz)) return false;
    this.start = { tx, tz };
    this.publish();
    return true;
  }
}

export function newIslandId(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 6).toString(36)}`;
}

/** The dry tile nearest the middle of all land: where the founders look first when no start is set. */
export function landAnchor(terrain: Terrain): { x: number; z: number } | null {
  const dry: { x: number; z: number }[] = [];
  for (let tz = -terrain.half; tz < terrain.half; tz += 2) {
    for (let tx = -terrain.half; tx < terrain.half; tx += 2) {
      const type = terrain.tileType(tx, tz);
      if (type && type !== "water" && type !== "sand" && type !== "rock") dry.push({ x: tx, z: tz });
    }
  }
  if (!dry.length) return null;
  const cx = dry.reduce((sum, tile) => sum + tile.x, 0) / dry.length;
  const cz = dry.reduce((sum, tile) => sum + tile.z, 0) / dry.length;
  return dry.reduce((best, tile) => Math.hypot(tile.x - cx, tile.z - cz) < Math.hypot(best.x - cx, best.z - cz) ? tile : best);
}

/** Tiles of sea joined to the edge of the map, by tile index. */
function openWater(terrain: Terrain): Uint8Array {
  const sea = new Uint8Array(terrain.size ** 2);
  const queue: [number, number][] = [];
  const visit = (tx: number, tz: number) => {
    if (!terrain.containsTile(tx, tz)) return;
    const index = terrain.tileIndex(tx, tz);
    if (sea[index] || terrain.tileType(tx, tz) !== "water") return;
    sea[index] = 1;
    queue.push([tx, tz]);
  };
  for (let i = -terrain.half; i < terrain.half; i++) { visit(i, -terrain.half); visit(i, terrain.half - 1); visit(-terrain.half, i); visit(terrain.half - 1, i); }
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [tx, tz] = next;
    visit(tx + 1, tz); visit(tx - 1, tz); visit(tx, tz + 1); visit(tx, tz - 1);
  }
  return sea;
}

/** Why founders could not settle here, or null. Follows the search the game makes for its first buildings. */
export function foundingProblem(terrain: Terrain, start: CustomIsland["start"], farms = 4): string | null {
  const anchor = start ? { x: start.tx, z: start.tz } : landAnchor(terrain);
  if (!anchor) return "There is no land to settle.";
  const placed: PlacedBuilding[] = [];
  const add = (type: BuildingType, x: number, z: number, reach: number, rotation: Rotation = 0): PlacedBuilding | null => {
    const definition = buildings.find((item) => item.id === type)!;
    for (let ring = 0; ring <= reach; ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dz = -ring; dz <= ring; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const footprint = footprintAt((x + dx) * GRID_TILE_SIZE, (z + dz) * GRID_TILE_SIZE, ...rotatedTiles(definition.tiles, rotation));
          if (terrain.evaluate(footprint, rotation, !!definition.coastal).error || placementConflict(type, footprint, placed)) continue;
          const building = { type, ...footprintCenter(footprint), rotation };
          placed.push(building);
          return building;
        }
      }
    }
    return null;
  };
  const shores = ([[1, 0, 1], [0, 1, 0], [-1, 0, 3], [0, -1, 2]] as const).flatMap(([dx, dz, rotation]) => {
    let { x, z } = anchor;
    while (terrain.containsTile(x, z) && terrain.cornerHeight(x, z) >= 0) { x += dx; z += dz; }
    return terrain.containsTile(x, z) ? [{ x, z, rotation, dx, dz, steps: Math.abs(x - anchor.x) + Math.abs(z - anchor.z) }] : [];
  }).sort((a, b) => a.steps - b.steps);
  let town = anchor;
  let harbour: PlacedBuilding | null = null;
  for (const shore of shores) {
    harbour = add(starterDock, shore.x, shore.z, 16, shore.rotation);
    if (!harbour) continue;
    if (!start) town = { x: Math.round(harbour.x / GRID_TILE_SIZE) - shore.dx * 12, z: Math.round(harbour.z / GRID_TILE_SIZE) - shore.dz * 12 };
    break;
  }
  if (!harbour) return "No shore near the start suits a dock: it needs dry land that drops into the sea.";
  const sea = openWater(terrain);
  const pad = buildingFootprint(harbour);
  let reachesSea = false;
  for (let tz = pad.minZ - 1; tz <= pad.minZ + pad.sizeZ; tz++) for (let tx = pad.minX - 1; tx <= pad.minX + pad.sizeX; tx++) {
    if (terrain.containsTile(tx, tz) && sea[terrain.tileIndex(tx, tz)]) reachesSea = true;
  }
  if (!reachesSea) return "The nearest shore is on a lake that ships cannot reach.";
  for (const type of [...starterBuildings, ...Array.from({ length: farms - 1 }, () => "farm" as const), ...starterOffices]) {
    if (!add(type, town.x, town.z, 48)) return "There is too little level ground near the start for the first buildings.";
  }
  return null;
}
