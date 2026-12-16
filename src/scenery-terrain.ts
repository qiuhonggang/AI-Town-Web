import * as THREE from 'three';
import {
  DISTRICTS, INLET, LAKE, MAP_EDGE, MARSH, ORIGINAL_MAP_EDGE, OUTER_BIOMES, SQUARE, TARN, TRAILS, TRIBE_SITES, WORLD_SEED,
  frontierBiomeAt, lakeDistance, mapHash, riverWidth, riverX, type Basin,
} from './world-layout';
import { canyonAxis, duneCrest, groundY, hills, localBasin, localBasinDistance, mesaWeight, smooth } from './world-elevation';
export { groundY } from './world-elevation';

export const EDGE = MAP_EDGE;
export const hash = mapHash;
export const bankRadius = riverWidth;

const ridge = DISTRICTS[2].position;
const mesa = DISTRICTS[4].position;
const meadow = DISTRICTS[3].position;
const ravine = DISTRICTS[5].position;
const frost = DISTRICTS[6].position;
const birch = DISTRICTS[7].position;
const pass = DISTRICTS[11].position;
const shoals = DISTRICTS[12].position;
const outposts = TRIBE_SITES.slice(1);
const WATER_Y = -.32;
const TILE = 24;
const TILE_COUNT = (EDGE * 2) / TILE;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

const PATH_SEGMENTS = TRAILS.flatMap((path) => path.slice(1).map(([bx, bz], i) => {
  const [ax, az] = path[i];
  const ux = bx - ax;
  const uz = bz - az;
  return {
    ax, az, ux, uz, inverseLengthSq: 1 / Math.max(.000001, ux * ux + uz * uz),
    xmin: Math.min(ax, bx), xmax: Math.max(ax, bx), zmin: Math.min(az, bz), zmax: Math.max(az, bz),
  };
}));

const pathsByTile = Array.from({ length: TILE_COUNT * TILE_COUNT }, (_, i) => {
  const x = i % TILE_COUNT * TILE - EDGE;
  const z = Math.floor(i / TILE_COUNT) * TILE - EDGE;
  return PATH_SEGMENTS.filter(path => path.xmax + 2 >= x && path.xmin - 2 <= x + TILE
    && path.zmax + 2 >= z && path.zmin - 2 <= z + TILE);
});

export function trailDistance(x: number, z: number) {
  let best = 999;
  const ix = Math.max(0, Math.min(TILE_COUNT - 1, Math.floor((x + EDGE) / TILE)));
  const iz = Math.max(0, Math.min(TILE_COUNT - 1, Math.floor((z + EDGE) / TILE)));
  for (const path of pathsByTile[iz * TILE_COUNT + ix]) {
    const { ax, az, ux, uz, inverseLengthSq } = path;
    const t = clamp(((x - ax) * ux + (z - az) * uz) * inverseLengthSq);
    best = Math.min(best, (x - ax - ux * t) ** 2 + (z - az - uz * t) ** 2);
  }
  const square = .75 * (x - SQUARE[0]) ** 2 + (z - SQUARE[1]) ** 2;
  best = Math.min(best, Math.max(0, square - 2.5));
  if (x > 30) {
    for (const site of outposts) {
      const dx = x - site.x, dz = z - site.z;
      if (Math.abs(dx) <= 4 && Math.abs(dz) <= 4) {
        best = Math.min(best, Math.max(0, dx * dx * .8 + dz * dz - 4.4));
      }
    }
  }
  return Math.sqrt(best);
}

type RGB = readonly [number, number, number];
const palette = {
  valley: [110, 139, 78], sunlight: [148, 161, 87], woodland: [65, 105, 76],
  pine: [72, 106, 93], path: [173, 155, 107], shore: [151, 154, 105],
  granite: [126, 142, 131], prairie: [159, 164, 97], mesa: [158, 107, 76],
  shale: [119, 86, 67], river: [60, 131, 111], deep: [38, 113, 104],
  scree: [182, 181, 166], limestone: [152, 147, 123], moss: [103, 124, 72],
  birch: [145, 156, 81], fen: [102, 135, 79], frostbare: [145, 150, 150], shingle: [168, 156, 123],
  iron: [185, 111, 80], clay: [145, 78, 65], warmStone: [194, 135, 96],
  dune: [209, 171, 105], duneShade: [170, 129, 72], chalk: [233, 222, 191], stoneMoss: [150, 158, 116],
  graniteLight: [189, 190, 179], blueSlate: [124, 143, 145], shoreSand: [177, 164, 120], mud: [121, 125, 99],
  coal: [81, 86, 87], blueStone: [108, 109, 113], basaltLichen: [144, 147, 116],
  tarn: [61, 137, 146], coast: [84, 146, 125],
} as const satisfies Record<string, RGB>;

