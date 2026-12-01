import { test } from "node:test";
import assert from "node:assert/strict";
import { graphicsPresets, graphicsQualities, loadGraphicsQuality } from "../src/scene/graphics.ts";

test("presets step down resolution, shadows and smoke from high to performance", () => {
  assert.deepEqual([...graphicsQualities], ["high", "balanced", "performance"]);
  const [high, balanced, performance] = graphicsQualities.map((quality) => graphicsPresets[quality]);
  assert.ok(high.maxPixelRatio > balanced.maxPixelRatio && balanced.maxPixelRatio > performance.maxPixelRatio);
  assert.ok(high.shadowMapSize > balanced.shadowMapSize);
  assert.equal(performance.shadows, false);
  assert.equal(performance.smoke, false);
  assert.equal(high.shadows && high.smoke, true);
});

test("without saved storage the game draws at high quality", () => {
  assert.equal(loadGraphicsQuality(), "high");
});
