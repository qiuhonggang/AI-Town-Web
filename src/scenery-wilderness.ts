import { Color, Group, InstancedMesh, MathUtils, MeshStandardMaterial } from 'three';
import { BRIDGES, DISTRICTS, INLET, LAKE, MAP_EDGE, MARSH, ORIGINAL_MAP_EDGE, TARN, TRIBE_SITES, frontierBiomeAt, lakeDistance, riverWidth, riverX, waterRisk } from './world-layout';
import { Batch } from './scenery-models';
import { groundY, hash, trailDistance } from './scenery-terrain';

const TILE_SIZE = 24;
const CHUNKS = MAP_EDGE * 2 / TILE_SIZE;
const OUTER_BRIDGES = BRIDGES.slice(1);
const OUTPOSTS = TRIBE_SITES.slice(1);
const pineColors = [0x46735a, 0x365d50, 0x55815d, 0x476448];
const leafColors = [0x668854, 0x739661, 0x839a5e, 0x788453];
const meadowColors = [0xa1ad69, 0xa6a360, 0xbcc085, 0xc1ac65];
const mesaColors = [0x996950, 0xb58260, 0xc49c74, 0x795a51];
const dunePlants = [0x96935c, 0xa99b68, 0xb5a574, 0x918459];
const karstStones = [0xddd3b8, 0xc0b99f, 0xa19682, 0xd0cbb7];
const basaltStones = [0x535455, 0x696966, 0x666568, 0x75746e];

export type Clearing = { x: number; z: number; radius: number };

// A tree can span dozens of instances. Retain its root so each clearing removes the
// whole tree and rebuilds only affected tiles, without creating one draw call per tree.
export class Grove {
  private root = new Group();
  private trees: { x: number; z: number; draw: (batch: Batch) => void; cleared: boolean }[] = [];
  private initialized = false;

  constructor(private material?: MeshStandardMaterial) {}

  plant(x: number, z: number, draw: (batch: Batch) => void) {
    this.trees.push({ x, z, draw, cleared: false });
  }

  mount(parent: Group, groves: Grove[]) {
    if (!this.trees.length) return;
    parent.add(this.root);
    groves.push(this);
  }

  update(clearings: Clearing[]) {
    let changed = !this.initialized;
    for (const tree of this.trees) {
      const cleared = clearings.some(area =>
        (tree.x - area.x) ** 2 + (tree.z - area.z) ** 2 < area.radius ** 2);
      if (tree.cleared !== cleared) changed = true;
      tree.cleared = cleared;
    }
    if (!changed) return;
    for (const child of this.root.children) if (child instanceof InstancedMesh) child.dispose();
    this.root.clear();
    const batch = new Batch(this.material);
    for (const tree of this.trees) if (!tree.cleared) tree.draw(batch);
    batch.commit(this.root, !this.material);
    this.initialized = true;
  }
}

function distantTree(grove: Grove, x: number, y: number, z: number, height: number, seed: number, needle: boolean, birch = false) {
  grove.plant(x, z, batch => drawDistantTree(batch, x, y, z, height, seed, needle, birch));
}

function drawDistantTree(batch: Batch, x: number, y: number, z: number, height: number, seed: number, needle: boolean, birch = false) {
  const yaw = hash(seed, 710) * Math.PI * 2;
  const radius = MathUtils.clamp(height * (birch ? .019 : needle ? .024 : .028), .06, .32);
  batch.add('trunk', birch ? 0xd0c9ab : 0x6a5c44, x, y + height * .25, z, radius, height * .52, radius, yaw);
  if (needle) {
    for (let tier = 0; tier < 4; tier++) {
      const spread = height * (.32 - tier * .061);
      batch.add('crown', pineColors[(seed + tier) % 4],
        x, y + height * (.44 + tier * .145), z, spread, height * (.48 - tier * .057), spread * .9, yaw + tier * .52);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const angle = i * 2.395 + yaw;
      const ring = i === 0 ? 0 : .26 + hash(seed, i) * .10;
      const color = birch ? [0xb3a65a, 0xa8a36b, 0x9f9d53, 0xc0a15a][(seed + i) % 4] : leafColors[(seed + i) % 4];
      batch.add('rock', color, x + height * Math.sin(angle) * ring,
        y + height * (i === 0 ? .82 : .59), z + height * Math.cos(angle) * ring,
        height * .30, height * .27, height * .29, angle);
    }
  }
}

