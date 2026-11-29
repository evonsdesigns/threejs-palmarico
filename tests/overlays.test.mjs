import { test } from "node:test";
import assert from "node:assert/strict";
import { overlayColor, overlayIds, overlayScore } from "../src/logic/overlays.ts";

const grass = { type: "grass", height: 2 };
const area = (buildings, operation = buildings.map(() => 1)) => ({ placed: buildings.map((building, index) => ({ id: index + 1, ...building })), buildingOperation: operation });

test("overlays score spots from 0 (poor) to 1 (good) using the same effects as the simulation", () => {
  const empty = area([]);
  for (const id of overlayIds) {
    const score = overlayScore(id, empty, 0, 0, grass, "corn");
    assert.ok(score >= 0 && score <= 1, id);
  }
  assert.equal(overlayScore("crime", empty, 0, 0, grass, "corn"), 1);
  assert.ok(overlayScore("crime", area([{ type: "casino", x: 5, z: 0 }, { type: "tenement", x: 0, z: 5 }]), 0, 0, grass, "corn") < 1);
  assert.ok(overlayScore("pollution", area([{ type: "mine", x: 5, z: 0 }]), 0, 0, grass, "corn") < 1);
  assert.ok(overlayScore("beauty", area([{ type: "large-fountain", x: 5, z: 0 }]), 0, 0, grass, "corn") > overlayScore("beauty", empty, 0, 0, grass, "corn"));
  assert.ok(overlayScore("liberty", area([{ type: "police-station", x: 5, z: 0 }]), 0, 0, grass, "corn") < 1);
  assert.equal(overlayScore("police", area([{ type: "police-station", x: 0, z: 0 }]), 0, 0, grass, "corn"), 1);
  assert.ok(overlayScore("soil", empty, 0, 0, { type: "jungle", height: 2 }, "bananas") > overlayScore("soil", empty, 0, 0, { type: "sand", height: 2 }, "bananas"));
  assert.ok(overlayScore("ore", empty, 0, 0, { type: "rock", height: 10 }, "corn") > overlayScore("ore", empty, 0, 0, grass, "corn"));
});

test("overlay colors run red to yellow to green", () => {
  assert.equal(overlayColor(0), 0xe0523f);
  assert.equal(overlayColor(0.5), 0xe0c547);
  assert.equal(overlayColor(1), 0x4fc35a);
});