function frontierPaint(x: number, z: number, patch: number, lake: number): { color: RGB; weight: number } | undefined {
  const biome = frontierBiomeAt(x, z);
  if (!biome) return;
  const mix = (a: RGB, b: RGB, weight: number): RGB => [
    THREE.MathUtils.lerp(a[0], b[0], weight), THREE.MathUtils.lerp(a[1], b[1], weight),
    THREE.MathUtils.lerp(a[2], b[2], weight),
  ];
  let color: RGB;
  switch (biome.kind) {
    case 'badlands': {
      const channel = Math.abs(x - canyonAxis(z));
      const stratum = Math.sin(channel * 2.69 + z * .13) * .8 + patch * .3;
      color = channel < 4 ? palette.warmStone : mix(palette.clay, palette.iron, smooth(stratum, -.5, .65));
      break;
    }
    case 'desert':
      color = mix(palette.duneShade, palette.dune, .35 + duneCrest(x, z) * .65);
      break;
    case 'karst':
      color = mix(palette.stoneMoss, palette.chalk, smooth(patch, -.5, .84));
      break;
    case 'snowfield': {
      const relief = hills(x, z);
      const material = mix(palette.blueSlate, palette.scree, smooth(relief + patch * 3, 4, 19));
      const seam = Math.sin(x * .86 + z * .49) * .62 + patch * .38;
      color = mix(material, palette.graniteLight, smooth(seam, .25, .87) * .46);
      break;
    }
    case 'coast':
      color = mix(palette.mud, palette.shoreSand, smooth(lake + patch * .15, .04, .62));
      break;
    case 'basalt': {
      const fissure = Math.sin(x * .87 + Math.sin(z * .66) * 1.6) * Math.cos(z * 1.28 - x * .14);
      color = mix(palette.coal, fissure > .72 ? palette.basaltLichen : palette.blueStone,
        smooth(fissure + patch * .33, -.48, .87));
      break;
    }
  }
  return { color, weight: biome.weight };
}

