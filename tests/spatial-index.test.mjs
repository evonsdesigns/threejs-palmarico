import { test } from "node:test";
import assert from "node:assert/strict";
import { SpatialIndex } from "../src/logic/spatial-index.ts";
import { walkSegmentClearOfBounds } from "../src/logic/grid.ts";

test("spatial candidates cover negative coordinates, cell edges and obstacles spanning multiple cells without duplicates", () => {
  const index = new SpatialIndex(8);
  const bounds = { minX: -16, maxX: 16, minZ: -8, maxZ: 8 };
  index.set(bounds, bounds);
  for (const [x, z] of [[-16, -8], [-0.01, 0], [0, 0], [16, 8]]) {
    assert.deepEqual([...index.query({ minX: x, maxX: x, minZ: z, maxZ: z })], [bounds]);
  }
  assert.equal(index.query({ minX: -32, maxX: 32, minZ: -32, maxZ: 32 }).size, 1);
});

test("moving, hiding and clearing indexed objects leave no stale occupants in old cells", () => {
  const index = new SpatialIndex(4);
  const first = { id: 1 };
  const second = { id: 2 };
  const origin = { minX: -1, maxX: -1, minZ: -1, maxZ: -1 };
  const far = { minX: 20, maxX: 20, minZ: 20, maxZ: 20 };
  index.set(first, origin);
  index.set(second, origin);
  assert.equal(index.query(origin).size, 2);
  index.set(first, far);
  assert.deepEqual([...index.query(origin)], [second]);
  assert.deepEqual([...index.query(far)], [first]);
  index.delete(second);
  assert.equal(index.query(origin).size, 0);
  index.clear();
  assert.equal(index.query(far).size, 0);
});

test("a local query avoids scanning the whole settlement and retains exact segment collision results", () => {
  const index = new SpatialIndex(16);
  const boxes = Array.from({ length: 1024 }, (_, i) => {
    const minX = (i % 32 - 16) * 24;
    const minZ = (Math.floor(i / 32) - 16) * 24;
    return { minX, maxX: minX + 8, minZ, maxZ: minZ + 10 };
  });
  for (const box of boxes) index.set(box, box);
  assert.ok(index.query({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }).size <= 4);
  for (let i = 0; i < 180; i++) {
    const start = { x: (i * 13 % 600) - 300, z: (i * 29 % 600) - 300 };
    const end = { x: start.x + (i % 3 ? 5 : 210), z: start.z - (i % 4 ? 3 : 200) };
    const radius = 0.6;
    const candidates = index.query({
      minX: Math.min(start.x, end.x) - radius, maxX: Math.max(start.x, end.x) + radius,
      minZ: Math.min(start.z, end.z) - radius, maxZ: Math.max(start.z, end.z) + radius,
    });
    assert.equal(walkSegmentClearOfBounds(start, end, radius, candidates), walkSegmentClearOfBounds(start, end, radius, boxes));
  }
});
