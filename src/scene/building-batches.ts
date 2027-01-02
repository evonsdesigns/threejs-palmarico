import * as THREE from "three";
import { crowdLayer } from "./crowd";
import { isWeathered } from "./grit";

interface Part { key: string; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; matrices: THREE.Matrix4[] }
interface Batch { mesh: THREE.InstancedMesh; parts: { matrix: THREE.Matrix4; model: number }[]; seen: number; all: number }
/** Out of reach, near enough to cast a shadow into the view, or in it. */
const away = 0, near = 1, seen = 2;

const shapes = new WeakMap<THREE.BufferGeometry, string>();

/** Tells shapes apart by what they are, since buildings of one type each make their own. */
function shapeOf(geometry: THREE.BufferGeometry): string {
  let shape = shapes.get(geometry);
  if (!shape) {
    let hash = 0;
    const mix = (values: ArrayLike<number>) => {
      for (let i = 0; i < values.length; i++) hash = Math.imul(hash ^ Math.round(values[i] * 4096), 16777619) + 1 | 0;
    };
    for (const name of Object.keys(geometry.attributes).sort()) mix(geometry.attributes[name].array);
    if (geometry.index) mix(geometry.index.array);
    shapes.set(geometry, shape = `${geometry.attributes.position.count}/${geometry.index?.count ?? 0}/${Object.keys(geometry.attributes).sort()}/${hash}`);
  }
  return shape;
}

/** What a part looks like, or null if it has to be drawn on its own. */
function lookOf(mesh: THREE.Mesh): string | null {
  const { material, geometry } = mesh;
  if (Array.isArray(material) || !(material instanceof THREE.MeshStandardMaterial) || material.type !== "MeshStandardMaterial"
    || mesh instanceof THREE.InstancedMesh && mesh.instanceColor || mesh instanceof THREE.SkinnedMesh || mesh.customDepthMaterial
    || material.transparent || material.alphaTest || material.clippingPlanes || Object.hasOwn(material, "onBeforeCompile") && !isWeathered(material)
    || material.normalMap || material.bumpMap || material.roughnessMap || material.metalnessMap || material.alphaMap || material.aoMap
    || material.emissiveMap || material.envMap || material.lightMap || material.displacementMap
    || geometry.morphAttributes.position || geometry.drawRange.count !== Infinity) return null;
  return [shapeOf(geometry), isWeathered(material), material.color.getHex(), material.map?.uuid, material.emissive.getHex(),
    material.userData.nightLight ? "lamp" : material.emissiveIntensity, material.roughness, material.metalness, material.side, material.shadowSide,
    material.flatShading, material.vertexColors, material.envMapIntensity, material.depthTest, material.depthWrite,
    material.polygonOffset && `${material.polygonOffsetFactor},${material.polygonOffsetUnits}`,
    mesh.castShadow, mesh.receiveShadow, mesh.renderOrder].join("|");
}

function placesOf(mesh: THREE.Mesh): THREE.Matrix4[] {
  return mesh instanceof THREE.InstancedMesh ? Array.from({ length: mesh.count }, (_, index) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index, matrix);
    return matrix.premultiply(mesh.matrixWorld);
  }) : [mesh.matrixWorld];
}

/**
 * Draws the like parts of all finished buildings together: a hundred shacks cost no more draws
 * than two. The buildings themselves stay in the scene, unseen, to be clicked and measured.
 */
export class BuildingBatches {
  private readonly scene: THREE.Scene;
  private readonly known = new WeakMap<THREE.Object3D, Part[]>();
  private batches: Batch[] = [];
  private models: THREE.Object3D[] = [];
  private spheres: THREE.Sphere[] = [];
  private places: number[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Has a building looked over again after something was added to it or taken off. */
  touch(model: THREE.Object3D) {
    this.known.delete(model);
  }

  /** Gathers the parts of the finished buildings anew. Call when any of them comes, goes or changes. */
  sync(models: readonly THREE.Object3D[]) {
    this.models = models.filter((model) => model.visible && !model.userData.underConstruction);
    const alike = new Map<string, { part: Part; model: number }[]>();
    this.models.forEach((model, index) => {
      for (const part of this.partsOf(model)) {
        const others = alike.get(part.key);
        if (others) others.push({ part, model: index });
        else alike.set(part.key, [{ part, model: index }]);
      }
    });
    for (const { mesh } of this.batches) { this.scene.remove(mesh); mesh.dispose(); }
    this.batches = [];
    for (const parts of alike.values()) {
      // A one-off is drawn as itself.
      for (const { part } of parts) part.mesh.layers.set(parts.length > 1 ? crowdLayer : 0);
      if (parts.length < 2) continue;
      const [{ part: { mesh: first } }] = parts;
      const places = parts.flatMap(({ part, model }) => part.matrices.map((matrix) => ({ matrix, model })));
      const mesh = new THREE.InstancedMesh(first.geometry, first.material, places.length);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.renderOrder = first.renderOrder;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => {};
      this.scene.add(mesh);
      const batch: Batch = { mesh, parts: places, seen: 0, all: 0 };
      // Those in view come first; the ones just outside it are drawn for their shadows only.
      mesh.onBeforeShadow = () => { mesh.count = batch.all; };
      mesh.onAfterShadow = () => { mesh.count = batch.seen; };
      this.batches.push(batch);
    }
    this.spheres = this.models.map((model) => new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere()));
    this.places = [];
  }

  /** Picks out the buildings a camera sees, and those within `reach` of the middle of the view, whose shadows may fall into it. */
  update(camera: THREE.Camera, center: { x: number; z: number }, reach: number) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let changed = this.places.length !== this.models.length;
    this.spheres.forEach((sphere, index) => {
      const place = this.frustum.intersectsSphere(sphere) ? seen
        : Math.hypot(sphere.center.x - center.x, sphere.center.z - center.z) < reach + sphere.radius ? near : away;
      if (this.places[index] !== place) { this.places[index] = place; changed = true; }
    });
    if (!changed) return;
    for (const batch of this.batches) {
      const { mesh, parts } = batch;
      let count = 0;
      for (const { matrix, model } of parts) if (this.places[model] === seen) mesh.setMatrixAt(count++, matrix);
      batch.seen = count;
      if (mesh.castShadow) for (const { matrix, model } of parts) if (this.places[model] === near) mesh.setMatrixAt(count++, matrix);
      batch.all = count;
      mesh.count = batch.seen;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private partsOf(model: THREE.Object3D): Part[] {
    let parts = this.known.get(model);
    if (parts) return parts;
    const found: Part[] = [];
    // A finished building stands still, so the scene need not go over it every frame.
    model.updateMatrixWorld(true);
    model.matrixWorldAutoUpdate = false;
    const visit = (object: THREE.Object3D) => {
      if (!object.visible) return;
      if (object instanceof THREE.Mesh) {
        const key = lookOf(object);
        if (key) found.push({ key, mesh: object, matrices: placesOf(object) });
      }
      object.children.forEach(visit);
    };
    visit(model);
    this.known.set(model, parts = found);
    return parts;
  }
}
