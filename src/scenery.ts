import * as THREE from 'three';
import { BUILDINGS, type World } from './contracts';
import { makePlacedStructure, primitiveShelter } from './scenery-structures';
import { makeShelterRubble } from './scenery-event-tribes';
import { addOuterBridges, addWildLandscape, Grove, type Clearing } from './scenery-wilderness';
import { BRIDGE_Z, FARM, FISH, FOREST, HOMES, REPLANT, SQUARE, homeShape, riverX } from './world-layout';
import { bankRadius, groundY, hash, makeRiver, makeTerrain, trailDistance } from './scenery-terrain';
import { Batch, broadleaf, makeHouse, makeMasonryBasin, makeMillSails, makeSmoke, pine, setWindowLight } from './scenery-models';

const WOOD = 0x926240;
const TIMBER = 0x715238;
const PATHSTONE = 0xa5a68d;

function makeBridge(batch: Batch) {
  const center = riverX(BRIDGE_Z);
  for (let i = 0; i < 19; i++) {
    const x = (i - 9) * 0.26;
    const y = 0.025 + .14 * Math.cos(x / 2.48 * Math.PI / 2);
    const shade = new THREE.Color(0xbb8b56).multiplyScalar(.83 + hash(391, i) * .28).getHex();
    batch.box(shade, center + x, y, BRIDGE_Z, .235, 0.115, 1.92, 0, 0, -.09 * x / 2.35);
    for (const z of [-.72, .72]) batch.box(0x6d6846, center + x, y + .0575, BRIDGE_Z + z, .04, .011, .042);
    const split = (hash(i, 841) - .5) * .13;
    batch.box(i % 3 ? 0x905d39 : 0xd4ae7e, center + x + split, y + .059, BRIDGE_Z + .24 * Math.sin(i), .014, .009, .36 + hash(i, 843) * .71);
  }
  for (const z of [BRIDGE_Z - 0.91, BRIDGE_Z + 0.91]) {
    for (let i = -2; i <= 2; i++) {
      const x = center + i * 1.14;
      batch.box(TIMBER, x, .38, z, .13, .78, .13);
      batch.box(0xb18452, x, .81, z, .17, .091, .16);
      for (const y of [.548, .595, .69, .732]) {
        batch.box(y > .68 ? 0xaa8659 : 0xc59964, x, y, z, .167, .035, .162, .034);
      }
      if (i < 2) {
        batch.box(WOOD, x + .57, .65, z, 1.17, .095, .073, 0, 0, -.06 * i);
        batch.box(TIMBER, x + .57, .32, z, 1.17, .085, .075, 0, 0, -.068 * i);
      }
    }
  }
  for (const side of [-1, 1]) {
    batch.box(0xada58a, center + 2.5 * side, -0.09, BRIDGE_Z, .66, .25, 2.13);
    for (const dz of [-.98, .98]) {
      batch.add('rock', 0x8e947e, center + 2.43 * side, -.02, BRIDGE_Z + dz, .35, .24, .31, side);
    }
  }
}

function well(scene: THREE.Object3D, batch: Batch, x: number, z: number) {
  const stone = makeMasonryBasin();
  stone.position.x = x;
  stone.position.z = z;
  scene.add(stone);
  const waterTop = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .015, 10), new THREE.MeshStandardMaterial({ color: 0x527b7e, roughness: .28 }));
  waterTop.position.set(x, 0.43, z);
  scene.add(waterTop);
  const colors = [0xafad92, 0xa4a18b, 0x949782, 0xbfba9c, 0xa29d89, 0x888d7b];
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    batch.box(colors[i % colors.length], x + Math.cos(a) * .5, .45, z + Math.sin(a) * .5, .24, .14, .29, -a);
    batch.box(colors[(i + 2) % colors.length], x + Math.cos(a + .25) * .60, .11, z + Math.sin(a + .25) * .60, .16, .13, .32, -a);
  }
  for (const side of [-1, 1]) {
    batch.box(TIMBER, x + side * .49, .97, z, .12, 1.37, .12);
    batch.box(WOOD, x + side * .37, 1.35, z, .09, .40, .10, 0, 0, -side * .54);
    batch.box(0x799075, x + side * .28, 1.61, z, .67, .10, 0.98, 0, 0, -side * .44);
  }
  batch.box(TIMBER, x, 1.13, z, 1.08, .076, .076);
  batch.box(0xa99260, x, .81, z, .043, .53, .043);
  batch.add('trunk', 0x8e7151, x, .59, z, .15, .23, .15);
  for (let i = -2; i <= 2; i++) {
    batch.add('trunk', 0xb69762, x + i * .037, 1.13, z, .095, .04, .095, 0, 0, Math.PI / 2);
  }
  for (const side of [-1, 1]) {
    batch.box(0x654330, x + side * .615, 1.02, z, .08, .27, .074);
    batch.box(WOOD, x + side * .696, .93, z, .23, .067, .069);
  }
}

