export type Point = readonly [number, number];
export const MAP_EDGE = 240;
export const ORIGINAL_MAP_EDGE = 168;
export const RIVER_HALF_WIDTH = 1.6;
export const DEFAULT_SEED = 20261216;
const LAST_SEED_KEY = 'mossbrook-last-map';

function parseSeed(value: string | null): number | undefined {
  if (!value || !/^\d{1,10}$/.test(value)) return;
  const seed = Number(value);
  return seed >= 0 && seed <= 0xffffffff ? seed : undefined;
}

export function randomSeed() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
}

function currentSeed(): number {
  if (typeof window === 'undefined') return DEFAULT_SEED;
  const fromURL = parseSeed(new URLSearchParams(location.search).get('seed'));
  if (fromURL !== undefined) return fromURL;
  try {
    const saved = parseSeed(localStorage.getItem(LAST_SEED_KEY));
    if (saved !== undefined) return saved;
  } catch { /* Storage is optional. */ }
  return randomSeed();
}

export const WORLD_SEED = currentSeed();
let randomState = WORLD_SEED;
function random() {
  randomState = (randomState + 0x6d2b79f5) >>> 0;
  let t = randomState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const offset = (radius: number) => (random() * 2 - 1) * radius;
const point = (x: number, z: number, rx = 0.9, rz = 0.8): Point => [x + offset(rx), z + offset(rz)];

export const BRIDGE_Z = 3 + offset(1.4);
export const RIVER_PATH: readonly Point[] = [
  [-37 + mapHash(341, 74) * 8, -240], [-30 + mapHash(341, 15) * 9, -219],
  [-55 + mapHash(342, 75) * 12, -198], [-29 + mapHash(342, 16) * 10, -182],
  [-19 + mapHash(71, 74) * 8, -168], [-9 + mapHash(71, 15) * 6, -149], [-17 + mapHash(63, 34) * 10, -133],
  [-1 + mapHash(61, 22) * 8, -120], [10 + mapHash(18, 78) * 7, -106], [-8 + mapHash(53, 19) * 8, -84],
  [1 + mapHash(21, 31) * 7, -72], [-2 - mapHash(17, 22) * 4, -57], [-16 + mapHash(21, 10) * 5, -45],
  [-10 + offset(3.2), -36], [-9 + offset(2.5), -24],
  [-11.5 + offset(1.75), -14], [-13.3 + offset(1.25), -6],
  [-11.8 + offset(1.45), BRIDGE_Z], [-9.6 + offset(1.9), 10],
  [-13.1 + offset(2.8), 19], [-14.6 + offset(2.3), 28], [-16.7 + offset(3.2), 36],
  [-23 + mapHash(9, 11) * 5, 49], [-13 + mapHash(2, 81) * 8, 61], [-29 + mapHash(76, 19) * 6, 72],
  [-35 + mapHash(11, 83) * 9, 86], [-12 + mapHash(23, 16) * 8, 102], [-23 + mapHash(92, 11) * 12, 120],
  [-39 + mapHash(70, 64) * 12, 136], [-17 + mapHash(81, 22) * 10, 153], [-27 + mapHash(42, 16) * 12, 168],
  [-22 + mapHash(355, 81) * 8, 184], [-43 + mapHash(355, 17) * 10, 198],
  [-38 + mapHash(356, 11) * 11, 212], [-29 + mapHash(356, 42) * 11, 228],
  [-30 + mapHash(356, 14) * 13, 240],
];

export function riverX(z: number) {
  let i = 1;
  while (i < RIVER_PATH.length - 1 && z > RIVER_PATH[i][1]) i++;
  const a = RIVER_PATH[i - 1], b = RIVER_PATH[i];
  const t = Math.max(0, Math.min(1, (z - a[1]) / (b[1] - a[1])));
  return a[0] + (b[0] - a[0]) * t * t * (3 - 2 * t);
}

export const HOMES: readonly Point[] = [
  point(-5.3, -4.2), point(.6, -5.6), point(6.2, -2.3),
  point(-5.5, 3.3, .68, .65), point(1.9, 5.1, .66, .74),
  point(10.5, -7.2, 1.3, .85), point(riverX(0) - 5.1, .0, .7, .48),
];
export const FARM = point(9.8, 7.8, 1.55, .9);
export const SQUARE = point(-.15, .35, .7, .6);
export const FOREST = point(riverX(-4.5) - 4.6, -4.5, .65, .62);
const fishingZ = BRIDGE_Z + 2.2;
export const FISH: Point = [riverX(fishingZ) + 2.6, fishingZ];
export const REPLANT = point(12, .85, 1.1, 1.1);

const SOUTH_BRIDGE_Z = 190;
export const BRIDGES = [BRIDGE_Z, -45, 49, -84, 86, -133, 136, -198, SOUTH_BRIDGE_Z] as const;
export function riverWidth(z: number) {
  const outer = Math.min(1, Math.max(0, (Math.abs(z) - 32) / 40));
  const delta = Math.min(1, Math.max(0, (z - 84) / 36));
  return RIVER_HALF_WIDTH + .18 * Math.sin(z * .72) + .28 * Math.sin(z * .21 + 1)
    + outer * (1.3 + .48 * Math.cos(z * .36)) + delta * 1.2 + Math.min(1, Math.max(0, (z - 205) / 30)) * 7.2;
}

const relocate = (x: number, z: number, id: number): Point =>
  [x + (mapHash(id, 157) - .5) * 10, z + (mapHash(id, 182) - .5) * 10];

const pineSite = relocate(84, -63, 19);
const reedSite = relocate(47, 106, 21);

export const TRIBE_SITES = [
  { id: 'moss', name: '苔溪部', x: SQUARE[0], z: SQUARE[1], color: 0x95b876 },
  { id: 'pine', name: '松岭部', x: pineSite[0], z: pineSite[1], color: 0x71afbd },
  { id: 'reed', name: '芦泽部', x: reedSite[0], z: reedSite[1], color: 0xd9ae6b },
] as const;

export function tribeHome(site: { id: string; x: number; z: number }, index: number): Point {
  if (site.id === 'moss') return HOMES[index % HOMES.length];
  const angle = index * (Math.PI * 2 / 7) + (site.id === 'pine' ? .9 : .2);
  const distance = 5.3 + index % 2 * 1.35;
  const northSide = site.id.startsWith('hamlet-');
  return [site.x + Math.cos(angle) * distance, site.z + Math.sin(angle) * distance * (northSide ? -1 : 1)];
}

export const DISTRICTS = [
  { id: 'village', name: '苔溪村', position: SQUARE },
  { id: 'lake', name: '镜泽湖', position: relocate(-43, -37, 1) },
  { id: 'ridge', name: '雾松岭', position: relocate(34, -43, 2) },
  { id: 'meadow', name: '风草原', position: relocate(44, 34, 3) },
  { id: 'mesa', name: '赤石台地', position: relocate(-43, 37, 4) },
  { id: 'ravine', name: '西石峡', position: relocate(-89, -9, 5) },
  { id: 'frostpeak', name: '北霜峰', position: relocate(43, -91, 6) },
  { id: 'birchwood', name: '东桦林', position: relocate(90, 9, 7) },
  { id: 'reedmarsh', name: '南芦泽', position: relocate(18, 94, 8) },
  { id: 'pine-tribe', name: '松岭部', position: pineSite },
  { id: 'reed-tribe', name: '芦泽部', position: reedSite },
  { id: 'north-snowpass', name: '霜风隘', position: relocate(-77, -137, 23) },
  { id: 'south-steppe', name: '南石滩', position: relocate(89, 138, 24) },
  { id: 'iron-canyon', name: '铁红峡谷', position: relocate(-200, 22, 301) },
  { id: 'gold-dunes', name: '金沙丘', position: relocate(199, -24, 302) },
  { id: 'white-karst', name: '白石林', position: relocate(188, -147, 303) },
  { id: 'glacial-ridge', name: '白岩脊', position: relocate(77, -211, 304) },
  { id: 'tidal-bay', name: '银沙湾', position: relocate(-32, 222, 305) },
  { id: 'basalt-steppe', name: '玄武高原', position: relocate(186, 176, 306) },
] as const;

export type Basin = { center: Point; width: number; depth: number };
export const LAKE = {
  center: DISTRICTS[1].position,
  width: 13 + mapHash(11, 208) * 4,
  depth: 8 + mapHash(17, 214) * 4,
} satisfies Basin;
export const MARSH = {
  center: DISTRICTS[8].position,
  width: 13 + mapHash(52, 77) * 3,
  depth: 7 + mapHash(83, 29) * 3,
} satisfies Basin;
export const TARN = {
  center: relocate(98, -196, 311), width: 10 + mapHash(311, 13) * 2.5,
  depth: 7 + mapHash(311, 15) * 2.5,
} satisfies Basin;
export const INLET = {
  center: DISTRICTS[17].position, width: 29 + mapHash(305, 13) * 6,
  depth: 14 + mapHash(305, 15) * 4,
} satisfies Basin;
const shoreRoadX = INLET.center[0] - INLET.width * 1.36;

export const BIOME_NAMES = {
  woodland: '林地', grassland: '草原', highland: '山地', snowfield: '裸岩高地',
  badlands: '红岩峡谷', desert: '风成沙丘', karst: '石灰岩石林', wetland: '河湖湿地',
  coast: '湖滨浅滩', basalt: '玄武岩高原', freshwater: '湖泊河流',
} as const;
export type Biome = keyof typeof BIOME_NAMES;

export const OUTER_BIOMES = [
  { kind: 'badlands', position: DISTRICTS[13].position, width: 43, depth: 66 },
  { kind: 'desert', position: DISTRICTS[14].position, width: 51, depth: 71 },
  { kind: 'karst', position: DISTRICTS[15].position, width: 49, depth: 58 },
  { kind: 'snowfield', position: DISTRICTS[16].position, width: 58, depth: 39 },
  { kind: 'coast', position: DISTRICTS[17].position, width: 73, depth: 45 },
  { kind: 'basalt', position: DISTRICTS[18].position, width: 57, depth: 46 },
] as const;

export function frontierBiomeAt(x: number, z: number) {
  const radius = Math.max(Math.abs(x), Math.abs(z));
  if (radius <= ORIGINAL_MAP_EDGE) return;
  const transition = Math.min(1, (radius - ORIGINAL_MAP_EDGE) / 26);
  let current: { kind: typeof OUTER_BIOMES[number]['kind']; weight: number } | undefined;
  for (const { kind, position: [cx, cz], width, depth } of OUTER_BIOMES) {
    const dx = (x - cx) / width, dz = (z - cz) / depth;
    const distance = dx * dx + dz * dz;
    if (distance >= 1) continue;
    const weight = Math.min(1, (1 - distance) * 1.5) * transition * transition * (3 - 2 * transition);
    if (!current || weight > current.weight) current = { kind, weight };
  }
  return current;
}

export function lakeDistance(x: number, z: number, basin: Basin = LAKE) {
  const dx = (x - basin.center[0]) / basin.width, dz = (z - basin.center[1]) / basin.depth;
  const angle = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) - (1 + .104 * Math.sin(angle * 3) + .068 * Math.cos(angle * 5 + 2));
}

