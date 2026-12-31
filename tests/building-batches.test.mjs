import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { BuildingBatches } from "../src/scene/building-batches.ts";
import { crowdLayer } from "../src/scene/crowd.ts";

const cabin = (x, color = 0xaa8866) => {
  const model = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial({ color }));
  wall.castShadow = true;
  model.add(wall);
  model.position.x = x;
  return model;
};
const setUp = (models) => {
  const scene = new THREE.Scene();
  scene.add(...models);
  const batches = new BuildingBatches(scene);
  batches.sync(models);
  const camera = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 100);
  camera.position.z = 50;
  const drawn = () => scene.children.filter((child) => child instanceof THREE.InstancedMesh);
  return { scene, batches, camera, drawn };
};

test("like buildings are drawn together, those out of view only for their shadows", () => {
  const { batches, camera, drawn } = setUp([cabin(0), cabin(10), cabin(40), cabin(500), cabin(5, 0x112233)]);
  batches.update(camera, { x: 0, z: 0 }, 60);
  const [mesh, ...others] = drawn();
  assert.equal(others.length, 0);
  assert.equal(mesh.count, 2);
  mesh.onBeforeShadow();
  assert.equal(mesh.count, 3);
  mesh.onAfterShadow();
  assert.equal(mesh.count, 2);
});

test("batched buildings can still be clicked, and one of a kind is drawn as itself", () => {
  const twins = [cabin(0), cabin(10)];
  const { batches } = setUp(twins);
  const ray = new THREE.Raycaster(new THREE.Vector3(10, 0, 50), new THREE.Vector3(0, 0, -1));
  ray.layers.enable(crowdLayer);
  assert.equal(ray.intersectObjects(twins, true)[0].object.parent, twins[1]);
  batches.sync([twins[0]]);
  assert.ok(twins[0].children[0].layers.isEnabled(0));
});

test("lit windows, several to a mesh, are batched where they stand, and additions show once a building is touched", () => {
  const inn = (x) => {
    const model = new THREE.Group();
    const panes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 2);
    panes.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0));
    panes.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 0));
    model.add(panes);
    model.position.x = x;
    return model;
  };
  const inns = [inn(0), inn(10)];
  const { batches, camera, drawn } = setUp(inns);
  batches.update(camera, { x: 0, z: 0 }, 60);
  const matrix = new THREE.Matrix4();
  const places = Array.from({ length: drawn()[0].count }, (_, index) => { drawn()[0].getMatrixAt(index, matrix); return matrix.elements[12]; });
  assert.deepEqual(places, [1, 2, 11, 12]);
  for (const model of inns) { model.add(cabin(0).children[0]); batches.touch(model); }
  batches.sync(inns);
  assert.equal(drawn().length, 2);
});
