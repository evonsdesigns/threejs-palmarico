import { createNoise, DRY_HEIGHT, smoothstep, Terrain, terrainTypes, type TerrainType } from "./terrain";

/**
 * San Juan harbour, traced from an aerial view: the islet of Old San Juan with El Morro at its
 * western tip and La Puntilla hooking into the bay, Puerta de Tierra running east to Isla Grande,
 * Condado and its lagoon, Isla de Cabras and Palo Seco across the harbour mouth, and Cataño and the
 * port along the south shore. The coast is stylised, not surveyed.
 *
 * Points are pixels of the traced view (2000 wide, y down = south). The view looks across the
 * harbour at an angle, so north–south distances are stretched back when turned into tiles.
 */
type Point = readonly [number, number];
type Outline = readonly Point[];

const VIEW = { width: 2000, top: 250, bottom: 1473 };
/** Tiles across: the largest standard island, so the islet has room for a city. */
export const sanJuanSize = 320;

/** Tile position (fractional) of a point in the traced view. */
const toTile = (x: number, y: number) => ({
  x: (x / VIEW.width - 0.5) * sanJuanSize,
  z: ((y - VIEW.top) / (VIEW.bottom - VIEW.top) - 0.5) * sanJuanSize,
});

/** The tile at a point in the traced view. */
export function sanJuanTile(x: number, y: number) {
  const tile = toTile(x, y);
  return { tx: Math.round(tile.x), tz: Math.round(tile.z) };
}

const islet: Outline = [
  // Atlantic shore, west to east: El Morro, La Perla, San Cristóbal, Escambrón.
  [537, 360], [552, 355], [580, 359], [600, 367], [640, 383], [680, 394], [720, 400], [760, 403], [800, 407], [840, 414], [880, 420],
  [905, 423], [940, 416], [980, 417], [1000, 427], [1040, 432], [1080, 431], [1110, 436], [1150, 452], [1190, 464], [1230, 468],
  [1270, 466], [1310, 460], [1350, 458], [1380, 450], [1410, 443], [1440, 436], [1470, 440], [1505, 448], [1518, 459], [1498, 466],
  [1486, 478], [1500, 492], [1530, 499], [1552, 489], [1568, 500], [1580, 518], [1592, 533], [1570, 541], [1548, 548],
  // Down to the bridges, then the harbour side back west: the marina, the piers, La Puntilla.
  [1540, 566], [1548, 600], [1518, 600], [1510, 584], [1480, 580], [1430, 574], [1380, 566], [1340, 560], [1310, 555], [1250, 555],
  [1180, 556], [1130, 555], [1100, 547], [1098, 528], [1088, 540], [1060, 532], [1076, 502], [1056, 498], [1042, 525], [1017, 517],
  [1030, 491], [1012, 492], [1000, 514], [960, 512], [900, 508], [850, 510], [820, 519], [796, 527], [788, 545], [786, 565],
  [790, 590], [776, 604], [756, 606], [744, 597], [730, 585], [715, 572], [708, 555], [704, 535], [694, 519],
  // The city wall above the bay, north to El Morro.
  [676, 505], [668, 490], [667, 477], [650, 470], [625, 467], [607, 463], [604, 450], [590, 438], [560, 433], [552, 420], [544, 404], [538, 384],
];