function colorAt(x: number, z: number, center: number, bank: number): RGB {
  const i = Math.floor(x * 16), j = Math.floor(z * 16);
  const noise = hash(i, j);
  const grain = (noise - .5) * 13 + (hash(i >> 1, j >> 1) - .5) * 7;
  const d = Math.abs(x - center) + (hash(i >> 1, j >> 1) - .5) * .17;
  const basin = localBasin(z);
  const lake = localBasinDistance(x, z, basin);
  const patch = Math.sin(x * .5 + Math.cos(z * .55 + WORLD_SEED % 111) + WORLD_SEED % 89)
    * Math.cos(z * .48) + Math.sin(x * .19 + z * .27) * .64;
  const darker = smooth(.75 * Math.abs(x) + Math.abs(z), 16, 40);
  const pine = 1 - smooth(Math.hypot(x - ridge[0], z - ridge[1]), 12, 37);
  const grassland = 1 - smooth(Math.hypot(x - meadow[0], z - meadow[1]), 11, 32);
  const redrock = Math.abs(x - mesa[0]) < 26 && Math.abs(z - mesa[1]) < 22 ? mesaWeight(x, z) : 0;
  const rockPatch = pine > .35 ? smooth(hills(x, z), 5, 14) : 0;
  const farSnow = z < -120 ? (1 - smooth(Math.hypot(x - pass[0], z - pass[1]), 15, 51))
    * smooth(-z, 120, 133) : 0;
  const cold = z < -69 ? Math.max(farSnow, 1 - smooth(Math.hypot(x - frost[0] - 6, z - frost[1] + 6), 13, 44)) : 0;
  const stoneShore = z > 120 ? (1 - smooth(Math.hypot(x - shoals[0], z - shoals[1]), 13, 43))
    * smooth(z, 120, 131) : 0;
  const alpine = cold > .1 ? smooth(hills(x, z) + patch * 2.4, 7, 17) * cold : 0;
  const stony = x < -70 ? 1 - smooth(Math.hypot(x - ravine[0], z - ravine[1]), 7, 27) : 0;
  const gold = x > 70 ? 1 - smooth(Math.hypot(x - birch[0], z - birch[1]), 9, 29) : 0;
  const bog = z > 76 ? 1 - smooth(Math.min(Math.abs(x - center) / 9, lake + .3), .1, 1.4) : 0;
  const sunny = patch > .82 ? palette.sunlight : palette.valley;
  const far = pine > .36 ? palette.pine : palette.woodland;
  const rock = Math.sin(x * .34 + z * .41) * .7 + patch * .55 > .4 ? palette.shale : palette.mesa;
  const path = trailDistance(x, z) + (hash(i >> 2, j >> 2) - .5) * .29;
  const edge = .62 + Math.sin(.5 * x + .7 * z) * .09;
  const mixPath = path < edge ? 1 : path < edge + .28 && noise > .62 ? .5 : 0;
  const bankColor = lake < .14 || d < bank + .36;
  const damp = Math.min(.5 + lake * 2, .65 * (d - .59));
  const water = lake < -.02 || d < bank - .05;
  const shade = grain + Math.round(patch * 2) * 4 - (path < edge && noise < .045 ? 20 : 0);
  const exterior = frontierPaint(x, z, patch, lake);

  const component = (n: 0 | 1 | 2) => {
    let color = sunny[n] + (far[n] - sunny[n]) * darker;
    color += (palette.granite[n] - color) * rockPatch * .85;
    color += (palette.prairie[n] - color) * grassland * .85;
    color += (rock[n] - color) * redrock * .86;
    color += (palette.granite[n] - color) * cold * .36;
    color += (palette.frostbare[n] - color) * farSnow * .35;
    color += (palette.scree[n] - color) * alpine;
    color += (palette.shingle[n] - color) * stoneShore * (.68 + .16 * patch);
    color += ((patch > .17 ? palette.limestone[n] : palette.moss[n]) - color) * stony * .68;
    color += (palette.birch[n] - color) * gold * .79;
    color += (palette.fen[n] - color) * bog * .7;
    if (exterior) color += (exterior.color[n] - color) * exterior.weight;
    color += (palette.path[n] - color) * mixPath;
    if (bankColor) {
      const shallows = lake < .14 && basin === INLET ? palette.coast : lake < .14 && basin === TARN ? palette.tarn : palette.river;
      const shore = lake < .14 && basin === INLET ? palette.shoreSand : lake < .14 && basin === TARN ? palette.graniteLight : palette.shore;
      color = water ? palette.deep[n] + (shallows[n] - palette.deep[n]) * clamp(damp) : shore[n];
    }
    return Math.max(0, Math.min(255, color + shade));
  };
  return [component(0), component(1), component(2)];
}

export function sampleTerrainColor(x: number, z: number): RGB {
  return colorAt(x, z, riverX(z), bankRadius(z));
}

