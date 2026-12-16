import {
  DISTRICTS, INLET, LAKE, MARSH, ORIGINAL_MAP_EDGE, OUTER_BIOMES, TARN, TRIBE_SITES,
  frontierBiomeAt, lakeDistance, mapHash as hash, riverWidth, riverX, type Basin,
} from './world-layout';

const ridge = DISTRICTS[2].position;
const mesa = DISTRICTS[4].position;
const meadow = DISTRICTS[3].position;
const ravine = DISTRICTS[5].position;
const frost = DISTRICTS[6].position;
const birch = DISTRICTS[7].position;
const pass = DISTRICTS[11].position;
const shoals = DISTRICTS[12].position;
const outposts = TRIBE_SITES.slice(1);
const lerp = (a: number, b: number, t: number) => (1 - t) * a + t * b;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number, min: number, max: number) => {
  const t = clamp((x - min) / (max - min));
  return t * t * (3 - 2 * t);
};

const canyon = OUTER_BIOMES[0].position, karst = OUTER_BIOMES[2].position;
const ice = OUTER_BIOMES[3].position, basalt = OUTER_BIOMES[5].position;
const limestoneTowers = Array.from({ length: 21 }, (_, i) => ({
  x: karst[0] - 12 + hash(i, 994) * 56, z: karst[1] - 42 + hash(i, 997) * 84,
  height: 5 + hash(i, 998) * 13, radius: 3.7 + hash(i, 999) * 5.7,
}));
export const canyonAxis = (z: number) => canyon[0] + (z - canyon[1]) * .11 + Math.sin(z * .13) * 4.4;
export const duneCrest = (x: number, z: number) => .5 + .5 * Math.sin(x * .23 + z * .15 + Math.sin(z * .09) * .83);

function frontierRelief(x: number, z: number, base: number) {
  const biome = frontierBiomeAt(x, z);
  if (!biome) return base;
  let relief = base;
  switch (biome.kind) {
    case 'badlands': {
      const channel = Math.abs(x - canyonAxis(z)) + Math.sin(z * .34 + x * .24) * 1.1;
      relief = .45 + smooth(channel, 2.1, 5.4) * 3.2 + smooth(channel, 5.9, 9) * 4.1
        + smooth(channel, 10, 14.8) * (6.9 + Math.sin(z * .23) * 2.1);
      break;
    }
    case 'desert':
      relief = .43 + duneCrest(x, z) ** 2 * (6.5 + Math.sin(z * .12) * 1.8);
      break;
    case 'karst':
      relief = 1.8 + Math.sin(x * .19 + z * .27) * 1.21;
      for (const tower of limestoneTowers) {
        if (Math.abs(x - tower.x) > tower.radius || Math.abs(z - tower.z) > tower.radius) continue;
        const distance = Math.hypot(x - tower.x, (z - tower.z) * 1.13);
        relief += tower.height * (1 - smooth(distance, tower.radius * .16, tower.radius));
      }
      break;
    case 'snowfield': {
      const spine = ice[1] - 7 + Math.sin((x - ice[0]) * .085) * 7.2;
      const ridgeDistance = Math.abs(z - spine + Math.sin(x * .31) * 1.9);
      const needle = .5 + .5 * Math.sin(x * .28 + z * .06);
      relief = 2.3 + (1 - smooth(ridgeDistance, 1.7, 25)) * (21 + needle * 12)
        + smooth(Math.cos(x * .25 - z * .16), .24, .95) * 2.4;
      if (Math.abs(x - TARN.center[0]) < TARN.width * 2.15 && Math.abs(z - TARN.center[1]) < TARN.depth * 2.15) {
        const moraine = smooth(lakeDistance(x, z, TARN), .12, 1.02);
        relief = lerp(.42 + Math.sin(z * .7 - x * .45) * .19, relief, moraine);
      }
      break;
    }
    case 'coast':
      relief = .13 + (.5 + .5 * Math.sin(z * .91 + Math.sin(x * .20) * 1.3)) * .64
        + smooth(Math.cos(x * .20 + z * .17), .35, 1) * .82;
      break;
    case 'basalt': {
      const [cx, cz] = basalt;
      const distance = Math.hypot((x - cx) * .82, z - cz) + Math.sin(x * .39 + z * .28) * 2.4;
      relief = .75 + (1 - smooth(distance, 25, 39)) * 4
        + (1 - smooth(distance, 18, 23)) * 5.6 + (1 - smooth(distance, 10, 15)) * 7.4;
      break;
    }
  }
  return lerp(base, relief, biome.weight);
}

