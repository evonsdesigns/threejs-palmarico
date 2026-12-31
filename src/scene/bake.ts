import * as THREE from "three";

/**
 * Models are put together from hundreds of small coloured boxes and solids. Baking joins all the
 * plain, unmoving ones into one mesh per kind of surface, with the colours in the vertices, so a
 * building costs a few draws rather than dozens. Whatever moves, glows, has a name or carries data
 * is left as it is.
 */
const baked = new Map<string, Map<string, THREE.BufferGeometry>>();

interface Part { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; color: THREE.Color }

function plain(material: THREE.Material | THREE.Material[]): material is THREE.MeshStandardMaterial {
  return !Array.isArray(material) && material.type === "MeshStandardMaterial"
    && !material.transparent && material.opacity === 1 && material.alphaTest === 0 && material.depthTest && material.depthWrite
    && !(material as THREE.MeshStandardMaterial).vertexColors && !material.polygonOffset && material.clippingPlanes === null
    && !Object.keys(material.userData).length && !Object.hasOwn(material, "onBeforeCompile")
    && (material as THREE.MeshStandardMaterial).emissive.getHex() === 0
    && (["normalMap", "bumpMap", "roughnessMap", "metalnessMap", "alphaMap", "aoMap", "emissiveMap", "envMap", "lightMap", "displacementMap"] as const)
      .every((map) => !(material as THREE.MeshStandardMaterial)[map]);
}

function join(parts: Part[], mapped: boolean): THREE.BufferGeometry {
  let vertices = 0;
  let corners = 0;
  for (const { geometry, matrices } of parts) {
    vertices += geometry.attributes.position.count * matrices.length;
    corners += (geometry.index ?? geometry.attributes.position).count * matrices.length;
  }
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const colors = new Float32Array(vertices * 3);
  const uvs = mapped ? new Float32Array(vertices * 2) : null;
  const index = new Uint32Array(corners);
  const point = new THREE.Vector3();
  const turn = new THREE.Matrix3();
  let vertex = 0;
  let corner = 0;
  for (const { geometry, matrices, color } of parts) {
    const { position, normal, uv } = geometry.attributes;
    for (const matrix of matrices) {
      turn.getNormalMatrix(matrix);
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(positions, (vertex + i) * 3);
        point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(normals, (vertex + i) * 3);
        color.toArray(colors, (vertex + i) * 3);
        if (uvs && uv) { uvs[(vertex + i) * 2] = uv.getX(i); uvs[(vertex + i) * 2 + 1] = uv.getY(i); }
      }
      const count = (geometry.index ?? position).count;
      // A mirrored part would come out inside out.
      const mirrored = matrix.determinant() < 0;
      for (let i = 0; i < count; i++) {
        const from = mirrored ? i - i % 3 + 2 - i % 3 : i;
        index[corner + i] = vertex + (geometry.index ? geometry.index.getX(from) : from);
      }
      vertex += position.count;
      corner += count;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (uvs) geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** Bakes a model in place. Models that always come out alike share their geometry under `key`. */
export function bake<T extends THREE.Object3D>(root: T, key?: string): T {
  const groups = new Map<string, { material: THREE.MeshStandardMaterial; parts: Part[] }>();
  const joined: THREE.Object3D[] = [];
  const visit = (object: THREE.Object3D, parent: THREE.Matrix4) => {
    for (const child of object.children) {
      if (!child.visible || child.name || Object.keys(child.userData).length) continue;
      child.updateMatrix();
      const matrix = parent.clone().multiply(child.matrix);
      if (child instanceof THREE.Mesh && !(child instanceof THREE.SkinnedMesh) && plain(child.material)
        && child.geometry.attributes.normal && !child.geometry.morphAttributes.position && !child.children.length
        && child.geometry.drawRange.count === Infinity && !(child instanceof THREE.InstancedMesh && child.instanceColor)) {
        const material: THREE.MeshStandardMaterial = child.material;
        const kind = [material.map?.uuid, material.side, material.shadowSide, material.roughness, material.metalness, material.flatShading,
          material.envMapIntensity, child.renderOrder].join("|");
        const matrices = child instanceof THREE.InstancedMesh ? Array.from({ length: child.count }, (_, index) => {
          const instance = new THREE.Matrix4();
          child.getMatrixAt(index, instance);
          return instance.premultiply(matrix);
        }) : [matrix];
        let group = groups.get(kind);
        if (!group) groups.set(kind, group = { material, parts: [] });
        group.parts.push({ geometry: child.geometry, matrices, color: material.color });
        joined.push(child);
      } else visit(child, matrix);
    }
  };
  visit(root, new THREE.Matrix4());
  if (joined.length <= groups.size) return root;
  for (const mesh of joined) mesh.removeFromParent();
  let shared = key === undefined ? null : baked.get(key);
  if (key !== undefined && !shared) baked.set(key, shared = new Map());
  // Textures differ in name from one run to the next but not within it, so kinds are safe keys.
  for (const [kind, { material, parts }] of groups) {
    let geometry = shared?.get(kind);
    if (!geometry) {
      geometry = join(parts, material.map !== null);
      shared?.set(kind, geometry);
    }
    const surface = material.clone();
    surface.color.set(0xffffff);
    surface.vertexColors = true;
    const mesh = new THREE.Mesh(geometry, surface);
    mesh.renderOrder = Number(kind.split("|").at(-1));
    // It sits where the model does and never moves within it.
    mesh.matrixAutoUpdate = false;
    if (shared) mesh.userData.sharedGeometry = true;
    root.add(mesh);
  }
  return root;
}