function groundTexture(originX: number, originZ: number, size: number) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    const z = originZ + TILE - (j + .5) / size * TILE;
    const bank = bankRadius(z);
    const center = riverX(z);
    for (let i = 0; i < size; i++) {
      const x = originX + (i + .5) / size * TILE;
      const color = colorAt(x, z, center, bank);
      const k = (j * size + i) * 4;
      data[k] = color[0];
      data[k + 1] = color[1];
      data[k + 2] = color[2];
      data[k + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function segmentsAt(x: number, z: number) {
  if (x >= -72 && x < 72 && z >= -72 && z < 72) return 48;
  if (x < -ORIGINAL_MAP_EDGE || x >= ORIGINAL_MAP_EDGE || z < -ORIGINAL_MAP_EDGE || z >= ORIGINAL_MAP_EDGE) return 12;
  return x >= -120 && x < 120 && z >= -120 && z < 120 ? 32 : 24;
}

function terrainTile(x: number, z: number) {
  const segments = segmentsAt(x, z);
  const west = segmentsAt(x - TILE, z), east = segmentsAt(x + TILE, z);
  const north = segmentsAt(x, z - TILE), south = segmentsAt(x, z + TILE);
  const geometry = new THREE.PlaneGeometry(TILE, TILE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');

  // Align shared edges to the coarser tile's vertices so that level-of-detail
  // changes preserve a continuous surface along the banks and mountains.
  function edgeHeight(coordinate: number, level: number, alongX: boolean, fixed: number) {
    const interval = TILE / level;
    const snapped = Math.floor(coordinate / interval) * interval;
    const blend = (coordinate - snapped) / interval;
    if (alongX) return THREE.MathUtils.lerp(groundY(x + snapped, fixed), groundY(x + snapped + interval, fixed), blend);
    return THREE.MathUtils.lerp(groundY(fixed, z + snapped), groundY(fixed, z + snapped + interval), blend);
  }

  for (let i = 0; i < position.count; i++) {
    const tx = position.getX(i) + TILE / 2;
    const tz = position.getZ(i) + TILE / 2;
    const horizontal = tz < .0001 ? north : tz > TILE - .0001 ? south : segments;
    const vertical = tx < .0001 ? west : tx > TILE - .0001 ? east : segments;
    const height = horizontal < segments ? edgeHeight(tx, horizontal, true, z + tz)
      : vertical < segments ? edgeHeight(tz, vertical, false, x + tx)
      : groundY(x + tx, z + tz);
    position.setY(i, height);
  }
  geometry.computeVertexNormals();
  const nearVillage = x >= -TILE && x < TILE && z >= -TILE && z < TILE;
  const resolution = nearVillage ? 384 : segments === 48 ? 192 : segments === 32 ? 128 : segments === 24 ? 96 : 64;
  const material = new THREE.MeshStandardMaterial({ map: groundTexture(x, z, resolution), roughness: 1 });
  const tile = new THREE.Mesh(geometry, material);
  tile.receiveShadow = true;
  tile.position.set(x + TILE / 2, 0, z + TILE / 2);
  tile.name = 'terrain';
  tile.userData.terrain = true;
  return tile;
}

function makeStrata() {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const indexes: number[] = [];
  const surfaces = [0x556240, 0x635140, 0x82694d, 0x696254, 0x414844];
  const breaks = [0, .09, .24, .48, .76, 1];
  const n = TILE_COUNT * segmentsAt(-EDGE, -EDGE);
  const corners = [[-EDGE, -EDGE], [EDGE, -EDGE], [EDGE, EDGE], [-EDGE, EDGE]];
  for (let edge = 0; edge < 4; edge++) {
    const [sx, sz] = corners[edge];
    const [ex, ez] = corners[(edge + 1) % 4];
    for (let row = 0; row < surfaces.length; row++) {
      const start = positions.length / 3;
      const material = new THREE.Color(surfaces[row]);
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = THREE.MathUtils.lerp(sx, ex, t), z = THREE.MathUtils.lerp(sz, ez, t);
        const top = groundY(x, z);
        const depth = top + 6;
        const lift = (Math.sin(i * .045 + edge * 2.5) + Math.cos(i * .12 + edge * .8)) * .46;
        const paint = material.clone().multiplyScalar(.86 + hash(i >> 1, row + edge * 5) * .26);
        for (const line of [row, row + 1]) {
          const blend = breaks[line];
          const y = top - depth * blend + lift * Math.sin(blend * Math.PI);
          positions.push(x, y, z);
          colors.push(paint.r, paint.g, paint.b);
        }
        if (i < n) {
          const vertex = start + i * 2;
          indexes.push(vertex, vertex + 2, vertex + 1, vertex + 1, vertex + 2, vertex + 3);
        }
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indexes);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .95 });
  return new THREE.Mesh(geometry, material);
}

function tableFootprint() {
  const outline = (size: number, bevel: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-size + bevel, -size);
    shape.lineTo(size - bevel, -size);
    shape.lineTo(size, -size + bevel);
    shape.lineTo(size, size - bevel);
    shape.lineTo(size - bevel, size);
    shape.lineTo(-size + bevel, size);
    shape.lineTo(-size, size - bevel);
    shape.lineTo(-size, -size + bevel);
    shape.closePath();
    return shape;
  };
  const group = new THREE.Group();
  for (const { size, depth, y, tone } of [
    { size: EDGE + .62, depth: 1.05, y: -7.1, tone: 0x3d3631 },
    { size: EDGE + 1.38, depth: .58, y: -7.66, tone: 0x695642 },
    { size: EDGE + .9, depth: .86, y: -8.52, tone: 0x352d26 },
  ]) {
    const geometry = new THREE.ExtrudeGeometry(outline(size, .72), {
      depth, bevelEnabled: true, bevelThickness: .12, bevelSize: .12, bevelSegments: 1, steps: 1,
    });
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: tone, roughness: .96 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
  }
  return group;
}

export function makeTerrain() {
  const world = new THREE.Group();
  world.name = 'landscape';
  for (let z = -EDGE; z < EDGE; z += TILE) {
    for (let x = -EDGE; x < EDGE; x += TILE) world.add(terrainTile(x, z));
  }
  world.add(makeStrata(), tableFootprint());
  return world;
}

function waterMaterial(phase: { value: number }, lake: boolean, color = lake ? 0x438a92 : 0x37968d) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: 0x1e766d,
    emissiveIntensity: .085,
    roughness: .59,
    metalness: .04,
  });
  material.customProgramCacheKey = () => lake ? 'lake-animated' : 'river-animated';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.currentTime = phase;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 creek;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncreek = uv;');
    const fragment = lake ? `
        vec2 p = floor(creek * 420.) / 420.;
        float waves = sin(p.x * 161. + sin(p.y * 23.) * 3. + p.y * 133. - currentTime * .73);
        float ripples = .92 + waves * .10 + sin(p.x * 91. - p.y * 174. + currentTime * .63) * .06;
        float glint = step(.978, waves) * step(.39, sin(p.x * 78. + p.y * 163.));
        float shallows = smoothstep(.29, .51, length(p - .5));
        diffuseColor.rgb *= ripples * mix(vec3(.67,.89,1.1), vec3(1.42,1.3,.85), shallows);
        diffuseColor.rgb += glint * vec3(.17,.21,.18);
      ` : `
        float u = floor(creek.x * 85.) / 85.;
        float v = floor(creek.y * 1900.) / 950.;
        float side = abs(u - .5) * 2.;
        float current = .88 + .16 * sin(v * 92. + sin(u * 14.) - currentTime * .65)
                      + .09 * sin(u * 32. + v * 181. + currentTime * .47);
        float bank = smoothstep(.5, .9, side);
        diffuseColor.rgb *= current * mix(vec3(.66,.93,1.15), vec3(1.32,1.21,.86), bank);
        float foam = sin(v * 227. + sin(u * 83.) * .71 - currentTime * .78);
        float scatter = step(.63, sin(u * 79. + floor(v * 180.) * 1.35));
        diffuseColor.rgb += vec3(.11,.22,.18) * step(.985, foam) * scatter;
        diffuseColor.rgb += vec3(.15,.23,.15) * smoothstep(.83,.98,side) * (.45 + .5 * sin(v*230.));
      `;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 creek;\nuniform float currentTime;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fragment);
  };
  return material;
}