/** Isla Grande, Miramar, Santurce and the Condado strip round its lagoon, running off the east edge. */
const santurce: Outline = [
  [1040, 592], [1085, 589], [1130, 592], [1160, 601], [1250, 600], [1330, 606], [1400, 616], [1460, 624], [1500, 628], [1515, 615], [1520, 590],
  [1546, 590], [1553, 612], [1600, 622], [1650, 636], [1700, 648], [1740, 658], [1780, 685], [1810, 698], [1838, 700], [1832, 680],
  [1815, 650], [1800, 632], [1760, 611], [1720, 597], [1680, 589], [1630, 586], [1613, 576], [1624, 562], [1602, 544], [1640, 549],
  [1690, 560], [1720, 571], [1760, 585], [1800, 600], [1840, 612], [1880, 625], [1930, 635], [2060, 648], [2060, 1230],
  // The mouth of the Puerto Nuevo river, then west along the bay to Isla Grande.
  [1960, 1130], [1900, 1092], [1850, 1075], [1820, 1050], [1790, 1030], [1740, 1007], [1713, 995], [1722, 984], [1750, 987], [1775, 1000],
  [1766, 975], [1740, 940], [1700, 900], [1660, 870], [1610, 838], [1560, 826], [1530, 826], [1505, 816], [1498, 845], [1470, 860],
  [1420, 865], [1390, 859], [1360, 836], [1320, 811], [1280, 781], [1240, 762], [1215, 771], [1195, 770], [1165, 762], [1130, 740],
  [1090, 711], [1060, 700], [1040, 681], [1028, 656], [1030, 630], [1036, 610],
];

/** Isla de Cabras on its causeway, Palo Seco, Cataño and the port, running off the west, south and east edges. */
const southShore: Outline = [
  [178, 300], [215, 311], [236, 331], [262, 341], [300, 349], [326, 358], [306, 366], [296, 382], [287, 402], [280, 440], [272, 462], [250, 470],
  [215, 488], [192, 500], [186, 520], [197, 536], [190, 552], [196, 576], [207, 600], [236, 620], [262, 645], [300, 679], [356, 697],
  [345, 708], [349, 728], [372, 743], [398, 751], [422, 770], [442, 782], [430, 801], [405, 821], [360, 841], [314, 858], [332, 882],
  [370, 925], [420, 955], [470, 972], [520, 982], [560, 988], [600, 1000], [650, 1003], [700, 998], [750, 988], [788, 962], [800, 946],
  [850, 930], [880, 918], [910, 914], [940, 927], [966, 929], [966, 955], [945, 966], [915, 963], [878, 970], [836, 992], [846, 1002],
  [888, 984], [922, 976], [931, 1000], [930, 1030], [941, 1060], [970, 1085], [995, 1102], [998, 1150], [1003, 1200], [1005, 1260],
  [1010, 1310], [1011, 1345], [1030, 1355], [1064, 1360], [1068, 1318], [1090, 1318], [1088, 1362], [1115, 1372], [1150, 1350],
  [1230, 1300], [1320, 1248], [1400, 1195], [1480, 1145], [1560, 1092], [1620, 1060], [1660, 1044], [1690, 1030], [1722, 1030],
  [1770, 1047], [1800, 1062], [1835, 1088], [1880, 1112], [1930, 1142], [1980, 1188], [2060, 1270], [2060, 1540], [-60, 1540], [-60, 640],
  [0, 590], [28, 555], [60, 530], [100, 511], [150, 497], [200, 478], [236, 461], [247, 440], [241, 400], [236, 362], [230, 336], [205, 321],
];

/** The road bridge over the river mouth, drawn as land so the two shores can be walked between. */
const riverCrossing: Outline = [[1786, 1010], [1826, 1022], [1812, 1092], [1772, 1078]];
/** Skerries off Escambrón and inside the bay. */
const rocks: Outline[] = [[[1350, 392], [1386, 396], [1398, 408], [1358, 408]], [[386, 713], [406, 720], [416, 732], [396, 741]]];

const lagoons: Outline[] = [
  // Behind the Palo Seco sandbar.
  [[186, 641], [212, 643], [240, 662], [254, 686], [268, 703], [300, 706], [322, 712], [328, 736], [352, 762], [394, 770], [412, 781], [392, 797],
    [350, 815], [304, 846], [282, 838], [262, 812], [236, 804], [212, 790], [195, 765], [181, 735], [176, 700], [177, 662]],
  // The lake inland of Cataño.
  [[494, 1207], [506, 1225], [500, 1250], [512, 1280], [500, 1305], [495, 1340], [506, 1380], [490, 1400], [440, 1410], [410, 1420], [380, 1405],
    [369, 1380], [355, 1350], [360, 1320], [375, 1290], [410, 1260], [430, 1246], [447, 1245], [452, 1225], [478, 1207]],
];
/** The creek that cuts Palo Seco's point off, as a line. */
const creek: Outline = [[-40, 668], [20, 625], [60, 580], [110, 547], [150, 537], [215, 541]];