const RIDGES = [
  [-26, -22, 17, 5.7], [11, -28, 17, 6.7], [29, -19, 16, 5.9],
  [28, 24, 14, 2.9], [-27, 15, 13, 1.8],
  [ridge[0] - 2, ridge[1] - 10, 27, 16], [ridge[0] + 12, ridge[1] - 11, 22, 11],
  [ridge[0] - 24, ridge[1] - 14, 19, 12], [ridge[0] + 20, ridge[1] + 7, 18, 9],
  [-57, -53, 20, 8], [-63, -12, 17, 8], [-55, -6, 22, 5],
  [56, 4, 25, 7], [65, 14, 30, 5], [-57, 63, 24, 6],
  [meadow[0] + 15, meadow[1] + 13, 21, 3.4], [28, 62, 24, 3.6],
  [frost[0] + 2, frost[1] - 10, 26, 24], [frost[0] + 19, frost[1] - 5, 22, 19],
  [frost[0] - 20, frost[1] - 14, 19, 18], [frost[0] + 32, frost[1] + 15, 23, 13],
  [ravine[0] - 14, ravine[1] - 7, 20, 12], [ravine[0] + 5, ravine[1] + 24, 17, 8],
  [birch[0] + 10, birch[1] - 29, 24, 10], [birch[0] + 19, birch[1] + 23, 18, 8],
  [-84, -91, 27, 11], [-64, 96, 24, 9], [67, 95, 27, 8],
].map(([x, z, radius, height], i) => ({
  x: x + (hash(i, 440) - .5) * 4,
  z: z + (hash(i, 441) - .5) * 4,
  r2: radius ** 2,
  height: height * (.73 + hash(i, 442) * .43),
  exponent: i < 5 ? 1.65 : i < 9 ? 2.05 : 1.75,
}));


const FRONTIER_RIDGES = [
  [pass[0] - 14, pass[1] - 13, 28, 25], [pass[0] + 12, pass[1] - 9, 24, 21],
  [-130, -143, 25, 14], [30, -145, 28, 18], [64, -150, 28, 15],
  [124, -130, 28, 18], [139, -98, 25, 12], [146, -63, 23, 8],
  [-135, -74, 21, 13], [-144, -47, 24, 11], [-142, 6, 25, 12],
  [-138, 43, 24, 14], [-137, 75, 23, 15], [-135, 109, 25, 12],
  [-124, 145, 26, 11], [-90, 151, 24, 9], [-58, 149, 22, 8],
  [shoals[0] + 17, shoals[1] + 8, 26, 8], [shoals[0] + 41, shoals[1] + 12, 21, 6],
  [135, 109, 26, 9], [145, 79, 27, 8], [145, 29, 24, 9], [149, -6, 25, 8],
].map(([x, z, radius, height], i) => ({
  x: x + (hash(i, 555) - .5) * 6,
  z: z + (hash(i, 556) - .5) * 6,
  r2: radius ** 2,
  height: height * (.85 + hash(i, 557) * .28),
}));

export function mesaWeight(x: number, z: number) {
  const dx = x - mesa[0], dz = z - mesa[1];
  const edge = Math.hypot((dx + dz * .24) / 22, dz / 17);
  const detailedEdge = edge + Math.sin(dx * .33 + dz * .31) * .06
    + Math.cos(dx * .17 - dz * .43) * .035;
  return 1 - smooth(detailedEdge, .7, 1.02);
}

export function hills(x: number, z: number) {
  let height = 0;
  for (const peak of RIDGES) {
    const weight = 1 - ((x - peak.x) ** 2 + (z - peak.z) ** 2) / peak.r2;
    if (weight > 0) height += peak.height * Math.pow(weight, peak.exponent);
  }
  if (Math.abs(x - mesa[0]) < 26 && Math.abs(z - mesa[1]) < 22) {
    height += mesaWeight(x, z) * (5.9 + Math.sin(x * .19 + z * .22) * .38);
  }
  const borderDistance = Math.max(Math.abs(x), Math.abs(z));
  if (borderDistance > 120) {
    let peaks = 0;
    for (const peak of FRONTIER_RIDGES) {
      const weight = 1 - ((x - peak.x) ** 2 + (z - peak.z) ** 2) / peak.r2;
      if (weight > 0) peaks += peak.height * Math.pow(weight, 1.95);
    }
    height += peaks * smooth(borderDistance, 120, 135);
  }
  const outlying = smooth(borderDistance, 22, 56);
  height += outlying * (.56 + .48 * Math.cos(x * .193 + z * .219)
    + .19 * Math.sin(x * .53 - z * .34));
  if (x > 26) {
    for (const site of outposts) {
      const dx = x - site.x, dz = z - site.z;
      if (Math.abs(dx) > 21 || Math.abs(dz) > 21) continue;
      const distance = Math.hypot(dx, dz);
      const terrace = site.id === 'pine' ? 2.1 : 1.05;
      height = lerp(terrace + dx * .018 - dz * .01, height, smooth(distance, 11, 21));
    }
  }
  return borderDistance > ORIGINAL_MAP_EDGE ? frontierRelief(x, z, height) : height;
}

function nearBasin(x: number, z: number, basin: Basin) {
  return Math.abs(x - basin.center[0]) < basin.width * 1.4 && Math.abs(z - basin.center[1]) < basin.depth * 1.4;
}

export function localBasin(z: number) {
  return z < -175 ? TARN : z > 193 ? INLET : z > 76 ? MARSH : LAKE;
}

export function localBasinDistance(x: number, z: number, basin = localBasin(z)) {
  return nearBasin(x, z, basin) ? lakeDistance(x, z, basin) : 2;
}

export function groundY(x: number, z: number) {
  const d = Math.abs(x - riverX(z));
  const b = riverWidth(z);
  const f = smooth(d, b - .7, b + .65);
  let y = -.09 + hills(x, z) * f - .58 * (1 - f);
  const basin = localBasin(z);
  const distance = localBasinDistance(x, z, basin);
  if (distance < .14) {
    const floor = basin === TARN ? -1.83 : basin === INLET ? -1.12 : z > 76 ? -.78 : -1.05;
    y = lerp(floor, y, smooth(distance, basin === TARN ? -.048 : -.22, .14));
  }
  return y;
}