export function makeRiver() {
  const plane = new THREE.PlaneGeometry(1, EDGE * 2, 12, EDGE * 10);
  plane.rotateX(-Math.PI / 2);
  const pos = plane.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    pos.setX(i, riverX(z) + pos.getX(i) * 2 * (bankRadius(z) + .27));
    pos.setY(i, WATER_Y);
  }
  plane.computeVertexNormals();
  const phase = { value: 0 };
  const mesh = new THREE.Group();
  const river = new THREE.Mesh(plane, waterMaterial(phase, false));
  river.receiveShadow = true;
  mesh.add(river);
  const standingWater = waterMaterial(phase, true);
  const uplandWater = waterMaterial(phase, true, 0x55abb8);
  const shoalWater = waterMaterial(phase, true, 0x459787);
  shoalWater.polygonOffset = true;
  shoalWater.polygonOffsetFactor = -1;
  shoalWater.polygonOffsetUnits = -1;
  for (const basin of [LAKE, MARSH, TARN, INLET]) {
    const north = Math.max(-EDGE, basin.center[1] - basin.depth * 1.325);
    const south = Math.min(EDGE, basin.center[1] + basin.depth * 1.325);
    const surface = new THREE.PlaneGeometry(basin.width * 2.65, south - north);
    surface.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(surface, basin === TARN ? uplandWater : basin === INLET ? shoalWater : standingWater);
    water.position.set(basin.center[0], WATER_Y, (north + south) * .5);
    water.receiveShadow = true;
    mesh.add(water);
  }
  return { mesh, phase };
}