function fence(batch: Batch, ax: number, az: number, bx: number, bz: number) {
  const length = Math.hypot(bx - ax, bz - az);
  const angle = Math.atan2(az - bz, bx - ax);
  const n = Math.ceil(length / 1.14);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = ax + (bx - ax) * u;
    const z = az + (bz - az) * u;
    const y = groundY(x, z);
    batch.box(TIMBER, x, y + .36, z, .125, .75, .125, angle);
    batch.box(0xb68c59, x, y + .74, z, .17, .076, .165, angle);
    if (i < n) {
      const t = (i + .5) / n;
      const mx = ax + (bx - ax) * t;
      const mz = az + (bz - az) * t;
      batch.box(0xaf8354, mx, y + .51, mz, length / n + .03, .094, .084, angle);
      batch.box(WOOD, mx, y + .26, mz, length / n + .03, .08, .076, angle);
    }
  }
}

function makeFarm(base: Batch) {
  const root = new THREE.Group();
  const tint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .97, flatShading: true });
  const crops = new Batch(tint);
  const [x0, z0] = FARM;
  const z = z0 + .95;
  const x = x0 + .67;
  const latePlanting = hash(91, 459) > 0.55;
  base.box(0x90714b, x, -.066, z, 7.45, .10, 4.95);
  for (let i = 0; i < 7; i++) {
    const x1 = x - 3.11 + i * 1.02;
    base.box(i % 2 ? 0x76523c : 0x806044, x1, -.012, z, .77, .13, 4.71);
    for (let j = 0; j < 10; j++) {
      const z1 = z - 2.04 + j * 0.45;
      const h = .27 + hash(i, j) * 0.15;
      if (latePlanting ? i > 4 : i < 2) {
        for (let k = -1; k <= 1; k++) {
          crops.box(0xb6a756, x1 + k * .105, .052 + h * .38, z1 + (j % 2 ? -.054 : .09), .034, h * .89, .036, 0, .12 * k, -.16 * k);
          crops.box(0xe5c77c, x1 + k * .112, .07 + h * .82, z1 + (j % 2 ? -.08 : .075), .066, .11, .057, 0, 0, -.19 * k);
        }
      } else if (latePlanting ? i > 1 : i < 5) {
        const green = [0x6f9653, 0x96ac5e, 0x92ab54][i % 3];
        for (let k = 0; k < 5; k++) {
          const a = k * 2.399;
          crops.add('shrub', green, x1 + Math.cos(a) * .091, .12, z1 + Math.sin(a) * .091, .11, .07, .093, a);
        }
        crops.add('shrub', 0xc4c679, x1, .18, z1, .10, .085, .10);
      } else {
        crops.add('rock', j % 3 === 0 ? 0xe9964d : 0xc67f4a, x1, .13, z1, .155, .125, .15);
        crops.box(0x628053, x1, .23, z1, .048, .10, .058);
      }
    }
  }
  fence(base, x - 3.95, z + 2.58, x + 3.96, z + 2.58);
  fence(base, x + 3.96, z - 2.48, x + 3.96, z + 2.58);
  fence(base, x - 3.95, z + .42, x - 3.95, z + 2.58);
  fence(base, x - 3.95, z - 2.48, x - 3.95, z - 1.25);
  crops.commit(root);
  return { root, tint };
}