export function inBasin(x: number, z: number, basin: Basin, margin: number) {
  return Math.abs(x - basin.center[0]) < basin.width * 1.38
    && Math.abs(z - basin.center[1]) < basin.depth * 1.38
    && lakeDistance(x, z, basin) <= margin;
}

export function biomeAt(x: number, z: number): Biome {
  const channel = Math.abs(x - riverX(z)) - riverWidth(z);
  if (inBasin(x, z, INLET, .06)) return 'coast';
  if (channel < -.1 || inBasin(x, z, LAKE, .03) || inBasin(x, z, TARN, .04)) return 'freshwater';
  if (z > 76 && (inBasin(x, z, MARSH, .45) || channel < 5)) return 'wetland';
  const exterior = frontierBiomeAt(x, z);
  if (exterior && exterior.weight > .16) return exterior.kind;
  if (z < -67 && (Math.hypot(x - DISTRICTS[6].position[0], z - DISTRICTS[6].position[1]) < 34
    || z < -119 && Math.hypot(x - DISTRICTS[11].position[0], z - DISTRICTS[11].position[1]) < 41)) return 'snowfield';
  if (Math.hypot(x - DISTRICTS[4].position[0], z - DISTRICTS[4].position[1]) < 22) return 'badlands';
  if (Math.hypot(x - DISTRICTS[2].position[0], z - DISTRICTS[2].position[1]) < 29
    || Math.hypot(x - DISTRICTS[5].position[0], z - DISTRICTS[5].position[1]) < 26) return 'highland';
  if (Math.hypot(x - DISTRICTS[3].position[0], z - DISTRICTS[3].position[1]) < 31 || channel < 2) return 'grassland';
  return 'woodland';
}