/** Mangrove, marsh and wooded ground. */
const woods: Outline[] = [
  [[-60, 880], [90, 835], [185, 800], [235, 890], [330, 1000], [440, 1022], [350, 1055], [335, 1110], [230, 1165], [160, 1090], [-60, 1080]],
  [[60, 1175], [170, 1180], [350, 1165], [440, 1185], [590, 1185], [640, 1285], [760, 1330], [910, 1355], [640, 1395], [420, 1450], [230, 1420], [190, 1310]],
  [[330, 735], [445, 775], [440, 805], [310, 860], [350, 810], [400, 780]],
  [[815, 1005], [930, 985], [1000, 1105], [990, 1145], [880, 1135]],
  [[1360, 815], [1420, 800], [1470, 850], [1400, 870]],
  [[1615, 835], [1700, 850], [1800, 930], [1830, 1010], [1760, 1010], [1690, 905]],
  [[1670, 1025], [1790, 1050], [1770, 1090], [1710, 1090]],
  [[1790, 1085], [2060, 1200], [2060, 1540], [1700, 1540], [1580, 1470], [1580, 1330], [1680, 1310]],
];
/** Hard standing: the port terminals, the airfield and the docks. */
const yards: Outline[] = [
  [[1655, 1050], [1735, 1100], [1560, 1300], [1440, 1420], [1200, 1473], [1120, 1385], [1320, 1255]],
  [[1050, 640], [1470, 622], [1480, 645], [1080, 680]],
  [[1120, 535], [1250, 530], [1250, 552], [1125, 552]],
  [[930, 1160], [998, 1160], [1005, 1340], [960, 1300]],
];

/** Height above the plain: { x, y } in the view, `rise` in world units, flat within `flat` tiles and gone by `reach`. */
const hills = [
  { x: 583, y: 392, rise: 6, flat: 5, reach: 17 }, // El Morro's headland
  { x: 938, y: 436, rise: 7, flat: 3.5, reach: 16 }, // San Cristóbal's hill
  { x: 1452, y: 456, rise: 3, flat: 4, reach: 13 }, // Escambrón
  { x: 1590, y: 730, rise: 4, flat: 8, reach: 30 }, // Miramar
  { x: 890, y: 1068, rise: 8, flat: 2, reach: 17 }, // the green hill at Cataño's point
  { x: 1840, y: 1160, rise: 8, flat: 3, reach: 20 }, // the mounds beside the river
  { x: 1900, y: 1340, rise: 11, flat: 5, reach: 28 },
  { x: 262, y: 365, rise: 2.5, flat: 2, reach: 9 }, // Isla de Cabras
];
/** The old city stands on a ridge along the Atlantic cliffs and slopes down to the harbour. */
const ridge: Outline = [[570, 385], [640, 408], [720, 424], [800, 430], [880, 441], [960, 440], [1060, 452], [1130, 463]];
const ridgeRise = 6.5;

type Shape = { x: Float64Array; z: Float64Array };
const inTiles = (outline: Outline): Shape => {
  const points = outline.map(([x, y]) => toTile(x, y));
  return { x: Float64Array.from(points, (point) => point.x), z: Float64Array.from(points, (point) => point.z) };
};

