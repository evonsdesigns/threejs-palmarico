import type { BuildingType } from "./game";

export const citizenSkins = [0x6f4936, 0xa86d4d, 0xd49d70];
export const citizenShirts = [0xd6c285, 0x7197a0, 0xe4ddca, 0xa7644f, 0x818e71];
export const citizenWorkShirts: Partial<Record<BuildingType, number>> = {
  clinic: 0xefe9d6, hospital: 0xefe9d6,
  church: 0x292a30, cathedral: 0x292a30,
  "police-station": 0x315e86, prison: 0x315e86,
  "guard-station": 0x536844, armory: 0x536844, "army-base": 0x536844,
  bank: 0x596677, "diplomatic-ministry": 0x596677, "immigration-office": 0x596677,
  airport: 0x596677, newspaper: 0x596677, "radio-station": 0x596677, "tv-station": 0x596677,
  "high-school": 0x596677, college: 0x596677,
};

export function citizenAppearance(citizenId: number, profession?: BuildingType) {
  const index = citizenId - 1;
  return {
    skin: citizenSkins[index % citizenSkins.length],
    shirt: (profession === undefined ? undefined : citizenWorkShirts[profession]) ?? citizenShirts[index % citizenShirts.length],
    skirt: index % 3 === 1,
    hat: profession === "farm",
  };
}