function clothStall(batch: Batch, x: number, z: number) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) batch.box(TIMBER, x + sx * .88, .91, z + sz * .55, .11, 1.84, .11);
  batch.box(WOOD, x, .77, z + .02, 1.77, .13, 1.07);
  for (let i = -3; i <= 3; i++) {
    const stripe = i % 2 === 0 ? 0xb98657 : 0xe1c594;
    batch.box(stripe, x + i * .285, 1.85, z, .283, .079, 1.28, 0, .24);
    batch.box(stripe, x + i * .285, 1.63, z + .615, .282, .20, .06);
  }
  for (let i = -2; i <= 2; i++) {
    batch.box(0x9b734a, x + i * .30, .91, z + .15, .27, .18, .46);
    for (let j = -1; j <= 1; j++) batch.add('rock', i > 0 ? 0xe7a557 : 0xb76448,
      x + i * .3 + .04 * (j % 2), 1.02, z + .15 + j * .11, .067, .055, .064);
  }
}

function lantern(batch: Batch, x: number, z: number) {
  batch.box(TIMBER, x, 0.91, z, .087, 1.83, .087);
  batch.box(TIMBER, x + .165, 1.74, z, .41, .065, .075);
  batch.box(0x655541, x + .29, 1.49, z, .24, .067, .24);
  batch.box(0xe9c479, x + .29, 1.59, z, .16, .17, .16);
  batch.box(0x5f604d, x + .29, 1.71, z, .26, .068, .24);
}

