/**
 * Graphics quality presets. They change only how the island is drawn (resolution,
 * shadows, smoke), never how often or how accurately the simulation runs.
 */
export const graphicsQualities = ["high", "balanced", "performance"] as const;
export type GraphicsQuality = typeof graphicsQualities[number];

export interface GraphicsSettings {
  /** Highest device pixel ratio to render at. */
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  smoke: boolean;
}

export const graphicsPresets: Record<GraphicsQuality, GraphicsSettings & { label: string }> = {
  high: { label: "High: sharp, soft shadows, smoke", maxPixelRatio: 2, shadows: true, shadowMapSize: 2048, smoke: true },
  balanced: { label: "Balanced: slightly softer image, lighter shadows", maxPixelRatio: 1.25, shadows: true, shadowMapSize: 1024, smoke: true },
  performance: { label: "Performance: no shadows or smoke, standard resolution", maxPixelRatio: 1, shadows: false, shadowMapSize: 512, smoke: false },
};

const storageKey = "palmarico-graphics";

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    const value = typeof localStorage === "undefined" ? null : localStorage.getItem(storageKey);
    return graphicsQualities.find((quality) => quality === value) ?? "high";
  } catch {
    return "high";
  }
}

export function saveGraphicsQuality(quality: GraphicsQuality) {
  localStorage.setItem(storageKey, quality);
}
