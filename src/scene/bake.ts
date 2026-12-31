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

function flat(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): Float32Array {
  const values = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) for (let part = 0; part < size; part++) values[i * size + part] = attribute.getComponent(i, part);
  return values;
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
  const turn = new THREE.Matrix3();
  let vertex = 0;
  let corner = 0;
  for (const { geometry, matrices, color } of parts) {
    const { position, normal, uv } = geometry.attributes;
    const points = flat(position, 3);
    const directions = flat(normal, 3);
    const spots = uvs && uv ? flat(uv, 2) : null;
    const { r, g, b } = color;
    for (const matrix of matrices) {
      turn.getNormalMatrix(matrix);
      // Fields and buildings come to a hundred thousand corners, so this is written out in full.
      const m = matrix.elements;
      const n = turn.elements;
      for (let i = 0; i < position.count; i++) {
        const from = i * 3;
        const to = (vertex + i) * 3;
        const x = points[from], y = points[from + 1], z = points[from + 2];
        positions[to] = m[0] * x + m[4] * y + m[8] * z + m[12];
        positions[to + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        positions[to + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        const nx = directions[from], ny = directions[from + 1], nz = directions[from + 2];
        const tx = n[0] * nx + n[3] * ny + n[6] * nz;
        const ty = n[1] * nx + n[4] * ny + n[7] * nz;
        const tz = n[2] * nx + n[5] * ny + n[8] * nz;
        const length = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        normals[to] = tx / length;
        normals[to + 1] = ty / length;
        normals[to + 2] = tz / length;
        colors[to] = r;
        colors[to + 1] = g;
        colors[to + 2] = b;
      }
      if (uvs && spots) uvs.set(spots, vertex * 2);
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