function segmentDistance(shape: Shape, i: number, j: number, px: number, pz: number) {
  const dx = shape.x[j] - shape.x[i];
  const dz = shape.z[j] - shape.z[i];
  const t = Math.max(0, Math.min(1, ((px - shape.x[i]) * dx + (pz - shape.z[i]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - shape.x[i] - dx * t, pz - shape.z[i] - dz * t);
}

/** Tiles inside (positive) or outside (negative) a closed outline. */
function depthInside(shape: Shape, px: number, pz: number) {
  let inside = false;
  let nearest = Infinity;
  for (let i = 0, j = shape.x.length - 1; i < shape.x.length; j = i++) {
    if ((shape.z[i] > pz) !== (shape.z[j] > pz) && px < (shape.x[j] - shape.x[i]) * (pz - shape.z[i]) / (shape.z[j] - shape.z[i]) + shape.x[i]) inside = !inside;
    nearest = Math.min(nearest, segmentDistance(shape, i, j, px, pz));
  }
  return inside ? nearest : -nearest;
}

function lineDistance(shape: Shape, px: number, pz: number) {
  let nearest = Infinity;
  for (let i = 1; i < shape.x.length; i++) nearest = Math.min(nearest, segmentDistance(shape, i - 1, i, px, pz));
  return nearest;
}

export function createSanJuan(seed = 1521): Terrain {
  const terrain = new Terrain(sanJuanSize);
  const noise = createNoise(seed);
  const land = [islet, santurce, southShore, riverCrossing, ...rocks].map(inTiles);
  const water = lagoons.map(inTiles);
  const stream = inTiles(creek);
  const spine = inTiles(ridge);
  const peaks = hills.map((hill) => ({ ...hill, ...toTile(hill.x, hill.y) }));
  for (let cz = -terrain.half; cz <= terrain.half; cz++) {
    for (let cx = -terrain.half; cx <= terrain.half; cx++) {
      // A slight wobble keeps the traced coast from looking ruled.
      const px = cx + noise(cx * 0.16 + 4.1, cz * 0.16, 2) * 0.9;
      const pz = cz + noise(cx * 0.16 - 7.7, cz * 0.16 + 2.9, 2) * 0.9;
      let shore = -Infinity;
      for (const shape of land) shore = Math.max(shore, depthInside(shape, px, pz));
      for (const shape of water) shore = Math.min(shore, -depthInside(shape, px, pz));
      shore = Math.min(shore, lineDistance(stream, px, pz) - 1.3);
      let height: number;
      if (shore <= 0) {
        // Shelving seabed: shallow by the shore, deeper out in the ocean than in the bay.
        height = Math.max(cz < -110 ? -6.5 : -5, shore * 1.15);
      } else {
        const plain = Math.min(2.1, shore * 1.05) + noise(cx * 0.05, cz * 0.05, 2) * 0.35 * smoothstep(2, 7, shore);
        let relief = ridgeRise * smoothstep(17, 3, lineDistance(spine, cx, cz));
        for (const peak of peaks) relief += peak.rise * smoothstep(peak.reach, peak.flat, Math.hypot(cx - peak.x, cz - peak.z));
        // High ground meets the sea in cliffs a couple of tiles wide.
        height = plain + relief * smoothstep(0.2, 2.6, shore);
      }
      terrain.heights[terrain.cornerIndex(cx, cz)] = height;
    }
  }
  const wooded = woods.map(inTiles);
  const paved = yards.map(inTiles);
  for (let tz = -terrain.half; tz < terrain.half; tz++) {
    for (let tx = -terrain.half; tx < terrain.half; tx++) {
      const corners = terrain.tileCorners(tx, tz);
      const low = Math.min(...corners);
      const high = Math.max(...corners);
      const average = corners.reduce((sum, height) => sum + height, 0) / 4;
      const fuzz = noise(tx * 0.12 - 2.1, tz * 0.12 + 6.4, 2) * 5;
      const within = (shapes: Shape[]) => shapes.some((shape) => depthInside(shape, tx + 0.5, tz + 0.5) > fuzz);
      let type: TerrainType = "grass";
      if (average < 0) type = "water";
      else if (high - low > 2.4) type = "rock";
      else if (low < DRY_HEIGHT + 0.7) type = "sand";
      else if (within(wooded)) type = "jungle";
      else if (within(paved) || noise(tx * 0.14 + 5.1, tz * 0.14 + 8.3) > 0.42) type = "dirt";
      terrain.types[terrain.tileIndex(tx, tz)] = terrainTypes.indexOf(type);
    }
  }
  return terrain;
}