function meadow(batch: Batch, trees: THREE.Group[], groves: Grove[]) {
  const vegetation = trees.map(() => new Map<string, Grove>());
  function treesAt(band: number, x: number, z: number) {
    const tile = band === 0 ? `${Math.floor(x / 17)},${Math.floor(z / 17)}` : "fringe";
    const batches = vegetation[band];
    let batch = batches.get(tile);
    if (!batch) {
      batch = new Grove();
      batches.set(tile, batch);
    }
    return batch;
  }
  const [farmX, farmZ] = FARM;
  const [squareX, squareZ] = SQUARE;
  const landmarks = [
    [HOMES[3][0] - 1.0, HOMES[3][1] + 4.3, 3.61],
    [REPLANT[0] - 2.1, REPLANT[1] + 1.15, 3.27],
    [HOMES[0][0] + .85, HOMES[0][1] - 3.3, 3.65],
    [HOMES[2][0] + 3.7, HOMES[2][1] - 2.33, 3.71],
    [SQUARE[0] - 6.75, SQUARE[1] - 2.6, 2.79],
    [riverX(BRIDGE_Z + 5.3) - 5.15, BRIDGE_Z + 5.3, 3.61],
    [farmX - 4.2, farmZ + 3.35, 2.88],
    [farmX + 4.65, farmZ + .45, 3.10],
    [HOMES[1][0] + 3.12, HOMES[1][1] - 5.1, 3.12],
    [FOREST[0] - 0.6, FOREST[1] - 2.7, 3.17],
    [squareX - 2.2, squareZ + 9.34, 2.57],
    [farmX + 1.15, farmZ + 5.3, 2.69],
  ];
  const insideFarm = (x: number, z: number) =>
    Math.abs(x - farmX - .67) < 4.04 && Math.abs(z - farmZ - .95) < 2.62;
  const insideHome = (x: number, z: number, pad = 0) => HOMES.some(([hx, hz]) =>
    Math.abs(hx - x) < 2.03 + pad && Math.abs(hz - z) < 1.8 + pad);
  for (const [i, [cx, cz, height]] of landmarks.entries()) {
    const x = cx + (hash(i, 961) - .5) * 1.5;
    const z = cz + (hash(i, 963) - .5) * 1.5;
    if (insideFarm(x, z) || insideHome(x, z, .7) || trailDistance(x, z) < .88
      || Math.abs(x - riverX(z)) < bankRadius(z) + 1.2) continue;
    const y = groundY(x, z);
    treesAt(0, x, z).plant(x, z, tree => {
      broadleaf(tree, x, y, z, height * (.89 + hash(i, 969) * .38), 912 + i, i % 3 === 1);
      for (let branch = 0; branch < 5; branch++) {
        const angle = branch * 2.39 + i;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        tree.add('trunk', 0x705640, x + dx * .26, y + .089, z + dz * .26,
          .089, .6, .099, angle, 1.82);
        for (let n = 0; n < 3; n++) {
          const reach = .73 + hash(n + i, branch + 140) * .67;
          const px = x + dx * reach, pz = z + dz * reach;
          if (insideHome(px, pz) || trailDistance(px, pz) < .65) continue;
          const size = .12 + hash(i + n, 771) * .14;
          tree.add('shrub', [0x46744d, 0x54794a, 0x709053][n], px, groundY(px, pz) + size * .35, pz,
            size, size * .73, size, angle);
        }
      }
    });
  }
  for (let iz = 0; iz < 32; iz++) {
    for (let ix = 0; ix < 32; ix++) {
      const seed = ix * 57 + iz;
      const x = (ix - 15.5) * 2.11 + (hash(ix, iz) - .5) * 1.9;
      const z = (iz - 15.5) * 2.11 + (hash(iz, ix + 111) - .5) * 1.9;
      const hamlet = Math.abs(x - squareX + .9) + Math.max(0, Math.abs(z - squareZ + .3) - 2) * .77 < 16.3;
      if (hamlet || insideFarm(x, z) || Math.abs(x - riverX(z)) < bankRadius(z) + 1 || trailDistance(x, z) < 1.5) continue;
      if (HOMES.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 3.8)) continue;
      const ridge = x < -15 || z < -11 || x > 15 || z > 14;
      if (hash(ix + 111, iz + 77) < (ridge ? .18 : .61)) continue;
      const height = 2.25 + hash(iz + 63, ix) * (ridge ? 3.85 : 2.57);
      const veg = treesAt(seed % 5 === 0 ? 1 + seed % (trees.length - 1) : 0, x, z);
      veg.plant(x, z, tree => {
        if (hash(ix, iz + 68) > .71) broadleaf(tree, x, groundY(x, z), z, height * .75, seed);
        else pine(tree, x, groundY(x, z), z, height, seed);
      });
    }
  }

  const flowers = [0xf0db9a, 0xc68b65, 0xd6a8c9, 0xefe5c1, 0xb8b578];
  const grass = [0x8e9b5b, 0x70894f, 0x8ca76b, 0xb0a264, 0x6b885b];
  for (let i = 0; i < 1850; i++) {
    const x = (hash(i, 474) - .5) * 58;
    const z = (hash(515, i) - .5) * 51;
    const creek = Math.abs(x - riverX(z));
    if (creek < bankRadius(z) + .21 || trailDistance(x, z) < .75) continue;
    if (insideFarm(x, z) || insideHome(x, z)) continue;
    const y = groundY(x, z);
    const t = hash(i + 76, 4);
    const angle = hash(i, 58) * 6.28;
    if (t < .08) {
      const s = .15 + hash(i, 48) * .38;
      batch.add('rock', [0x9ba18b, 0x858d7f, 0xafac97][i % 3], x, y + s * .31, z, s, s * .63, s * .85, angle);
      if (t < .028) batch.add('shrub', 0x84945e, x + s * .28, y + s * .48, z - .04, s * .55, s * .33, s * .59, angle);
      continue;
    }
    const reed = creek < bankRadius(z) + .85;
    const height = reed ? .31 + t * .43 : .108 + t * .144;
    const flowering = i % 5 === 0;
    const blades = Math.abs(x) < 17 && Math.abs(z) < 17 ? 5 : 3;
    for (let n = 0; n < blades; n++) {
      const yaw = angle + n * 2.399;
      const stem = n === 0 && flowering;
      const length = height * (stem ? 1.2 : .62 + hash(n + 546, i) * .42);
      const bend = stem ? .11 : (reed ? .16 : .33) + hash(i + 1, n + 73) * (reed ? .27 : .56);
      const radius = Math.sin(bend) * length * .5;
      const dx = Math.sin(yaw) * radius, dz = Math.cos(yaw) * radius;
      const mid = Math.cos(bend) * length * .5;
      const width = stem ? .016 : reed ? .048 : .038;
      batch.box(grass[(i + n) % grass.length], x + dx, y + mid - .006, z + dz,
        width, length, .017, yaw, bend);
      if (stem) {
        const flowerY = y + mid * 2;
        const flowerX = x + dx * 2, flowerZ = z + dz * 2;
        if (reed) {
          batch.box(0x875740, flowerX, flowerY + .047, flowerZ, .046, .15, .047, yaw, .14);
        } else {
          const tint = flowers[(i / 5) % flowers.length];
          batch.box(tint, flowerX, flowerY, flowerZ, .095, .022, .048, yaw);
          batch.box(tint, flowerX, flowerY, flowerZ, .048, .023, .095, yaw);
          batch.box(0xe2a551, flowerX, flowerY + .017, flowerZ, .034, .019, .034, yaw);
        }
      }
    }
  }
  vegetation.forEach((batches, i) => {
    for (const grove of batches.values()) grove.mount(trees[i], groves);
  });
}