function reeds(batch: Batch, x: number, y: number, z: number, seed: number) {
  const angle = hash(seed, 881) * Math.PI * 2;
  for (let i = -2; i <= 2; i++) {
    const h = .20 + hash(seed, i) * .63;
    batch.box(i % 2 ? 0x809151 : 0x9da35f, x + Math.sin(angle) * i * .11, y + h * .40,
      z + Math.cos(angle) * i * .12, .048, h, .039, angle, .11, i * .2);
    if (i % 2 === 0) batch.box(0xaa8456, x + Math.sin(angle) * i * .11,
      y + h * .85, z + Math.cos(angle) * i * .13, .077, .14, .068, angle);
  }
}

function addFrontierDetail(grove: Grove, plants: Batch, rocks: Batch, x: number, y: number, z: number, path: number, seed: number, roll: number) {
  const biome = frontierBiomeAt(x, z);
  if (!biome || biome.weight < .31 || path < 1.35) return false;
  const stone = .65 + hash(seed, 202) * 1.1;
  const angle = roll * 6.28;
  const hue = seed % 4;
  switch (biome.kind) {
    case 'badlands':
      if (roll > .39) {
        rocks.add('rock', mesaColors[hue], x, y + stone * .19, z, stone, stone * .43, stone * .76, angle);
        if (roll > .72) rocks.add('rock', mesaColors[(hue + 2) % 4], x - .2, y + stone * .58,
          z + .3, stone * .66, stone * .44, stone * .56, angle + .49);
      }
      break;
    case 'desert':
      if (roll > .62) {
        for (let i = 0; i < 5; i++) {
          const size = .23 + hash(seed, 240 + i) * .62;
          const heading = angle + i * 2.39;
          plants.box(dunePlants[(hue + i) % 4], x + Math.cos(heading) * size * .30, y + size * .32,
            z + Math.sin(heading) * size * .29, .064, size, .051, heading, .23, size * .43);
        }
      } else if (roll < .08) {
        rocks.add('rock', 0xb9956a, x, y + .16, z, stone * .55, .30, stone * .34, angle);
      }
      break;
    case 'karst':
      if (roll > .39) {
        const height = stone * (roll > .7 ? 3.7 : 1.8);
        rocks.add('rock', karstStones[hue], x, y + height * .37, z, stone * .64, height * .73, stone * .51, angle, .09);
        if (roll > .65) rocks.add('rock', karstStones[(hue + 1) % 4], x + stone * .83, y + height * .14,
          z - stone * .38, stone * .44, height * .35, stone * .39, angle + .58);
      } else if (roll < .13) distantTree(grove, x, y, z, 2.7 + roll * 6, seed, false);
      break;
    case 'snowfield':
      if (roll > .4) rocks.add('rock', y > 9 ? 0xb6b6a8 : 0x8d9b97, x, y + stone * .28, z,
        stone, stone * .60, stone * .73, angle, .28);
      else if (y < 6 && roll < .24) distantTree(grove, x, y, z, 2.6 + roll * 5, seed, true);
      break;
    case 'coast': {
      const shore = lakeDistance(x, z, INLET);
      if (shore < .28 && roll < .49) reeds(plants, x, y, z, seed);
      else if (roll > .48) rocks.add('rock', hue % 2 ? 0xb5aa8c : 0x9e947b, x, y + .08, z,
        stone * .65, stone * .21, stone * .54, angle);
      break;
    }
    case 'basalt':
      if (roll > .29) {
        for (let i = 0; i < 4; i++) {
          const offsetX = x + Math.cos(angle + i * 2.39) * i * .44;
          const offsetZ = z + Math.sin(angle + i * 2.39) * i * .44;
          const height = stone * (1.4 - i * .24);
          rocks.add('trunk', basaltStones[(hue + i) % 4], offsetX, groundY(offsetX, offsetZ) + height * .47,
            offsetZ, stone * .46, height, stone * .47, angle);
        }
      }
      break;
  }
  return true;
}

