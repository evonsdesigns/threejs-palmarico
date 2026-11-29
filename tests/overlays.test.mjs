import { test } from "node:test";
import assert from "node:assert/strict";
import { overlayColor, overlayIds, overlayScore } from "../src/logic/overlays.ts";

const grass = { type: "grass", height: 2 };
const area = (buildings, operation = buildings.map(() => 1)) => ({ placed: buildings.map((building, index) => ({ id: index + 1, ...building })), buildingOperation: operation });

test("overlays score spots from 0 (poor) to 1 (good) using the same effects as the simulation", () => {
  const empty = area([]);
  for (const id of overlayIds) {
    const score = overlayScore(id, empty, 0, 0, grass, "corn");
    if (id === "profit") assert.equal(score, null, "profit is only drawn under buildings");
    else assert.ok(score >= 0 && score <= 1, id);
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

test("service, job and profit overlays read operating services, nearby jobs and building finances", () => {
  const market = { type: "market", x: 0, z: 0 };
  const staffed = area([market, { type: "clinic", x: 10, z: 0 }]);
  assert.ok(overlayScore("services", staffed, 0, 0, grass, "corn") > overlayScore("services", staffed, 400, 0, grass, "corn"));
  assert.ok(overlayScore("services", area([market], [1]), 0, 0, grass, "corn") > overlayScore("services", area([market], [0]), 0, 0, grass, "corn"), "unstaffed services do not count");
  const tenements = area([{ type: "tenement", x: 0, z: 0 }]);
  const factory = area([{ type: "cigar-factory", x: 0, z: 0 }]);
  assert.ok(overlayScore("jobs", factory, 0, 0, grass, "corn") > overlayScore("jobs", tenements, 0, 0, grass, "corn"));
  assert.equal(overlayScore("jobs", area([]), 0, 0, grass, "corn"), 0.5);
  const farm = { ...area([{ type: "farm", x: 0, z: 0 }]) };
  const earning = overlayScore("profit", { ...farm, buildingIncome: [1000], buildingPayroll: [0] }, 0, 0, grass, "corn");
  const losing = overlayScore("profit", { ...farm, buildingIncome: [0], buildingPayroll: [200] }, 0, 0, grass, "corn");
  assert.ok(earning > 0.5 && losing < 0.5);
  assert.equal(overlayScore("profit", { ...farm, buildingIncome: [1000], buildingPayroll: [0] }, 500, 0, grass, "corn"), null);
});