function renewalGrove(scene: THREE.Group) {
  const saplings: { tree: THREE.Group; stump: THREE.Group; threshold: number }[] = [];
  for (const [cx, cz] of [REPLANT, FOREST]) {
    const east = cx > 0;
    for (let i = 0; i < 8; i++) {
      const dx = (i % 3 - 1) * (east ? .96 : 1.28);
      const dz = Math.floor(i / 3) * 1.13 + (east ? .76 : 1.12);
      const x = cx + dx + (hash(i, 401) - .5) * .47;
      const z = cz + dz + (hash(i, 402) - .5) * .47;
      if (trailDistance(x, z) < .62 || Math.abs(x - riverX(z)) < bankRadius(z) + .91
        || HOMES.some(([hx, hz]) => Math.abs(hx - x) < 2.45 && Math.abs(hz - z) < 2.39)) continue;
      const y = groundY(x, z);
      const tree = new THREE.Group();
      const stump = new THREE.Group();
      tree.position.set(x, y, z);
      stump.position.copy(tree.position);
      const branches = new Batch();
      const remains = new Batch();
      if (east) broadleaf(branches, 0, 0, 0, 1.5 + hash(i, 104) * .31, i + 138, true);
      else pine(branches, 0, 0, 0, 2.52 + hash(i, 104) * .54, i + 99);
      remains.add('trunk', 0x896844, 0, .12, 0, .116, .26, .106);
      remains.box(0xba9867, 0, .258, 0, .136, .039, .126);
      branches.commit(tree);
      remains.commit(stump);
      scene.add(tree, stump);
      saplings.push({ tree, stump, threshold: 34 + (east ? i + 1 : i) * 7 });
    }
  }
  return saplings;
}

function riverProps(batch: Batch) {
  for (let i = 0; i < 130; i++) {
    const z = -28 + i * .44 + .24 * hash(i, 44);
    const side = i % 2 === 0 ? -1 : 1;
    const x = riverX(z) + side * (bankRadius(z) + .35 + (hash(i, 57) - .5) * .38);
    if (Math.abs(z - BRIDGE_Z) < 1.4) continue;
    const r = .10 + hash(i - 16, 11) * .25;
    batch.add('rock', [0x888f78, 0xaab095, 0x929e88, 0xb3b091][i % 4],
      x, groundY(x, z) + .05, z, r, r * .69, r * 1.2, hash(i, 32) * 6.28);
  }
  const pierZ = FISH[1] + .18;
  const shore = riverX(pierZ) + bankRadius(pierZ);
  for (let i = 0; i < 9; i++) {
    const x = shore + 0.68 - i * .17;
    batch.box(i % 3 === 0 ? 0xa17c56 : 0xc19b6e, x, -.033, pierZ, .155, .105, .89);
  }
  for (const z of [pierZ - .34, pierZ + .34]) {
    for (const x of [shore - .60, shore + .55]) {
      batch.box(TIMBER, x, -.15, z, .09, .61, .11);
      for (const y of [.071, .10]) batch.box(0xceb27a, x, y, z, .125, .021, .132);
    }
  }
}

function stepsAndPebbles(batch: Batch) {
  for (let i = 0, placed = 0; i < 950 && placed < 185; i++) {
    const x = (hash(i, 96) - .5) * 33;
    const z = (hash(117, i) - .5) * 30;
    if (trailDistance(x, z) >= .74 || Math.abs(x - riverX(z)) < bankRadius(z) + .6) continue;
    const scale = .04 + hash(i, 77) * .105;
    batch.add('rock', PATHSTONE, x, groundY(x, z) + .012, z, scale, .037, scale * 1.6, i);
    placed++;
  }
  for (const [i, [x, z]] of HOMES.entries()) {
    for (let j = 0; j < 4; j++) {
      const px = x + (hash(i, j) - .5) * .22;
      const pz = z + 1.73 + j * .29;
      batch.add('rock', 0xa2997e, px, groundY(px, pz) + .024, pz, .35, .081, .14, hash(j, i) * 6.2);
    }
  }
}

