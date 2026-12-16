import * as THREE from 'three';
import { hash } from './scenery-terrain';
import { homeShape } from './world-layout';

const shapes = {
  cube: new THREE.BoxGeometry(1, 1, 1),
  trunk: new THREE.CylinderGeometry(0.65, 1, 1, 6),
  crown: new THREE.CylinderGeometry(0.11, 1, 1, 7),
  rock: new THREE.IcosahedronGeometry(1, 0),
  shrub: new THREE.IcosahedronGeometry(1, 1),
};
type Shape = keyof typeof shapes;
type Transform = {
  shape: Shape;
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  color: number;
  rx: number; ry: number; rz: number;
};

const matt = new THREE.MeshStandardMaterial({ roughness: 0.99, flatShading: true });
const glow = new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.82, emissive: 0xe68e32, emissiveIntensity: 0.4,
});

// A small repeatable grain adds a second level of detail to timber, hides and tiles.
// Linear mipmaps keep the small flecks quiet when the camera leaves the settlement.
function grainTexture() {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    const streak = hash(row, 245);
    for (let col = 0; col < size; col++) {
      const i = (row * size + col) * 4;
      const split = hash(row + 146, Math.floor(col / 5));
      const level = 218 + Math.floor(streak * 14 + hash(col, row + 29) * 21) - (split < .07 ? 36 : 0);
      pixels.set([level, level, level, 255], i);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const grain = grainTexture();
export const crafted = new THREE.MeshStandardMaterial({ map: grain, roughness: .97, flatShading: true });

export function setWindowLight(daylight: number) {
  glow.emissiveIntensity = .10 + 1.33 * (1 - THREE.MathUtils.smoothstep(daylight, .18, .72));
}

export class Batch {
  private objects: Transform[] = [];

  constructor(private readonly material = matt) {}

  add(shape: Shape, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) {
    this.objects.push({ shape, color, x, y, z, sx, sy, sz, rx, ry, rz });
  }

  box(color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) {
    this.add('cube', color, x, y, z, sx, sy, sz, ry, rx, rz);
  }

  commit(root: THREE.Object3D, shadows = true) {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const name of Object.keys(shapes) as Shape[]) {
      const items = this.objects.filter(({ shape }) => shape === name);
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(shapes[name], this.material, items.length);
      items.forEach((t, index) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.scale.set(t.sx, t.sy, t.sz);
        dummy.rotation.set(t.rx, t.ry, t.rz, 'YXZ');
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, tint.setHex(t.color));
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
}

const ROOFS = [0xb16341, 0x678783, 0xa49455, 0x985748, 0x5e786b, 0xb18959, 0x746e8a];
const PLASTER = [0xf0cf94, 0xd8cb9d, 0xe6bd83, 0xebd6a3, 0xd2bc80, 0xe9d6af, 0xceb978];
const TIMBER = 0x644b37;
const WOOD = 0x976845;
const STONE = 0x8e8a76;
const RECESS = 0x376064;

export function makeHouse(index: number) {
  const seed = index * 71;
  const paletteOffset = Math.floor(hash(421, 882) * ROOFS.length);
  const skin = (index * 3 + paletteOffset) % ROOFS.length;
  const { width: w, depth: d } = homeShape(index);
  const h = 2.25 + ((index + 1) % 3) * 0.12;
  const ridge = 1.28 + (index % 3) * 0.13;
  const foundation = 0.3;
  const halfRoof = w * 0.5 + 0.29;
  const slope = Math.atan2(ridge, halfRoof);
  const roofLength = Math.hypot(ridge, halfRoof);
  const roof = new THREE.Color(ROOFS[skin]);
  const color = new THREE.Color();
  const group = new THREE.Group();
  group.name = `dwelling/${index}`;
  const batch = new Batch(crafted);
  const windows = new Batch(glow);
  const eave = h + foundation;
  const walls = new THREE.Shape();
  walls.moveTo(-w / 2, foundation);
  walls.lineTo(w / 2, foundation);
  walls.lineTo(w / 2, eave - 0.08);
  walls.lineTo(0, eave + ridge - 0.16);
  walls.lineTo(-w / 2, eave - 0.08);
  walls.closePath();
  const shellGeometry = new THREE.ExtrudeGeometry(walls, { depth: d, bevelEnabled: false });
  shellGeometry.translate(0, 0, -d / 2);
  const shell = new THREE.Mesh(shellGeometry, new THREE.MeshStandardMaterial({ color: PLASTER[skin], roughness: 1, map: grain }));
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);

  batch.box(STONE, 0, 0.12, 0, w + 0.11, 0.34, d + 0.11);
  for (const side of [-1, 1]) {
    const front = side * (d * 0.5 + 0.037);
    batch.box(TIMBER, 0, foundation + 0.03, front, w + 0.06, 0.14, 0.12);
    batch.box(TIMBER, 0, eave - 0.17, front, w, 0.14, 0.12);
    batch.box(TIMBER, 0, eave + 0.43, front, 0.12, 1.04, 0.12);
    for (const j of [-1, 1]) {
      batch.box(TIMBER, j * (w / 2 - 0.07), foundation + h * 0.5 - 0.06, front, 0.16, h + 0.03, 0.13);
      batch.box(TIMBER, j * (w / 2 - 0.45), eave - 0.49, front, 0.11, 0.94, 0.13, 0, 0, -j * 0.66);
      batch.box(TIMBER, j * w * 0.24, eave + ridge * 0.47 - 0.04, front, roofLength - 0.2, 0.14, 0.13, 0, 0, -j * slope);
    }
    for (let i = -2; i <= 2; i++) {
      const c = color.setHex(0xa39a79).multiplyScalar(0.78 + 0.34 * hash(seed + side, i)).getHex();
      batch.box(c, i * w / 5, 0.12, front, w / 5 - 0.056, 0.16, 0.073);
    }
  }

  // Continue the half-timber frame around the side walls and beneath the eaves.
  for (const side of [-1, 1]) {
    const sx = side * w * .5;
    batch.box(TIMBER, sx, foundation + .035, 0, .13, .16, d + .1);
    batch.box(TIMBER, sx, eave - .18, 0, .14, .15, d + .17);
    for (let i = -2; i <= 2; i++) {
      const beamZ = i * d / 4.5;
      batch.box(WOOD, sx + side * .12, eave - .095, beamZ, .46, .13, .14);
      batch.box(0xc2986a, sx + side * .35, eave - .095, beamZ, .025, .1, .11);
    }
    for (const dz of [-1, 1]) {
      batch.box(TIMBER, sx, foundation + h / 2, dz * (d / 2 - .1), .135, h, .17);
      batch.box(TIMBER, sx, eave - .44, dz * (d / 2 - .31), .105, .78, .12, 0, dz * .63);
    }
  }

  // Roof panels underneath the hand-laid shingle courses.
  for (const side of [-1, 1]) {
    batch.box(ROOFS[skin], side * halfRoof * 0.5, eave + ridge * 0.5, 0, roofLength + 0.13, 0.19, d + 0.67, 0, 0, -side * slope);
    const rows = 7;
    const tiles = Math.round((d + 0.7) / 0.36);
    const cell = (d + 0.65) / tiles;
    for (let row = 0; row < rows; row++) {
      const k = (row + 0.49) / rows;
      for (let j = 0; j <= tiles; j++) {
        const center = (j + 0.5 * (row % 2)) * cell - (d + 0.67) * 0.5;
        const a = Math.max(-(d + 0.67) * .5, center - cell * 0.5);
        const b = Math.min((d + 0.67) * .5, center + cell * 0.5);
        if (b - a < 0.06) continue;
        const variation = 0.72 + 0.58 * hash(row * 31 + seed, j * 17 + side);
        batch.box(color.copy(roof).multiplyScalar(variation).getHex(), side * halfRoof * k, eave + ridge * (1 - k) + 0.108,
          (a + b) * 0.5, roofLength / rows * .98, 0.08, b - a - 0.024, 0, 0, -side * slope);
      }
    }
  }
  const ridgeTiles = Math.ceil((d + .78) / .36);
  const ridgeStep = (d + .78) / ridgeTiles;
  for (let i = 0; i < ridgeTiles; i++) {
    const z = (i + .5) * ridgeStep - (d + .78) / 2;
    const cap = color.copy(roof).multiplyScalar(1.08 + hash(i, seed + 26) * .27).getHex();
    batch.box(cap, 0, eave + ridge + .15, z, .21, .16, ridgeStep - .01, 0, .04);
    batch.box(0x704530, 0, eave + ridge + .16, z - ridgeStep * .44, .224, .18, .021);
  }
  for (const z of [-d / 2 - 0.35, d / 2 + 0.35]) {
    for (const side of [-1, 1]) batch.box(0x6f4936, side * halfRoof * 0.5, eave + ridge * 0.5, z,
      roofLength + .12, .18, .13, 0, 0, -side * slope);
  }
  const chimneyX = -w * 0.20;
  const chimneyZ = -d * 0.25;
  const chimneyY = eave + ridge * 0.75;
  batch.box(0xa4866b, chimneyX, chimneyY + 0.3, chimneyZ, 0.48, 1.02, 0.48);
  for (let i = 0; i < 4; i++) {
    const y = chimneyY + .10 + i * .18;
    batch.box(0x8d705a, chimneyX, y, chimneyZ, .496, .017, .496);
    batch.box(0xc99d70, chimneyX + .087 * (i % 2 ? 1 : -1), y + .084, chimneyZ + .242, .17, .13, .018);
    batch.box(0x845740, chimneyX + .242, y + .09, chimneyZ + .1 * (i % 2 ? -1 : 1), .025, .096, .18);
  }
  batch.box(0x776958, chimneyX, chimneyY + 0.83, chimneyZ, 0.63, 0.16, 0.63);
  batch.box(0x4d4c41, chimneyX, chimneyY + 0.92, chimneyZ, 0.36, 0.055, 0.36);

  function window(cx: number, y: number, z: number, side = false, tiny = false) {
    const width = tiny ? 0.40 : 0.62;
    const height = tiny ? 0.46 : 0.71;
    const scale = tiny ? 0.72 : 1;
    const turn = side ? Math.PI / 2 : 0;
    const px = side ? z : cx;
    const pz = side ? cx : z;
    batch.box(TIMBER, px, y, pz, width + 0.13, height + 0.12, 0.13, turn);
    const inset = pz + (side ? 0 : 0.084);
    const ix = px + (side ? 0.084 : 0);
    windows.box(tiny ? 0xf9ad58 : 0xfac777, ix, y, inset, width - 0.05, height - 0.05, 0.047, turn);
    batch.box(RECESS, ix + (side ? 0.04 : 0), y, inset + (side ? 0 : 0.04), width - 0.04, 0.064, 0.042, turn);
    batch.box(RECESS, ix + (side ? 0.04 : 0), y, inset + (side ? 0 : 0.04), 0.064, height - 0.04, 0.042, turn);
    batch.box(0xd4ac75, ix, y - height * 0.54, inset, width + 0.21 * scale, 0.095, 0.19, turn);
  }
  const front = d / 2 + 0.06;
  window(-w * 0.29, 1.4, front);
  window(w * 0.30, 1.49, front);
  window(0, eave + 0.40, front, false, true);
  window(-d * 0.20, 1.50, w * 0.5 + 0.05, true);
  window(d * 0.20, 1.38, w * 0.5 + 0.05, true);
  const doorX = index === 2 ? -0.28 : 0.10;
  const doorHeight = 1.86, doorWidth = .82;
  const doorY = foundation + doorHeight / 2;
  batch.box(TIMBER, doorX, doorY, front + .035, doorWidth + .13, doorHeight + .12, .14);
  batch.box(index % 2 ? 0x557268 : WOOD, doorX, doorY, front + .12, doorWidth, doorHeight, .05);
  for (let i = -1; i <= 1; i++) {
    batch.box(TIMBER, doorX + i * .20, doorY, front + .152, .023, doorHeight - .065, .017);
  }
  for (const bandY of [foundation + .31, foundation + doorHeight - .33]) {
    batch.box(0x4b4136, doorX - .25, bandY, front + .17, .35, .068, .027);
    for (const offset of [-.37, -.15]) batch.box(0xad9768, doorX + offset, bandY, front + .189, .028, .028, .02);
  }
  batch.box(0xcaa570, doorX, foundation + doorHeight + .087, front + .14, 1.07, .135, .21);
  batch.box(0x624535, doorX, foundation + doorHeight + .175, front + .22, 1.16, .086, .44, 0, .14);
  batch.box(0x443929, doorX + .25, 1.06, front + .17, .116, .177, .026);
  batch.box(0xe1bf6d, doorX + .25, 1.06, front + .203, .073, .061, .052);
  batch.box(STONE, doorX, .06, front + .39, 1.08, .16, .61);
  batch.box(0xb9a786, doorX, .18, front + .27, .99, .13, .43);
  const shutter = index % 2 === 0 ? 0x556f61 : 0x974c37;
  for (const edge of [-1, 1]) {
    const x = w * .30 + edge * .434;
    for (let n = 0; n < 5; n++) {
      batch.box(n % 2 ? shutter : WOOD, x, 1.49 + (n - 2) * .145, front + .117, .111, .124, .078, edge * .38);
    }
    batch.box(TIMBER, x + .075 * edge, 1.49, front + .143, .041, .754, .041);
  }
  const flowers = [0xe3a281, 0xd98b75, 0xf2ca6f, 0xffd797];
  batch.box(WOOD, -w * 0.29, 1.00, front + 0.15, 0.69, .16, 0.24);
  for (let i = 0; i < 6; i++) {
    batch.add('shrub', 0x557951, -w * .29 + (i - 2.5) * .10, 1.12, front + .18, .10, .10, .10);
    batch.box(flowers[i % flowers.length], -w * .29 + (i - 2.5) * .10, 1.2 + .05 * (i % 2), front + .25, .088, .078, .07);
  }
  batch.commit(group);
  windows.commit(group, false);
  return { group, chimney: new THREE.Vector3(chimneyX, chimneyY + 0.98, chimneyZ) };
}

export function pine(batch: Batch, x: number, y: number, z: number, size: number, seed: number) {
  const a = 0x32624e;
  const b = 0x3d7456;
  const c = 0x5c885f;
  const color = new THREE.Color();
  const yaw = hash(seed, 91) * 6.28;
  const tint = 0.8 + hash(seed, 18) * 0.42;
  batch.add('trunk', 0x746146, x, y + size * .25, z, size * .056, size * .51, size * .056, yaw);
  for (let layer = 0; layer < 4; layer++) {
    const width = (0.31 - layer * 0.059) * size;
    const h = (0.48 - layer * 0.066) * size;
    const mid = y + (0.46 + layer * 0.116) * size;
    batch.add('crown', color.setHex([a, b, c, c][layer]).multiplyScalar(tint).getHex(),
      x, mid, z, width, h, width * 0.93, yaw + layer * .35);
    // Little tier ends keep tree silhouettes irregular.
    if (size > 2.8) {
      for (let branch = 0; branch < 3; branch++) {
        const angle = yaw + branch * Math.PI * 2 / 3 + layer * .75;
        batch.add('crown', color.setHex([a, b, c, c][layer]).multiplyScalar(tint * (0.85 + branch * 0.07)).getHex(),
          x + Math.cos(angle) * width * .56, mid - h * 0.17, z + Math.sin(angle) * width * .56,
          width * .56, h * .57, width * .51, angle);
      }
    }
  }
}

export function broadleaf(batch: Batch, x: number, y: number, z: number, size: number, seed: number, orchard = false) {
  batch.add('trunk', 0x775d41, x, y + size * .27, z, size * .061, size * .54, size * .058, 0, -.12);
  for (const dir of [-1, 1]) {
    batch.add('trunk', 0x806446, x + dir * size * .10, y + size * .43, z,
      size * .043, size * .40, size * .038, 0, .16, -dir * .47);
  }
  const pool = orchard ? [0x58834b, 0x7f9854, 0x99a55a] : [0x486e51, 0x648b56, 0x819a60];
  const color = new THREE.Color();
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.399;
    const ring = i === 0 ? 0 : (.19 + hash(seed + i, 99) * 0.17) * size;
    const y0 = size * (i === 0 ? .87 : .52 + hash(seed + i, 31) * .32);
    const width = size * (.17 + hash(seed + i, 57) * .098);
    batch.add('shrub', color.setHex(pool[i % pool.length]).multiplyScalar(0.8 + hash(seed, i) * .32).getHex(),
      x + Math.cos(angle) * ring, y + y0, z + Math.sin(angle) * ring,
      width, width * .84, width * .89, angle);
    if (orchard && i % 2 === 0) {
      batch.add('rock', 0xdc7753, x + Math.cos(angle) * (ring + width * .7), y + y0 - width * .35, z + Math.sin(angle) * (ring + width * .7),
        size * .045, size * .041, size * .045);
    }
  }
}

export function makeSmoke() {
  const material = new THREE.MeshBasicMaterial({ color: 0xd5d6ba, transparent: true, opacity: 0.21, depthWrite: false });
  const mesh = new THREE.Mesh(shapes.shrub, material);
  mesh.renderOrder = 2;
  return mesh;
}

export function makeMillSails() {
  const sails = new THREE.Group();
  const batch = new Batch(crafted);
  for (let i = 0; i < 4; i++) {
    const step = new THREE.Group();
    const pieces = new Batch(crafted);
    pieces.box(0x694c36, 0, 0.94, 0, 0.12, 1.91, 0.12);
    pieces.box(0xd9c7a0, 0.25, 1.36, 0.02, 0.43, 0.88, 0.052);
    for (let n = 0; n < 4; n++) pieces.box(0xae9062, 0.25, 0.93 + n * 0.26, 0.055, 0.48, 0.049, .074);
    pieces.box(0xb49771, .46, 1.35, 0.06, .055, .89, .077);
    pieces.box(0x895238, .25, 1.69, .09, .43, .105, .039);
    pieces.box(0x805d38, .247, 1.37, .095, .052, .98, .04, 0, 0, -.45);
    pieces.commit(step);
    step.rotation.z = Math.PI * i / 2;
    sails.add(step);
  }
  batch.box(0x71533c, 0, 0, -.08, .36, .36, .48);
  batch.commit(sails);
  return sails;
}

export function makeMasonryBasin() {
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(.57, .65, .43, 10), new THREE.MeshStandardMaterial({ color: 0x949383, roughness: 1 }));
  basin.position.y = .19;
  basin.receiveShadow = basin.castShadow = true;
  return basin;
}
