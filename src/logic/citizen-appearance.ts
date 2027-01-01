import type { BuildingType } from "./game";

export const citizenSkins = [0x6f4936, 0xa86d4d, 0xd49d70];
export const citizenShirts = [0xd6c285, 0x7197a0, 0xe4ddca, 0xa7644f, 0x818e71];
export const citizenWorkShirts: Partial<Record<BuildingType, number>> = {
  clinic: 0xefe9d6, hospital: 0xefe9d6,
  church: 0x292a30, cathedral: 0x292a30,
  "police-station": 0x315e86, prison: 0x315e86,
  bank: 0x596677, "diplomatic-ministry": 0x596677, "immigration-office": 0x596677,
  airport: 0x596677, newspaper: 0x596677, "radio-station": 0x596677, "tv-station": 0x596677,
  "high-school": 0x596677, college: 0x596677,
};

/** Everyday trousers and shoes; trades below have their own. */
export const plainTrousers = 0x4d463a;
export const teamsterCap = 0x8f2f2a;
/** Soldiers' cloth goes by its base color, and is printed with blotches of the others. */
export const camouflage = 0x66724a;
export const camouflageBlotches = [0x3c4a2e, 0x9a8b60, 0x2c2a20];

/** What a trade wears beyond its shirt color. Farmers and teamsters dress nothing alike. */
interface Outfit { shirt: number; dress?: number; trousers: number; barefoot?: boolean; hat?: boolean; cap?: number }
const soldier: Outfit = { shirt: camouflage, trousers: camouflage, cap: camouflage };
const outfits: Partial<Record<BuildingType, Outfit>> = {
  // Wide straw hats and bare feet: a faded blue work shirt with rolled brown trousers, or a blue cotton dress.
  farm: { shirt: 0x7d9fd0, dress: 0x6f93b8, trousers: 0x7d5f34, barefoot: true, hat: true },
  // Billed cap, khaki shirt and blue jeans, for men and women alike.
  "teamsters-office": { shirt: 0xcdb783, trousers: 0x566a9c, cap: teamsterCap },
  palace: soldier, "guard-station": soldier, armory: soldier, "army-base": soldier,
};
/** Every color clothing can be, so street models can share materials. */
export const outfitColors = Object.values(outfits).flatMap((outfit) => [outfit.shirt, outfit.dress ?? outfit.shirt, outfit.trousers]);

export function citizenAppearance(citizenId: number, profession?: BuildingType) {
  const index = citizenId - 1;
  const skirt = index % 3 === 1;
  const outfit = profession === undefined ? undefined : outfits[profession];
  return {
    skin: citizenSkins[index % citizenSkins.length],
    shirt: (skirt ? outfit?.dress : undefined) ?? outfit?.shirt ?? (profession === undefined ? undefined : citizenWorkShirts[profession]) ?? citizenShirts[index % citizenShirts.length],
    /** A woman's figure; `wearsSkirt` is whether today's clothes show it. */
    skirt,
    wearsSkirt: skirt && outfit?.cap === undefined,
    trousers: outfit?.trousers ?? plainTrousers,
    barefoot: outfit?.barefoot ?? false,
    hat: outfit?.hat ?? false,
    /** The cap's color, or null without one. */
    cap: outfit?.cap ?? null,
  };
}
