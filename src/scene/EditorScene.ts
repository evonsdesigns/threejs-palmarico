import * as THREE from "three";
import type { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { TerrainMesh } from "../map/TerrainMesh";
import { GRID_TILE_SIZE } from "../logic/grid";
import type { Brush, IslandDraft } from "../logic/custom-island";
import type { MineResource } from "../logic/game";
import { typingTarget } from "../hud/shortcuts";
import { createCamera } from "./camera";
import { createMapControls, SmoothZoom } from "./controls";
import { createOreOutcrops } from "./ore-outcrops";
import { createTreeGrove, scatterTrees } from "./palms";
import { SkySunController } from "./SkySunController";
import { WaterScene } from "./water";

export type EditorTool = Brush | { tool: "move" };
export const oreColors: Record<MineResource, number> = { gold: 0xf2c230, iron: 0xc2552d, bauxite: 0xe79a86 };

const ringSegments = 48;
/** Screen width the tool panel covers. */
const panelWidth = 260;

/** Draws the island being edited and works the brush on it. */
export class EditorScene {
  tool: EditorTool = { tool: "raise" };
  /** Brush radius in tiles. */
  radius = 8;
  /** 0–1. */
  strength = 0.5;

  private scene = new THREE.Scene();
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly camera = createCamera();
  private readonly controls: MapControls;
  private readonly smoothZoom: SmoothZoom;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly brushRing = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfff3c4, depthTest: false }));
  private readonly flag = createFlag();
  private water: WaterScene | null = null;
  private grove: THREE.Group | null = null;
  private stones: THREE.InstancedMesh | null = null;
  private veinRings: THREE.LineSegments | null = null;
  private terrain: IslandDraft["terrain"] | null = null;
  private revision = -1;
  private veins: unknown = null;
  /** The brush's place on the ground in tiles; it stays put while the pointer does. */
  private aim: { x: number; z: number } | null = null;
  private stroking = false;
  private readonly unsubscribe: () => void;

  constructor(container: HTMLElement, private readonly draft: IslandDraft) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(this.renderer.domElement);
    this.controls = createMapControls(this.camera, this.renderer);
    this.smoothZoom = new SmoothZoom(this.camera, this.controls, this.renderer.domElement);
    this.controls.minZoom = 0.05;
    // The left button and a single finger belong to the brush.
    this.controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
    this.brushRing.renderOrder = 2;
    this.brushRing.frustumCulled = false;
    this.setTool(this.tool);
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.stop);
    canvas.addEventListener("pointercancel", this.stop);
    canvas.addEventListener("pointerleave", () => { if (!this.stroking) this.aim = null; });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("resize", () => this.renderer.setSize(window.innerWidth, window.innerHeight));
    window.addEventListener("blur", this.stop);
    window.addEventListener("keydown", this.onKeyDown);
    this.unsubscribe = draft.subscribe(this.sync);
    this.sync();
    this.renderer.setAnimationLoop(this.render);
  }

  dispose() {
    this.unsubscribe();
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("keydown", this.onKeyDown);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }

  setTool(tool: EditorTool) {
    this.stop();
    this.tool = tool;
    this.controls.mouseButtons = { LEFT: tool.tool === "move" ? THREE.MOUSE.PAN : null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches.ONE = tool.tool === "move" ? THREE.TOUCH.PAN : null;
    this.renderer.domElement.style.cursor = tool.tool === "move" ? "grab" : "crosshair";
  }

  zoom(factor: number) {
    this.smoothZoom.by(factor);
  }

  rotate(angle: number) {
    const offset = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  /** Builds a fresh scene when another island is opened; otherwise redraws what the last change moved. */
  private sync = () => {
    const { terrain } = this.draft;
    const state = this.draft.getSnapshot();
    if (terrain !== this.terrain) this.open();
    this.flag.visible = state.start !== null;
    if (state.start) {
      const x = (state.start.tx + 0.5) * GRID_TILE_SIZE;
      const z = (state.start.tz + 0.5) * GRID_TILE_SIZE;
      this.flag.position.set(x, terrain.heightAt(x, z) ?? 0, z);
    }
    if (state.revision === this.revision) return;
    this.revision = state.revision;
    this.water!.refreshDepth();
    this.growTrees();
    this.showOre();
  };

  private open() {
    this.terrain = this.draft.terrain;
    const old = this.scene;
    this.scene = new THREE.Scene();
    old.remove(this.flag, this.brushRing);
    old.traverse((child) => {
      if (!(child instanceof THREE.Mesh || child instanceof THREE.LineSegments)) return;
      child.geometry.dispose();
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
    });
    this.grove = this.stones = this.veinRings = null;
    const sky = new SkySunController(this.scene);
    // A low sun picks out the relief.
    sky.setParameters(28, 150);
    sky.sunlight.intensity = 2.6;
    this.scene.add(new THREE.HemisphereLight(0xfff2d5, 0x4c6650, 1.1), this.flag, this.brushRing);
    this.scene.add(new TerrainMesh(this.terrain).mesh);
    this.water = new WaterScene(this.scene, (x, z) => this.terrain!.heightAt(x, z), this.terrain.worldSize, 8192);
    const edge = this.terrain.worldSize / 2;
    this.scene.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]].map(([x, z]) => new THREE.Vector3(x * edge, 0.3, z * edge))),
      new THREE.LineBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.45 }),
    ));
    // Show the whole map.
    this.camera.position.add(new THREE.Vector3().sub(this.controls.target));
    this.controls.target.set(0, 0, 0);
    const reach = this.terrain.worldSize * Math.SQRT1_2;
    const north = createNorthMark();
    north.position.set(0, 1, -edge * 1.06);
    north.scale.setScalar(edge * 0.09);
    this.scene.add(north);
    const free = 1 - Math.min(panelWidth, window.innerWidth / 2) / window.innerWidth;
    this.smoothZoom.stop();
    this.camera.zoom = Math.min(this.camera.top / (reach * 0.6), this.camera.right * free / reach);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    // Centre it in the space beside the tools.
    const shift = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(-this.camera.right * (1 - free) / this.camera.zoom);
    this.camera.position.add(shift);
    this.controls.target.add(shift);
    this.controls.update();
  }

  private discard(object: THREE.Object3D | null) {
    if (!object) return;
    this.scene.remove(object);
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh || child instanceof THREE.LineSegments)) return;
      if (child instanceof THREE.InstancedMesh) child.dispose();
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
  }

  private growTrees() {
    this.discard(this.grove);
    this.grove = createTreeGrove(scatterTrees(this.terrain!).map((tree) => tree.description)).group;
    this.scene.add(this.grove);
  }

  private showOre() {
    const { terrain } = this;
    this.veins = terrain!.veins;
    this.discard(this.stones);
    this.discard(this.veinRings);
    this.stones = createOreOutcrops(terrain!.veins, (x, z) => terrain!.heightAt(x, z), () => false);
    // The stones are easy to miss, so each vein is also ringed in its mineral's colour.
    const points: number[] = [];
    const colors: number[] = [];
    const color = new THREE.Color();
    for (const vein of terrain!.veins) {
      color.setHex(oreColors[vein.resource]);
      const ring = this.drape(vein.x, vein.z, vein.radius);
      ring.forEach((point, index) => {
        for (const { x, y, z } of [point, ring[(index + 1) % ring.length]]) {
          points.push(x, y, z);
          colors.push(color.r, color.g, color.b);
        }
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.veinRings = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
    this.veinRings.renderOrder = 1;
    this.scene.add(this.stones, this.veinRings);
  }

  /** A circle laid over the ground, or over the sea where there is none. */
  private drape(x: number, z: number, radius: number): THREE.Vector3[] {
    return Array.from({ length: ringSegments }, (_, index) => {
      const angle = index / ringSegments * Math.PI * 2;
      const px = (x + Math.cos(angle) * radius) * GRID_TILE_SIZE;
      const pz = (z + Math.sin(angle) * radius) * GRID_TILE_SIZE;
      return new THREE.Vector3(px, Math.max(0, this.terrain!.heightAt(px, pz) ?? 0) + 0.4, pz);
    });
  }

  private aimAt(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), this.camera);
    const { ray } = this.raycaster;
    // Zoomed far out, the near side of the view plane lies under the ground: start well above it.
    const origin = ray.origin.clone().addScaledVector(ray.direction, -(ray.origin.y - 120) / ray.direction.y);
    const distance = this.terrain!.raycast(origin, ray.direction, 600);
    let hit = distance === null ? null : origin.clone().addScaledVector(ray.direction, distance);
    // Over the sea the brush follows the surface the player sees, not the floor.
    if (!hit || hit.y < 0) hit = origin.clone().addScaledVector(ray.direction, -origin.y / ray.direction.y);
    const half = this.terrain!.worldSize / 2;
    this.aim = Math.abs(hit.x) <= half && Math.abs(hit.z) <= half ? { x: hit.x / GRID_TILE_SIZE, z: hit.z / GRID_TILE_SIZE } : null;
  }

  private onPointerDown = (event: PointerEvent) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (event.button !== 0 || !event.isPrimary || this.tool.tool === "move") { this.stop(); return; }
    this.aimAt(event);
    if (!this.aim) return;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.stroking = true;
    this.draft.begin(this.tool, this.aim.x, this.aim.z);
    // A click counts even if it ends before the next frame.
    this.draft.dab(this.aim.x, this.aim.z, this.radius, this.strength, 0.03);
  };

  private onPointerMove = (event: PointerEvent) => {
    if (event.isPrimary && this.tool.tool !== "move") this.aimAt(event);
  };

  private stop = () => {
    if (!this.stroking) return;
    this.stroking = false;
    this.draft.end();
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (typingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && (key === "z" || key === "y")) {
      event.preventDefault();
      if (key === "y" || event.shiftKey) this.draft.redo(); else this.draft.undo();
    } else if (event.metaKey || event.ctrlKey || event.altKey) return;
    else if (key === ",") this.rotate(Math.PI / 8);
    else if (key === ".") this.rotate(-Math.PI / 8);
    else if (key === "+" || key === "=") this.zoom(1.15);
    else if (key === "-") this.zoom(1 / 1.15);
  };

  private render = () => {
    const delta = Math.min(this.clock.getDelta(), 0.1);
    if (this.stroking && this.aim) {
      this.draft.dab(this.aim.x, this.aim.z, this.radius, this.strength, delta);
      if (this.terrain!.veins !== this.veins) this.showOre();
    }
    const point = this.tool.tool === "start" || !this.aim ? null : this.aim;
    this.brushRing.visible = point !== null && this.tool.tool !== "move";
    if (point && this.brushRing.visible) this.brushRing.geometry.setFromPoints(this.drape(point.x, point.z, this.radius));
    // The flag stays readable from far out.
    this.flag.scale.setScalar(Math.max(1, 0.7 / this.camera.zoom));
    this.water!.update(delta);
    this.smoothZoom.update(delta);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

function createFlag() {
  const flag = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 9, 8), new THREE.MeshStandardMaterial({ color: 0xf0e6cc }));
  pole.position.y = 4.5;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), new THREE.MeshBasicMaterial({ color: 0xd8342a, side: THREE.DoubleSide }));
  cloth.position.set(2, 7.6, 0);
  flag.add(pole, cloth);
  flag.visible = false;
  return flag;
}

function createNorthMark() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.font = "bold 52px Georgia, serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#fff3c4";
  context.fillText("N", 32, 34);
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
}