export function createScenery(scene: THREE.Scene) {
  const world = new THREE.Group();
  scene.add(world, makeTerrain());
  const river = makeRiver();
  scene.add(river.mesh);
  const groves: Grove[] = [];
  const updateWildLandscape = addWildLandscape(world, groves);
  addOuterBridges(world);
  const village = new Batch();
  const groundDetails = new Batch();
  const settled = new THREE.Group();
  const market = new THREE.Group();
  const legacy = new THREE.Group();
  const facilities = new THREE.Group();
  world.add(settled, market, legacy, facilities);
  const trees = Array.from({ length: 5 }, () => new THREE.Group());
  for (const tree of trees) world.add(tree);
  makeBridge(village);
  stepsAndPebbles(groundDetails);
  riverProps(groundDetails);
  meadow(groundDetails, trees, groves);
  const [squareX, squareZ] = SQUARE;
  const [farmX, farmZ] = FARM;
  const bridgeX = riverX(BRIDGE_Z);
  const amenities = new Batch();
  const stalls = new Batch();
  const legacyPlot = new Batch();
  // Keep the masonry well beside the founding hearth even after urban growth.
  well(settled, amenities, squareX + 1.57, squareZ - .84);
  clothStall(stalls, squareX + 3.88 + (hash(809, 2) - .5) * .9, squareZ + .53);
  lantern(amenities, squareX - 2.21, squareZ + 2.16);
  lantern(amenities, squareX + 2.48, squareZ + 3.44);
  lantern(amenities, bridgeX + 3.57, BRIDGE_Z + .81);
  lantern(amenities, farmX - 3.51, farmZ -.26);
  const [houseX, houseZ] = HOMES[0];
  fence(amenities, houseX - 2.27, houseZ - 1.43, houseX - 2.28, houseZ + 1.34);
  const fields = makeFarm(legacyPlot);
  village.commit(world);
  groundDetails.commit(world, false);
  amenities.commit(settled);
  stalls.commit(market);
  legacyPlot.commit(legacy);
  legacy.add(fields.root);
  const rendered = new Map<string, ReturnType<typeof makePlacedStructure>>();
  const shelterCamp = new THREE.Group();
  const shelterClan = new THREE.Group();
  world.add(shelterCamp, shelterClan);
  const saplings = renewalGrove(world);
  const arid = new THREE.Color(0xc89a57);
  const healthy = new THREE.Color(0xffffff);

  const houses = HOMES.map(([x, z], i) => {
    const { group, chimney } = makeHouse(i);
    group.position.set(x, groundY(x, z) + .096, z);
    group.rotation.y = homeShape(i).rotation;
    group.visible = false;
    world.add(group);
    const tent = primitiveShelter(i, false);
    const hut = primitiveShelter(i, true);
    for (const shelter of [tent, hut]) {
      shelter.position.set(x, groundY(x, z) + .012, z);
      shelter.rotation.y = group.rotation.y + (hash(i, 513) - .5) * .28;
    }
    shelterCamp.add(tent);
    shelterClan.add(hut);
    const debris = makeShelterRubble(world, x, z, i);
    return { group, chimney, tent, hut, debris };
  });
  const sails = makeMillSails();
  houses[2].group.add(sails);
  sails.position.set(.03, 2.91, 1.57);

  let sailAngle = 0;
  let previousTime: number | undefined;
  const smokes = houses.map(() => Array.from({ length: 5 }, () => makeSmoke()));
  smokes.forEach((puffs, i) => houses[i].group.add(...puffs));
  let currentForest: number | undefined;
  let clearingKey = '';
  return {
    update(time: number, dayLight: number, state: World) {
      const { ecology, buildings, civilization, placed, biosphere, atmosphere, weather } = state;
      const era = civilization.era;
      const communities = state.communities ?? [];
      const nextKey = placed.length + '/' + communities.length;
      if (nextKey !== clearingKey) {
        const clearings: Clearing[] = [
          ...communities.map(({ x, z }) => ({ x, z, radius: 10.8 })),
          ...placed.map(({ x, z, type }) => ({ x, z, radius: BUILDINGS[type].size + 1.4 })),
        ];
        for (const grove of groves) grove.update(clearings);
        clearingKey = nextKey;
      }
      setWindowLight(dayLight);
      river.phase.value = time;
      river.mesh.position.y = THREE.MathUtils.clamp((biosphere.surfaceWater - 65) * .0019, -.075, .062);
      updateWildLandscape(biosphere.wildPlants, ecology.forest, weather === 'snow' || weather === 'blizzard' || atmosphere.temperature < -2);
      shelterCamp.visible = era === 'camp';
      shelterClan.visible = era === 'clan';
      settled.visible = era === 'village' || era === 'town';
      market.visible = era === 'town';
      sails.visible = market.visible;
      legacy.visible = placed.some(building => building.id === 'farm-legacy');
      const ids = new Set<string>();
      for (const building of placed) {
        if (building.id === 'farm-legacy') continue;
        ids.add(building.id);
        let display = rendered.get(building.id);
        if (!display) {
          display = makePlacedStructure(building);
          rendered.set(building.id, display);
          facilities.add(display.root);
        }
        display.render(time, dayLight, state);
      }
      for (const [id, display] of rendered) {
        if (!ids.has(id)) {
          facilities.remove(display.root);
          rendered.delete(id);
        }
      }
      const dt = previousTime === undefined ? 0 : Math.max(0, time - previousTime);
      previousTime = time;
      const wind = state.climate?.windSpeed ?? 9;
      const direction = state.climate?.windDirection ?? .7;
      // The village mill turns as wind crosses its sails. Its storm brake
      // disengages the blades during high winds.
      const turning = wind > 45 ? 0 : Math.min(1.6, wind * .048) * Math.abs(Math.cos(direction));
      sailAngle = (sailAngle + dt * turning) % (Math.PI * 2);
      sails.rotation.z = sailAngle;
      currentForest = currentForest === undefined ? ecology.forest : THREE.MathUtils.lerp(currentForest, ecology.forest, .105);
      const canopy = currentForest;
      trees.forEach((tree, i) => { tree.visible = i === 0 || canopy > [0, 28, 47, 66, 84][i]; });
      for (const { tree, stump, threshold } of saplings) {
        const growth = THREE.MathUtils.clamp((canopy - threshold) / 14, 0, 1);
        tree.visible = growth > .02;
        stump.visible = !tree.visible;
        tree.scale.setScalar(.28 + .72 * growth);
      }
      // Keep crop geometry rooted while drought or rain changes its height.
      const health = THREE.MathUtils.clamp((ecology.moisture * .57 + ecology.fertility * .43) / 76, 0, 1);
      fields.root.scale.y = .47 + health * .62;
      fields.tint.color.copy(arid).lerp(healthy, health);
      const alpha = 0.12 + dayLight * 0.1;
      const structuralDamage = state.tribes?.find(tribe => tribe.id === 'moss')?.damage ?? 0;
      const collapsed = Math.max(0, Math.min(buildings - 1, Math.floor(structuralDamage / 24)));
      for (let i = 0; i < houses.length; i++) {
        const { group, chimney, tent, hut, debris } = houses[i];
        const standing = i < buildings - collapsed;
        debris.visible = i < buildings && !standing;
        group.visible = settled.visible && standing;
        tent.visible = standing;
        hut.visible = standing;
        if (!group.visible) continue;
        for (let j = 0; j < smokes[i].length; j++) {
          const phase = (time * .34 + j / smokes[i].length + i * .137) % 1;
          const puff = smokes[i][j];
          const size = .095 + phase * .27;
          puff.scale.set(size * 1.43, size * 0.83, size);
          const drift = phase * phase * Math.min(2.3, wind * .095);
          puff.position.set(chimney.x + drift * Math.sin(direction + group.rotation.y) + Math.sin(phase * 8 + i) * phase * .13,
            chimney.y + phase * 1.24, chimney.z - drift * Math.cos(direction + group.rotation.y));
          puff.rotation.y = j + phase * .85;
          puff.material.opacity = (1 - phase) * alpha * THREE.MathUtils.smoothstep(phase, 0, .15);
        }
      }
    },
  };
}
