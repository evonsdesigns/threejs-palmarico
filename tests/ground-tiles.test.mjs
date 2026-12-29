import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GroundTiles, groundTileLift } from "../src/scene/ground-tiles.ts";
import { Terrain } from "../src/logic/terrain.ts";

test("overlay squares follow hills instead of lying flat", () => {
  const terrain = Terrain.generate(1959, 256, { style: "mountainous" });
  const height = (x, z) => terrain.heightAt(x, z);
  const tiles = new GroundTiles(height, 0.4);
  let relief = 0;
  for (let tx = -90; tx < 90; tx += 2) for (let tz = -90; tz < 90; tz += 2) if (terrain.cornerHeight(tx, tz) > 1) tiles.add(tx, tz, 2, 0.24, 0x4fc35a);
  tiles.show();
  assert.ok(tiles.mesh.visible);
  const position = tiles.mesh.geometry.getAttribute("position");
  const index = tiles.mesh.geometry.getIndex();
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let buried = 0;
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, index.getX(i + k)));
    relief = Math.max(relief, Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y));
    // The middle of every triangle sits just above the ground, not only its corners.
    const middle = a.clone().add(b).add(c).divideScalar(3);
    const above = middle.y - Math.max(0.05, height(middle.x, middle.z));
    if (above < 0.02 || above > groundTileLift + 0.6) buried++;
  }
  assert.ok(relief > 2, "squares tilt with steep ground");
  assert.ok(buried / (index.count / 3) < 0.005, `${buried} of ${index.count / 3} triangles leave the ground`);
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  assert.ok(normal.y > 0, "facing up");
  tiles.hide();
  assert.equal(tiles.mesh.visible, false);
});
