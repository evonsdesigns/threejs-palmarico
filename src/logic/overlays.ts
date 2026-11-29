import type { FarmCrop, GameSnapshot } from "./game";
import { policeCoverage } from "./crime";
import { neighborhoodAtPoint } from "./neighborhood";
import { cropTileScore, oreTileScore, type TileSample } from "./resources";

/**
 * Info overlays: each turns a spot on the island into a 0–1 score where 1 is good
 * (green) and 0 poor (red), so players can see where to build. Scales are Palmarico
 * estimates matched to the underlying effects.
 */
export const overlayIds = ["crime", "pollution", "beauty", "liberty", "police", "soil", "ore"] as const;
export type OverlayId = typeof overlayIds[number];

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export const overlayDetails: Record<OverlayId, { label: string; legend: string }> = {
  crime: { label: "Crime", legend: "Green is safe; red is where robberies are likely (crime from rowdy or crowded buildings, less nearby police)." },
  pollution: { label: "Pollution", legend: "Green is clean air; red is near mines, factories and power plants." },
  beauty: { label: "Beauty", legend: "Green is near fountains, statues and nature; red has nothing pleasant nearby." },
  liberty: { label: "Liberty", legend: "Green is free; red is watched by police, soldiers and prisons." },
  police: { label: "Police coverage", legend: "Green is where staffed police solve most robberies; red has no police nearby." },
  soil: { label: "Soil", legend: "How well each tile suits the farm crop selected in the build menu." },
  ore: { label: "Ore", legend: "Promise for mining: rocky high ground is best." },
};

type OverlayState = Pick<GameSnapshot, "placed" | "buildingOperation">;

export function overlayScore(id: OverlayId, state: OverlayState, x: number, z: number, tile: TileSample, crop: FarmCrop): number {
  switch (id) {
    case "soil": return cropTileScore(tile, crop);
    case "ore": return oreTileScore(tile);
    case "police": return clamp01(policeCoverage(state, x, z) / 0.6);
    default: {
      const area = neighborhoodAtPoint(state, x, z);
      if (id === "crime") return 1 - clamp01(area.crime / 15);
      if (id === "pollution") return 1 - clamp01(area.pollution / 10);
      if (id === "beauty") return clamp01(0.35 + area.beauty / 12);
      return 1 - clamp01(-area.liberty / 12);
    }
  }
}

/** Red → yellow → green for a 0–1 score, as an RGB hex number. */
export function overlayColor(score: number): number {
  const t = clamp01(score);
  const red = t < 0.5 ? 0xe0 : Math.round(0xe0 - (t - 0.5) * 2 * (0xe0 - 0x4f));
  const green = t < 0.5 ? Math.round(0x52 + t * 2 * (0xc5 - 0x52)) : Math.round(0xc5 - (t - 0.5) * 2 * (0xc5 - 0xc3));
  const blue = t < 0.5 ? Math.round(0x3f + t * 2 * (0x47 - 0x3f)) : Math.round(0x47 + (t - 0.5) * 2 * (0x5a - 0x47));
  return (red << 16) | (green << 8) | blue;
}
