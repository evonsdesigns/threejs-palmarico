import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageRings, serviceReach } from "../src/logic/overlays.ts";
import { neighborhoodRadius, policingRadius } from "../src/logic/neighborhood.ts";

test("service buildings show easy reach and where reach ends", () => {
  const clinic = coverageRings("clinic");
  assert.deepEqual(clinic.map((ring) => ring.radius), [serviceReach.full, serviceReach.none]);
  assert.equal(clinic[1].dashed, true);
  assert.ok(coverageRings("church").length >= 2);
});

test("police, power and polluters show their own reach; plain homes show nothing", () => {
  assert.ok(coverageRings("police-station").some((ring) => ring.radius === policingRadius && ring.tone === "good"));
  assert.ok(coverageRings("electric-power-plant").some((ring) => ring.label === "Power supply"));
  assert.ok(coverageRings("cigar-factory").some((ring) => ring.radius === neighborhoodRadius && ring.tone === "bad"));
  assert.ok(coverageRings("tenement").some((ring) => ring.label === "Crime nearby"));
  assert.deepEqual(coverageRings("house"), []);
});