export function waterRisk(x: number, z: number) {
  if (lakeDistance(x, z) <= .09) return true;
  if (z > 76 && lakeDistance(x, z, MARSH) <= .10) return true;
  if (inBasin(x, z, TARN, .1)) return true;
  if (inBasin(x, z, INLET, .09)) return true;
  const atCore = Math.abs(z) < 32;
  const width = atCore ? RIVER_HALF_WIDTH + .35 : riverWidth(z) + .36;
  return Math.abs(x - riverX(z)) < width && !BRIDGES.some(bridge => Math.abs(z - bridge) <= .65);
}


export function retainSeed() {
  const url = new URL(location.href);
  if (url.searchParams.get('seed') !== String(WORLD_SEED)) {
    url.searchParams.set('seed', String(WORLD_SEED));
    history.replaceState(history.state, '', url);
  }
  try { localStorage.setItem(LAST_SEED_KEY, String(WORLD_SEED)); }
  catch { /* The page URL still identifies the world. */ }
}

const bridgeX = riverX(BRIDGE_Z);
const fork: Point = [SQUARE[0] - 2.25, BRIDGE_Z];
const farmRoad: Point = [FARM[0] - 2.4, FARM[1] - 2.7];
const homeFront = (index: number): Point => [HOMES[index][0], HOMES[index][1] + 1.65];
export const TRAILS: readonly (readonly Point[])[] = [
  [[-35, BRIDGE_Z + 6.0], [bridgeX - 6.3, BRIDGE_Z + 2.7], [bridgeX - 3.2, BRIDGE_Z],
    [bridgeX + 3.4, BRIDGE_Z], fork, [SQUARE[0] + 3.8, BRIDGE_Z + .15], farmRoad, [24, FARM[1] + 2.6]],
  [fork, SQUARE, [SQUARE[0] + .2, -2.5], homeFront(1), [2.4, -11], [6.8 + offset(2), -17]],
  [[bridgeX + 3.4, BRIDGE_Z], [HOMES[0][0] - 2.0, -.8], homeFront(0)],
  [fork, [HOMES[3][0] + 1.8, HOMES[3][1] + 1.5], homeFront(3), [-4 + offset(1), 11.7], [-4.7 + offset(1.3), 16.4]],
  [SQUARE, homeFront(2), [HOMES[5][0] + 1.0, -.7], homeFront(5)],
  [farmRoad, [FARM[0] - 2.1, FARM[1] + 1.55], homeFront(4)],
  [[bridgeX - 3.4, BRIDGE_Z], homeFront(6), FOREST],
  [[bridgeX + 3.35, BRIDGE_Z], FISH],
  [[6.8, -17], [13, -27], [20, -39], [DISTRICTS[2].position[0] - 4, DISTRICTS[2].position[1]], [53, -49], [68, -51]],
  [[13, -27], [4, -34], [riverX(-45) + 4, -45], [riverX(-45) - 4, -45], [LAKE.center[0] + LAKE.width + 2, -43]],
  [[-35, BRIDGE_Z + 6], [-39, -3], [-39, -14], [LAKE.center[0] + 2, LAKE.center[1] + LAKE.depth + 2]],
  [[-35, BRIDGE_Z + 6], [-40, 19], [DISTRICTS[4].position[0], DISTRICTS[4].position[1]], [-37, 49], [riverX(49) - 4, 49], [riverX(49) + 4, 49], [6, 47]],
  [[24, FARM[1] + 2.6], [32, 17], [DISTRICTS[3].position[0], DISTRICTS[3].position[1]], [55, 41], [68, 54]],
  [[-4.7, 16.4], [3, 28], [6, 47], [18, 54], [38, 56], [55, 41]],
  [[-40, 19], [-62, 15], [-75, 9], DISTRICTS[5].position, [-86, -33], [-82, -53], [-58, -79],
    [riverX(-84) - riverWidth(-84) - 1.5, -84], [riverX(-84) + riverWidth(-84) + 1.5, -84], [19, -86]],
  [[53, -49], [48, -66], [38, -78], [19, -86], [37, -86], [57, -83], [76, -70], [91, -50], [88, -20],
    DISTRICTS[7].position, [82, 28], [78, 46], [68, 54]],
  [[68, -51], [77, -30], [88, -20]],
  [[-37, 49], [-55, 64], [-51, 80], [riverX(86) - riverWidth(86) - 1.4, 86], [riverX(86) + riverWidth(86) + 1.4, 86],
    [MARSH.center[0] - MARSH.width - 3, 81], [MARSH.center[0], MARSH.center[1] - MARSH.depth - 2.5], [42, 79], [68, 54]],
  [[18, 54], [22, 67], [MARSH.center[0], MARSH.center[1] - MARSH.depth - 2.5]],
  [[76, -70], pineSite, [102, -56], [125, -66], [150, -79]],
  [pineSite, [83, -88], [74, -106], [42, -129], [riverX(-133) + riverWidth(-133) + 1.45, -133],
    [riverX(-133) - riverWidth(-133) - 1.45, -133], DISTRICTS[11].position, [-112, -139], [-142, -147]],
  [[68, 54], [58, 74], [52, 92], reedSite, [65, 120], DISTRICTS[12].position, [115, 145], [146, 155]],
  [[42, 79], [42, 91], reedSite, [40, 126], [22, 137], [riverX(136) + riverWidth(136) + 1.45, 136],
    [riverX(136) - riverWidth(136) - 1.45, 136], [-67, 138], [-99, 132], [-130, 130]],
  [[-112, -139], [-108, -163], [-92, -183], [riverX(-198) - riverWidth(-198) - 1.4, -198],
    [riverX(-198) + riverWidth(-198) + 1.4, -198], [8, -197], [43, -201], [75, -199],
    [TARN.center[0] - TARN.width * 1.36, TARN.center[1]],
    [TARN.center[0] - TARN.width * 1.36, TARN.center[1] + TARN.depth * 1.36],
    [TARN.center[0] - 4, TARN.center[1] + TARN.depth * 1.36]],
  [[-130, 130], [-154, 106], [-174, 70], [-180, 42], DISTRICTS[13].position,
    [-199, -11], [-187, -43], [-153, -71], [-112, -95], [-108, -163]],
  [[150, -79], [166, -106], [171, -132], DISTRICTS[15].position, [215, -153]],
  [[150, -79], [171, -55], [181, -33], DISTRICTS[14].position,
    [216, -9], [202, 24], [184, 50], [151, 76], [115, 145]],
  [[146, 155], [172, 164], DISTRICTS[18].position, [206, 196], [212, 213]],
  [[65, 120], [54, 151], [38, 177], [12, SOUTH_BRIDGE_Z],
    [riverX(SOUTH_BRIDGE_Z) + riverWidth(SOUTH_BRIDGE_Z) + 1.5, SOUTH_BRIDGE_Z],
    [riverX(SOUTH_BRIDGE_Z) - riverWidth(SOUTH_BRIDGE_Z) - 1.5, SOUTH_BRIDGE_Z],
    [shoreRoadX, SOUTH_BRIDGE_Z], [shoreRoadX, 202], [shoreRoadX, 219]],
  [[-130, 130], [-111, 157], [-96, 182], [-79, 200], [shoreRoadX, 202]],
  [[42, -129], [49, -154], [52, -174], [58, -188], [75, -199],
    [DISTRICTS[16].position[0], DISTRICTS[16].position[1] + 5.5]],
];

export function mapHash(x: number, z: number): number {
  let n = Math.imul(x | 0, 198491317) ^ Math.imul(z | 0, 6542989) ^ WORLD_SEED;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function homeShape(index: number) {
  return {
    width: [3.5, 3.3, 3.1, 3.0, 3.3, 3.85, 3.1][index] + (mapHash(index, 883) - .5) * .33,
    depth: [2.85, 3, 2.55, 2.6, 2.75, 3.0, 2.7][index] + (mapHash(index, 884) - .5) * .20,
    rotation: [.04, -.08, .16, .04, -.14, .21, -.1][index],
  };
}