export function addWildLandscape(scene: Group, groves: Grove[]) {
  const full = new Color(0xffffff);
  const parched = new Color(0xc9af77);
  const frosted = new Color(0xb5c0c5);
  const foliage = new MeshStandardMaterial({ color: 0xffffff, roughness: .99, flatShading: true });
  const marginal: Group[] = [];
  const ridge = DISTRICTS[2].position;
  const prairie = DISTRICTS[3].position;
  const mesa = DISTRICTS[4].position;
  const ravine = DISTRICTS[5].position;
  const frost = DISTRICTS[6].position;
  const birch = DISTRICTS[7].position;
  const pass = DISTRICTS[11].position;
  const shoals = DISTRICTS[12].position;
  const batches = new Map<string, { grove: Grove; plants: Batch; undergrowth: Batch; rocks: Batch }>();
  for (let iz = 0; iz < CHUNKS; iz++) {
    for (let ix = 0; ix < CHUNKS; ix++) {
      const offsetX = -MAP_EDGE + ix * TILE_SIZE, offsetZ = -MAP_EDGE + iz * TILE_SIZE;
      const inner = offsetX >= -72 && offsetX < 72 && offsetZ >= -72 && offsetZ < 72;
      const frontier = offsetX < -120 || offsetX >= 120 || offsetZ < -120 || offsetZ >= 120;
      const extension = offsetX < -ORIGINAL_MAP_EDGE || offsetX >= ORIGINAL_MAP_EDGE
        || offsetZ < -ORIGINAL_MAP_EDGE || offsetZ >= ORIGINAL_MAP_EDGE;
      const key = inner ? `inner-${ix}-${iz}`
        : frontier ? `frontier-${Math.floor(ix / 3)}-${Math.floor(iz / 3)}`
        : `outer-${ix >> 1}-${iz >> 1}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = { grove: new Grove(foliage), plants: new Batch(foliage), undergrowth: new Batch(foliage), rocks: new Batch() };
        batches.set(key, batch);
      }
      const { grove, plants, undergrowth, rocks } = batch;
      const densityPerSide = inner ? 9 : extension ? 3 : frontier ? 4 : 6;
      for (let j = 0; j < densityPerSide; j++) {
        for (let i = 0; i < densityPerSide; i++) {
          const seedOffset = frontier ? 1221 : 137;
          const dx = inner ? (offsetX + 72) / TILE_SIZE * 9 + i : seedOffset + (offsetX + 120) / TILE_SIZE * densityPerSide + i;
          const dz = inner ? (offsetZ + 72) / TILE_SIZE * 9 + j : seedOffset + (offsetZ + 120) / TILE_SIZE * densityPerSide + j;
          const seed = dx * 127 + dz * 47;
          const x = offsetX + (i + .18 + .64 * hash(dx + 98, dz)) * TILE_SIZE / densityPerSide;
          const z = offsetZ + (j + .18 + .64 * hash(dx, dz + 77)) * TILE_SIZE / densityPerSide;
          // Keep the existing close-up vegetation and pixel clutter in the village.
          if (Math.max(Math.abs(x), Math.abs(z)) < 29.3) continue;
          if (OUTPOSTS.some(site => Math.hypot(x - site.x, z - site.z) < 13.4)) continue;
          const bank = Math.abs(x - riverX(z)) - riverWidth(z);
          const lake = z > 76 ? lakeDistance(x, z, MARSH) : lakeDistance(x, z);
          if (bank < .31 || lake < .015) continue;
          if (extension && waterRisk(x, z)) continue;
          const path = trailDistance(x, z);
          const y = groundY(x, z);
          const roll = hash(dx + 77, dz + 48);
          if (extension && addFrontierDetail(grove, plants, rocks, x, y, z, path, seed, roll)) continue;
          const high = Math.hypot(x - ridge[0], z - ridge[1]);
          const open = Math.hypot(x - prairie[0], z - prairie[1]);
          const dry = Math.hypot(x - mesa[0], z - mesa[1]);
          const snowPass = z < -120 && Math.hypot(x - pass[0], z - pass[1]) < 45;
          const alpine = snowPass || z < -70 && Math.hypot(x - frost[0], z - frost[1] + 6) < 33;
          const rockShore = z > 120 && Math.hypot(x - shoals[0], z - shoals[1]) < 28;
          const canyon = x < -70 && Math.hypot(x - ravine[0], z - ravine[1]) < 24;
          const silver = x > 70 && Math.hypot(x - birch[0], z - birch[1]) < 27;
          const fen = z > 76 && (lake < .49 || bank < 6.5);
          const aroundLake = Math.hypot(x - LAKE.center[0], z - LAKE.center[1]) < 25;
          const density = .46 + .23 * Math.sin(x * .123 + Math.cos(z * .16)) * Math.cos(z * .096);
          if (path < .93) {
            if (roll > .74) {
              const size = .12 + hash(seed, 23) * .22;
              rocks.add('rock', 0xaaa087, x, y + .023, z, size, .067, size * .74, roll);
            }
          } else if (bank < 1.5 || lake < .13 || fen) {
            if (roll > .33) reeds(roll < .53 ? undergrowth : plants, x, y, z, seed);
            if (roll > .73) rocks.add('rock', 0xa39e8a, x - .3, y + .15, z + .15, .54, .34, .48, roll);
          } else if (rockShore && roll < .73) {
            const size = .43 + hash(seed, 711) * 1.38;
            rocks.add('rock', roll > .39 ? 0xab9f86 : 0x8e9283, x, y + size * .13, z, size * 1.18, size * .46, size * .88, roll * 6);
          } else if ((alpine && (y > 9 || roll > .65)) || canyon) {
            const size = .44 + hash(seed, 422) * (canyon ? 1.88 : 1.23);
            if (roll > .17) rocks.add('rock', alpine && y > 11 ? 0xb5b3a5 : 0x918e80,
              x, y + size * .32, z, size * .86, size * .78, size * .67, roll * 6.28, roll * .46);
            else if (y < 12) distantTree(grove, x, y, z, 2.3 + roll * 6, seed, true);
          } else if (silver && roll < .77 && path > 1.33) {
            distantTree(grove, x, y, z, 3.4 + hash(seed, 28) * 2.3, seed, false, true);
          } else if (dry < 24 && (roll < .55 || y > 7.8)) {
            const rock = (dry < 12 ? .85 : .48) + hash(seed, 117) * (dry < 13 ? 1.63 : .78);
            rocks.add('rock', mesaColors[seed % 4], x, y + rock * .25, z, rock, rock * .60, rock * .80, roll * 6.28);
            if (rock > 2.1) rocks.add('rock', mesaColors[(seed + 1) % 4],
              x + rock * .13, y + rock * .86, z, rock * .63, rock * .48, rock * .63, roll);
          } else if (open < 22 || high < 8 && y > 9) {
            if (open > 14 && roll > .87) distantTree(grove, x, y, z, 2.9 + hash(seed, 490) * 1.4, seed, false);
            if (roll < .73) {
              const grasses = roll < .27 ? undergrowth : plants;
              for (let n = 0; n < 3; n++) {
                const t = hash(seed, n + 2), h = .19 + t * .32;
                grasses.box(meadowColors[(seed + n) % 4], x + .33 * (n - 1), y + h * .45, z + .16 * n,
                  .056, h, .06, t, -.11, t * .46 - .23);
                if (t > .53) grasses.box(n % 2 ? 0xf3df9b : 0xce9d91, x + .33 * (n - 1), y + h * .96,
                  z + .14 * n, .081, .06, .088, roll);
              }
            }
          } else if (roll < (high < 28 ? density + .22 : aroundLake ? density + .06 : density) && path > 1.33) {
            const mature = extension && !aroundLake && path > 3 && hash(seed, 322) < .22;
            const height = mature ? 8.4 + hash(seed, 119) * 4.4
              : (high < 25 ? 3.4 : 2.64) + hash(seed, 119) * (high < 28 ? 3.88 : 2.59);
            distantTree(grove, x, y, z, height, seed, mature || high < 25 || !aroundLake && hash(seed, 37) > .24);
          } else if (roll > .83) {
            const size = .18 + hash(seed, 19) * .87;
            rocks.add('rock', stoneFor(x, z), x, y + size * .25, z, size, size * .46, size * .7, roll * 6.28);
          }
        }
      }
    }
  }
  for (const [key, { grove, plants, undergrowth, rocks }] of batches) {
    const chunk = new Group();
    chunk.name = `wilderness-${key}`;
    const patch = new Group();
    grove.mount(chunk, groves);
    plants.commit(chunk, false);
    rocks.commit(chunk, false);
    undergrowth.commit(patch, false);
    if (patch.children.length) {
      chunk.add(patch);
      marginal.push(patch);
    }
    scene.add(chunk);
  }

  const trailMarks = new Batch();
  const southLakeZ = LAKE.center[1] + LAKE.depth * 1.06;
  const x = LAKE.center[0] + 1.3;
  const y = groundY(x, southLakeZ);
  const sand = 0xb69a71;
  // A low timber landing makes the lake a useful landmark at the overview scale.
  for (let i = 0; i < 16; i++) {
    const z = southLakeZ + .68 - i * .22;
    trailMarks.box(i % 3 ? sand : 0x987451, x, y + .07, z, 2.15, .12, .208);
    if (i % 4 === 0) for (const side of [-1, 1]) {
      trailMarks.box(0x75543c, x + side * .94, y - .17, z, .135, 1.21, .12);
    }
  }
  const [marshX, marshZ] = MARSH.center;
  const marshBank = marshZ - MARSH.depth * 1.07;
  for (let i = 0; i < 21; i++) {
    const z = marshBank - .78 + i * .21;
    const x = marshX + Math.sin(i * .16) * .32;
    trailMarks.box(i % 3 ? 0xb19a77 : 0x8e7758, x, Math.max(.18, groundY(x, z)) + .075, z,
      1.66, .11, .197, Math.cos(i * .16) * .12);
    if (i % 4 === 0) for (const side of [-1, 1]) {
      trailMarks.box(0x73543d, x + side * .72, -.11, z, .13, 1.32, .13);
    }
  }
  for (const { position, id } of DISTRICTS) {
    if (id === 'village' || id === 'lake' || id.endsWith('-tribe')) continue;
    const [focusX, focusZ] = position;
    const size = id === 'mesa' ? 1.35 : 1;
    // The bay marker identifies the water, while its cairn stays on the shore.
    const postX = focusX - (id === 'tidal-bay' ? INLET.width + 4 : id === 'ridge' ? 5 : 3.7), postZ = focusZ + 1.3;
    const h = groundY(postX, postZ);
    for (let i = 0; i < 4; i++) {
      trailMarks.add('rock', id === 'mesa' ? mesaColors[i] : stoneFor(postX, postZ),
        postX - .08 * i, h + (.19 + i * .31) * size, postZ + .03 * i,
        (.80 - .129 * i) * size, (.40 - .04 * i) * size, (.58 - .10 * i) * size, i * .6);
    }
  }
  const tarnRoadX = TARN.center[0] - TARN.width - 2.1;
  const tarnRoadZ = TARN.center[1] + 1.35;
  for (let i = 0; i < 14; i++) {
    const x = tarnRoadX + i * .23;
    const h = Math.max(.05, groundY(tarnRoadX, tarnRoadZ) + .09);
    trailMarks.box(i % 4 ? 0x937e67 : 0xad9376, x, h, tarnRoadZ, .21, .11, 1.4);
    if (i % 4 === 0) for (const side of [-1, 1]) {
      trailMarks.box(0x6e6156, x, (h - .75) * .5, tarnRoadZ + side * .60, .13, h + .76, .13);
    }
  }
  trailMarks.commit(scene, false);
  return (plants: number, forest: number, frost: boolean) => {
    const health = MathUtils.clamp((plants * .72 + forest * .28) / 74, 0, 1);
    foliage.color.copy(parched).lerp(full, health).lerp(frosted, frost ? .67 : 0);
    for (const [i, patch] of marginal.entries()) patch.visible = plants > 20 + i % 7 * 4;
  };
}

function stoneFor(x: number, z: number) {
  return [0x8d8f80, 0xa09e88, 0x777c70][Math.floor(hash(x * 7, z * 7) * 3) % 3];
}

function bridgeProfile(z: number) {
  const x = riverX(z);
  const half = riverWidth(z) + .94;
  const westHeight = Math.max(.08, groundY(x - half, z) + .06);
  const eastHeight = Math.max(.08, groundY(x + half, z) + .06);
  const top = (side: number) => {
    const t = Math.max(0, Math.min(1, .5 + side / (2 * half)));
    return westHeight * (1 - t) + eastHeight * t + .30 * Math.sin(t * Math.PI);
  };
  return { x, half, top };
}

export function outerBridgeDeck(x: number, z: number) {
  const axis = OUTER_BRIDGES.find(center => Math.abs(z - center) < .83);
  if (axis === undefined) return undefined;
  const span = bridgeProfile(axis);
  const offset = x - span.x;
  return Math.abs(offset) <= span.half ? span.top(offset) : undefined;
}

export function addOuterBridges(scene: Group) {
  // Height is calculated from both banks, so the approach meets the generated terrain.
  const batch = new Batch();
  for (const z of OUTER_BRIDGES) {
    const span = bridgeProfile(z);
    const boards = Math.ceil(span.half * 2 / .26);
    for (let i = 0; i < boards; i++) {
      const offset = -span.half + (i + .5) * span.half * 2 / boards;
      const y = span.top(offset);
      const angle = Math.atan2(span.top(offset + .13) - span.top(offset - .13), .26);
      batch.box(i % 4 ? 0xb38b5f : 0xa3784e, span.x + offset, y - .056, z,
        span.half * 2 / boards * .95, .113, 1.83, 0, 0, angle);
      if (i % 5 === 0) for (const side of [-1, 1]) {
        batch.box(0x73533b, span.x + offset, y + .30, z + side * .84, .096, .82, .115);
        batch.box(0xc19662, span.x + offset, y + .75, z + side * .84, .143, .073, .143);
      }
      if (i < boards - 1) for (const side of [-1, 1]) {
        batch.box(0x956944, span.x + offset, y + .62, z + side * .84,
          span.half * 2 / boards * 1.065, .075, .098, 0, 0, angle);
      }
    }
    for (const offset of [-span.half * .48, span.half * .48]) {
      for (const side of [-1, 1]) {
        const y = span.top(offset);
        batch.box(0x77533c, span.x + offset, (y - .85) / 2, z + side * .69, .155, y + .85, .16);
      }
    }
  }
  batch.commit(scene);
}
