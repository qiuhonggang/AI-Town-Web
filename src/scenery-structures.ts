import * as THREE from 'three';
import type { PlacedBuilding, World } from './contracts';
import { Batch, crafted, makeSmoke } from './scenery-models';
import { groundY, hash } from './scenery-terrain';

const stone = [0x7d7770, 0xa19a83, 0x928875];
const bark = 0x63452f;
const sapwood = 0xa78358;
const thatch = [0x98925a, 0xb29b62, 0x887b48, 0xbcaa6c];
const hide = [0xceaf7f, 0xaa7b52, 0xad915f, 0xd2ae78];
const emberMaterial = new THREE.MeshBasicMaterial({color: 0xff8647, toneMapped: false});
const tipMaterial = new THREE.MeshBasicMaterial({color: 0xffd988, toneMapped: false});
const flameMesh = new THREE.CylinderGeometry(.06, 1, 1, 6).translate(0, .5, 0);
const emberMesh = new THREE.BoxGeometry(1, 1, 1);
const glowPlane = new THREE.PlaneGeometry(4.5, 4.5).rotateX(-Math.PI / 2);
const glowTexture = makeGlowTexture();

function makeGlowTexture() {
  const edge = 32;
  const rgba = new Uint8Array(edge * edge * 4);
  for (let y = 0; y < edge; y++) {
    for (let x = 0; x < edge; x++) {
      const r = Math.hypot((x + .5 - edge / 2) / (edge / 2), (y + .5 - edge / 2) / (edge / 2));
      const i = (y * edge + x) * 4;
      rgba[i] = 255;
      rgba[i + 1] = 142;
      rgba[i + 2] = 54;
      rgba[i + 3] = Math.round(225 * Math.max(0, 1 - r) ** 2);
    }
  }
  const glow = new THREE.DataTexture(rgba, edge, edge);
  glow.colorSpace = THREE.SRGBColorSpace;
  glow.magFilter = glow.minFilter = THREE.LinearFilter;
  glow.needsUpdate = true;
  return glow;
}

// Local X runs down the roof, Z along its ridge. Overlay details sit just above
// the roof skin in the surface normal direction, including on the far side.
function shelterRoof(batch: Batch, index: number, woven: boolean, width: number, depth: number, height: number) {
  const slope = Math.atan2(height - .20, width);
  const length = Math.hypot(height - .20, width);
  const tint = new THREE.Color();
  const palette = woven ? thatch : hide;
  const baseColor = palette[index % palette.length];
  for (const side of [-1, 1]) {
    const panel = (color: number, t: number, z: number, lengthX: number, thickness: number, widthZ: number, lift: number) => {
      const x = width * t + Math.sin(slope) * lift;
      const y = height - (height - .20) * t + Math.cos(slope) * lift;
      batch.box(color, side * x, y, z, lengthX, thickness, widthZ, 0, 0, -side * slope);
    };
    panel(baseColor, .5, 0, length, .052, depth * 2.07, 0);
    if (woven) {
      const rows = 12, columns = 16;
      const cell = depth * 2.12 / columns;
      for (let row = 0; row < rows; row++) {
        const fraction = (row + .54) / rows;
        const shade = palette[(row + index) % palette.length];
        for (let col = 0; col < columns; col++) {
          const seed = index * 51 + row * 17 + col;
          const scale = .82 + hash(seed, 744) * .34;
          const z = (col + .5 - columns * .5) * cell;
          const offset = (hash(seed, 745) - .5) * .022;
          const color = tint.setHex(shade).multiplyScalar(scale).getHex();
          panel(color, fraction + offset, z, length * .096, .068, cell + .004, .045 + offset);
        }
      }
      for (const t of [.29, .66, .93]) panel(bark, t, 0, .045, .024, depth * 2.14, .10);
    } else {
      // The sheets are laced lengthwise and patched at irregular intervals.
      for (let piece = 0; piece < 4; piece++) {
        const z = (piece - 1.5) * depth * .53;
        const seam = .49 + (hash(piece, 802 + index) - .5) * .41;
        const size = depth * (.545 + hash(piece, index + 803) * .035);
        const under = tint.setHex(baseColor).multiplyScalar(.89 + hash(piece, index + 804) * .26).getHex();
        panel(under, seam / 2, z, length * seam, .043, size, .044);
        const patch = tint.setHex(baseColor).multiplyScalar(.78 + hash(piece, index + 805) * .32).getHex();
        panel(patch, (1 + seam) / 2, z, length * (1.03 - seam), .049, size, .039);
        panel(0x865539, seam, z, .029, .013, size, .074);
        for (let knot = -2; knot <= 2; knot++) {
          panel(0xe5c191, seam, z + knot * size / 6, .083, .018, .027, .084);
        }
      }
      for (const row of [-1, 0, 1]) {
        const z = row * depth * .53;
        panel(0x744531, .51, z, length * 1.025, .033, .051, .075);
        for (let stitch = 0; stitch < 14; stitch++) {
          panel(0xd6ac76, (stitch + .4) / 14, z, .024, .023, .125, .091);
        }
      }
    }
    for (const end of [-1, 1]) {
      const z = end * (depth * 1.066);
      panel(bark, .47, z, length + .34, .105, .109, .085);
      for (let n = 0; n < 3; n++) {
        panel(0xc9a97a, .018 + .02 * n, z, .034, .135, .137, .09);
      }
    }
  }
}

function doorstep(batch: Batch, index: number, woven: boolean, width: number, depth: number, opening: number, lintel: number) {
  const timber = woven ? 0x6e5038 : 0x6a4732;
  const lip = depth - .056;
  batch.box(timber, 0, lintel + .03, lip, opening * 1.98, .071, .085);
  batch.box(0x382920, 0, lintel * .5, lip - .15, opening * 2.48, lintel, .052);
  batch.box(0x473327, 0, lintel * .55, lip - .125, opening * 1.9, lintel * .91, .024);
  // Gathered flaps, tied doorposts and an earth-toned threshold.
  for (const side of [-1, 1]) {
    batch.box(timber, side * opening * .92, lintel * .5, lip, .055, lintel, .086, 0, 0, side * .046);
    for (let i = 0; i < 3; i++) {
      const x = side * opening * (.78 + .094 * i);
      batch.box(woven ? thatch[i] : hide[(index + i) % 4], x, lintel * .54, lip + .052,
        .063, lintel * .90, .074, 0, 0, side * (.07 - i * .018));
    }
    for (const y of [.4, .44]) batch.box(0x9f693b, side * opening * .9, lintel * y, lip + .08, .156, .029, .087);
  }
  const accent = [0x974724, 0x435e5c, 0x995036, 0xb27a35][index % 4];
  for (let i = -4; i <= 4; i++) {
    batch.box(i % 2 ? accent : 0xe0bc83, i * .073, lintel + .048, lip + .058, .06, .06, .036, 0, 0, Math.PI / 4);
  }
  batch.box(0x896539, 0, .07, depth + .10, .76, .035, .49);
  for (const z of [.19, .25]) batch.box(accent, 0, .092, depth + z, .75, .019, .035);
  const px = width * .65, pz = depth + .16;
  if (woven) {
    // Wheel-free earthenware, with open mouths and painted necks.
    for (const side of [-1, 1]) {
      const x = px + side * .2;
      const y = side === 1 ? .15 : .22;
      batch.add('rock', 0xb2704c, x, y, pz, y, y * 1.13, y);
      batch.add('trunk', 0x804b35, x, y * 1.96, pz, y * .68, .092, y * .68);
      batch.add('trunk', 0xdb9e6b, x, y * 1.96 + .051, pz, y * .64, .03, y * .64);
      batch.add('trunk', 0x43291d, x, y * 1.96 + .069, pz, y * .44, .014, y * .44);
    }
  } else {
    for (let row = 0; row < 3; row++) {
      for (let n = 0; n < 3 - row; n++) {
        const y = .065 + row * .109;
        const z = pz + (n - 1 + row * .5) * .137;
        const length = .62 + hash(852 + row, index + n) * .24;
        batch.add('trunk', 0x6a4531, px, y, z, .069, length, .069, 0, 0, -Math.PI / 2);
        batch.add('trunk', 0xd7ad74, px + length * .50, y, z, .045, .016, .045, 0, 0, -Math.PI / 2);
      }
    }
  }
}

export function primitiveShelter(index: number, woven: boolean) {
  const group = new THREE.Group();
  const batch = new Batch(crafted);
  group.name = woven ? 'shelter/woven' : 'shelter/hide';
  const width = 1.39 + hash(index, 492) * .15;
  const depth = 1.27 + hash(index, 493) * .23;
  const height = (woven ? 2.56 : 1.94) + (hash(index, 494) - .4) * .24;
  batch.box(0x796548, 0, .023, 0, width * 1.66, .065, depth * 1.8);
  const opening = woven ? .43 : .37;
  const openingHeight = woven ? 1.66 : 1.26;
  const front = new THREE.Shape();
  front.moveTo(-width, .005);
  front.lineTo(-width, .20);
  front.lineTo(0, height);
  front.lineTo(width, .20);
  front.lineTo(width, .005);
  front.lineTo(opening, .005);
  front.lineTo(opening * .83, openingHeight);
  front.lineTo(-opening * .83, openingHeight);
  front.lineTo(-opening, .005);
  front.closePath();
  const facade = new THREE.Mesh(new THREE.ShapeGeometry(front), new THREE.MeshStandardMaterial({
    color: woven ? 0x938052 : 0x9b7757, side: THREE.DoubleSide, roughness: 1,
  }));
  facade.position.z = depth - .09;
  facade.receiveShadow = true;
  group.add(facade);
  const back = new THREE.Shape();
  back.moveTo(-width, .005);
  back.lineTo(-width, .20);
  back.lineTo(0, height);
  back.lineTo(width, .20);
  back.lineTo(width, .005);
  back.closePath();
  const gable = new THREE.Mesh(new THREE.ShapeGeometry(back), facade.material);
  gable.position.z = -depth + .04;
  gable.receiveShadow = true;
  group.add(gable);
  shelterRoof(batch, index, woven, width, depth, height);
  doorstep(batch, index, woven, width, depth, opening, openingHeight);
  for (const side of [-1, 1]) {
    batch.box(bark, side * width * .95, .11, 0, .152, .23, depth * 2.09);
    for (let n = -2; n <= 2; n++) {
      batch.add('rock', stone[(n + 3) % stone.length], side * width, .07, n * depth * .41,
        .19, .095 + hash(n, side) * .075, .19, .16 + n * .5);
    }
    batch.box(sapwood, side * (width + .27), .10, depth * .55, .072, .32, .078, 0, .31, -side * .2);
  }
  batch.box(bark, 0, height + .035, -.025, .115, .116, depth * 2.57);
  batch.add('rock', 0x8b7561, -.43, .07, depth + .23, .32, .11, .22, .42);
  if (!woven) {
    const bench = .84 + hash(index, 496) * .18;
    batch.box(sapwood, -width * .72, .22, depth + .42, bench, .072, .21, .38);
    for (const offset of [-1, 1]) {
      const dx = offset * bench * .33;
      batch.box(bark, -width * .72 + dx * Math.cos(.38), .11, depth + .42 - dx * Math.sin(.38), .07, .23, .12, .38);
    }
  }
  batch.commit(group);
  return group;
}

export function makeCampfire(scale = 1, lightSurroundings = false) {
  const group = new THREE.Group();
  const staticFire = new Batch();
  staticFire.add('rock', 0x694b38, 0, -.026, 0, .795, .076, .75);
  staticFire.add('rock', 0x3d322e, 0, .044, 0, .556, .042, .50, .31);
  for (let n = 0; n < 10; n++) {
    const angle = n * 2 * Math.PI / 10;
    const radius = .55 + hash(n, 811) * .055;
    const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
    staticFire.add('rock', stone[n % 3], x, .105, z,
      .19 + hash(n, 849) * .11, .13 + hash(n, 840) * .06, .18, angle);
    staticFire.add('rock', n % 2 ? 0x42382d : 0x8a725b, x * 1.33, .015, z * 1.29, .074, .044, .071, angle);
    staticFire.box(0x86442b, x * .55, .087, z * .55, .076, .055, .054, angle, .23);
  }
  for (let n = 0; n < 5; n++) {
    const angle = n * 2.4;
    const x = Math.cos(angle), z = -Math.sin(angle);
    staticFire.add('trunk', n % 2 ? bark : 0x483021, x * .13, .19, z * .13, .079, .55, .087, angle, 0, 1.30);
    staticFire.add('trunk', 0xad7547, x * .40, .116, z * .40, .068, .021, .063, angle, 0, 1.30);
  }
  staticFire.commit(group);
  const spillMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const spill = new THREE.Mesh(glowPlane, spillMaterial);
  spill.position.y = .007;
  group.add(spill);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  halo.position.y = .45;
  halo.scale.set(2.8, 2.5, 1);
  group.add(halo);
  // Only the founding hearth needs dynamic lighting. Other fires use the same
  // warm ground falloff without adding a light to every material's shader.
  const firelight = lightSurroundings ? new THREE.PointLight(0xff9c51, 0, 5.8, 1.6) : undefined;
  if (firelight) {
    firelight.position.y = .69;
    group.add(firelight);
  }
  const sparks = new THREE.InstancedMesh(emberMesh, tipMaterial, 6);
  const sparkTransform = new THREE.Matrix4();
  sparks.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .78, 0), 1.02);
  group.add(sparks);
  const flames = Array.from({length: 7}, (_, n) => {
    const flame = new THREE.Mesh(flameMesh, n % 2 ? tipMaterial : emberMaterial);
    group.add(flame);
    return flame;
  });
  const smoke = Array.from({length: 3}, () => makeSmoke());
  group.add(...smoke);
  group.scale.setScalar(scale);

  return {
    group,
    update(time: number, light: number, wet: boolean) {
      const vigor = wet ? .62 : 1;
      const night = 1 - THREE.MathUtils.smoothstep(light, .20, .85);
      const flicker = .89 + .072 * Math.sin(time * 6.5) + .038 * Math.sin(time * 13.9 + .5);
      spill.visible = night > .015;
      spillMaterial.opacity = night * .85 * flicker * vigor;
      halo.material.opacity = (.14 + .42 * night) * flicker * vigor;
      if (firelight) firelight.intensity = (.4 + 11 * night) * flicker * vigor;
      for (let i = 0; i < sparks.count; i++) {
        const t = (time * (.66 + (i % 3) * .14) + i * .382) % 1;
        const size = (.011 + i * .0029) * Math.sin(t * Math.PI) * vigor;
        sparkTransform.makeScale(size, size * 1.5, size);
        sparkTransform.setPosition(.14 * Math.cos(i * 1.8 + t * 4.3) + t * t * .32,
          .33 + t * (i % 2 ? .9 : .62), .17 * Math.sin(i * 2.4 + t * 3));
        sparks.setMatrixAt(i, sparkTransform);
      }
      sparks.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        const r = Math.sin(time * (3.6 + i * .94) + i * 1.92);
        const w = .081 + .04 * (r + 1);
        const offset = i % 2 ? .079 : .13;
        f.position.set(Math.sin(i * 2.4) * offset, .197 + .028 * (i % 3), Math.cos(i * 2.4) * offset);
        f.scale.set(w, (.28 + .047 * i + .108 * r) * vigor, w);
        f.rotation.set(.17 * r, time * .41 + i, .21 * r);
      }
      for (const [i, puff] of smoke.entries()) {
        const p = (time * .57 + i * .33) % 1;
        puff.position.set(.61 * p ** 2, .54 + p * 1.44, .15 * p);
        const d = .12 + .22 * p;
        puff.scale.set(d, d * .65, d);
        puff.material.opacity = (.10 + light * .10) * Math.sin(p * Math.PI) * vigor;
      }
    },
  };
}

function makePlot(root: THREE.Group, seed: number) {
  const tilled = new Batch(crafted);
  const leaves = new THREE.Group();
  const tint = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .99, flatShading: true});
  const sprouts = new Batch(tint);
  tilled.box(0x82613e, 0, .043, 0, 3.86, .14, 3.56);
  for (let row = 0; row < 5; row++) {
    const x = (row - 2) * .75;
    tilled.box(row % 2 ? 0x63472f : 0x70513a, x, .116, 0, .55, .11, 3.46);
    for (let col = 0; col < 7; col++) {
      const z = (col - 3) * .48 + (hash(col, row + seed) - .5) * .12;
      const px = x + (hash(row, col + seed) - .5) * .09;
      for (let n = -1; n <= 1; n++) {
        if ((row + seed) % 3 === 0) {
          const height = .30 + hash(col + n * 17, row) * .22;
          sprouts.box(0xa1ab5d, px + n * .068, height * .5, z, .025, height, .029);
          sprouts.box(0xe6b968, px + n * .068, height, z, .048, .136, .062, 0, n * .17, -.11);
          sprouts.box(0xbfc069, px + n * .068, height * .72, z + n * .046, .032, .17, .028, 0, n * .53, .06);
        } else {
          const color = [0x829851, 0x93a961, 0x60874a][(seed + n + 7) % 3];
          sprouts.add('shrub', color, px + n * .075, .072 + .021 * Math.abs(n), z,
            .104, .061 + hash(col, row) * .046, .115, col * .3, n * .18, n * .25);
        }
      }
      if ((row + col) % 4 === 0) sprouts.add('rock', 0xc7804b, x + .12, .072, z + .02, .069, .047, .057);
    }
  }
  for (const x of [-1.96, 1.96]) for (const z of [-1.80, 1.80]) {
    tilled.box(sapwood, x, .26, z, .105, .57, .102);
    tilled.box(0xc9ab77, x, .48, z, .14, .048, .14);
  }
  for (const x of [-1.96, 1.96]) tilled.box(bark, x, .225, 0, .035, .048, 3.59);
  tilled.commit(root);
  sprouts.commit(leaves);
  // Scale the shoots around the top of the soil, so frost never buries every plant.
  leaves.position.y = .16;
  root.add(leaves);
  const dry = new THREE.Color(0xb88f54), lush = new THREE.Color(0xffffff), frost = new THREE.Color(0xb9cacb);
  return (world: World) => {
    const growth = THREE.MathUtils.clamp((world.ecology.moisture + world.ecology.fertility) / 153, 0, 1);
    const cold = THREE.MathUtils.clamp((4 - world.atmosphere.temperature) / 10, 0, .75);
    tint.color.copy(dry).lerp(lush, growth).lerp(frost, cold);
    leaves.scale.y = .60 + growth * .59 - cold * .31;
  };
}

function makeStorage(root: THREE.Group, workshop: boolean) {
  const batch = new Batch(crafted);
  const depth = workshop ? 1.44 : 1.17;
  const width = workshop ? 1.61 : 1.29;
  const eave = workshop ? 2.21 : 2.10;
  const roofHeight = workshop ? .75 : .97;
  const roofWidth = width + .24;
  const slope = Math.atan2(roofHeight, roofWidth);
  const roofSpan = Math.hypot(roofHeight, roofWidth);
  batch.box(workshop ? 0x8c6b53 : 0x9c7b55, 0, .27, 0, width * 2, .21, depth * 2.05);
  for (const x of [-width + .10, width - .10]) {
    for (const z of [-depth + .12, depth - .12]) {
      batch.box(bark, x, eave * .49, z, .16, eave + .17, .17);
      batch.add('rock', stone[1], x, .10, z, .26, .11, .25, x);
    }
    batch.box(sapwood, x, eave - .17, 0, .16, .16, depth * 2.22);
    batch.box(bark, x, .74, -depth * .20, .13, 1.39, depth * 1.55);
  }
  for (let row = 0; row < 7; row++) {
    batch.box(row % 2 ? 0x8b6142 : 0x805739, 0, .475 + row * .213, -depth + .06,
      width * 1.9, .206, .11);
  }
  for (const side of [-1, 1]) {
    const x = side * (width - .11);
    batch.box(0x714e33, x, eave - .30, depth * .65, .12, .75, .13, 0, side * .02 - .65);
    batch.box(0xca9d68, x, 1.54, depth - .12, .196, .051, .206);
    batch.box(0xb38559, x, 1.47, depth - .12, .195, .051, .205);
    for (let i = 0; i < 5; i++) {
      const sx = side * (width - .047);
      const z = -depth * .72 + i * depth * .28;
      batch.box(i % 2 ? 0x926042 : 0x9b7045, sx, .95, z, .065, 1.23, depth * .268);
    }
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 8; n++) {
      const t = (n + .5) / 8;
      batch.box(thatch[(n + (workshop ? 1 : 0)) % thatch.length],
        side * roofWidth * t, eave + roofHeight * (1 - t), 0, roofSpan / 7.5, .13, depth * 2.34, 0, 0, -side * slope);
    }
    for (const z of [-depth * 1.14, depth * 1.14]) {
      batch.box(bark, side * roofWidth * .50, eave + roofHeight * .49, z,
        roofSpan * 1.08, .11, .13, 0, 0, -side * slope);
    }
  }
  batch.box(sapwood, 0, eave + roofHeight + .065, 0, .14, .13, depth * 2.38);
  const goods = workshop ? 0xa64e36 : 0x5b7858;
  for (let i = -3; i <= 3; i++) {
    const span = .55 - Math.abs(i) * .059;
    const z = depth + .23;
    batch.box(goods, i * .087, eave - span / 2, z, .086, span, .03);
    batch.box(0xdbc78e, i * .087, eave - span + .085, z + .019, .082, .043, .018);
  }
  batch.box(bark, 0, eave + .014, depth + .23, .93, .088, .1);
  for (const side of [-1, 1]) batch.box(sapwood, side * .36, eave + .24, depth + .20, .035, .48, .039);
  for (let n = -1; n <= 1; n++) {
    const x = n * .49, z = depth * (.44 + .14 * Math.abs(n));
    const clay = [0xbe7e53, 0x9d5b45, 0xd19765][n + 1];
    batch.add('trunk', clay, x, .51, z, .21, .40, .23, .3 * n, .0, .07 * n);
    batch.add('trunk', 0xe2b27f, x, .711, z, .151, .09, .153);
    batch.add('trunk', 0x574738, x, .76, z, .108, .024, .111);
  }
  if (workshop) {
    batch.box(sapwood, -1.00, .93, .78, .77, .10, .57);
    for (const z of [.56, 1.01]) batch.box(bark, -1.00, .63, z, .598, .58, .086);
    batch.add('rock', 0x77766e, -.95, 1.05, .79, .19, .11, .14, .8);
    batch.box(0xb6a07a, -1.22, 1.028, .87, .22, .033, .056, .41);
    batch.add('trunk', 0x946049, .88, .65, -.58, .39, .68, .39);
    batch.add('trunk', 0x675543, .88, 1.02, -.58, .31, .11, .31);
    batch.add('trunk', 0x382c29, .88, 1.081, -.58, .196, .021, .196);
    for (const x of [-1.12, -.71]) {
      batch.add('trunk', 0xb37850, x, .53, -.54, .205, .35, .205);
      batch.add('trunk', 0xe7b07a, x, .712, -.54, .157, .055, .157);
      batch.add('trunk', 0x483127, x, .746, -.54, .103, .024, .103);
    }
  } else {
    for (const x of [-.74, .69]) {
      batch.box(0x96734d, x, .71, -.13, .61, .67, .61);
      for (const shift of [-.21, .21]) batch.box(sapwood, x + shift, .75, .186, .061, .65, .053);
      for (const dy of [.47, .92]) batch.box(bark, x, dy, .196, .64, .063, .074);
      for (let n = -1; n < 2; n++) {
        batch.add('rock', 0xc69c53, x + n * .154, 1.04, -.12, .14, .107, .18, n);
      }
    }
  }
  batch.commit(root);
}

export function makePlacedStructure(building: PlacedBuilding) {
  const root = new THREE.Group();
  root.name = 'placed/' + building.id;
  root.position.set(building.x, groundY(building.x, building.z) + .03, building.z);
  let render = (_time: number, _light: number, _world: World) => {};
  switch (building.type) {
    case 'campfire': {
      const fire = makeCampfire(1, building.id === 'campfire-first');
      root.add(fire.group);
      render = (time, light, world) => fire.update(time, light,
        world.weather === 'rain' || world.weather === 'storm' || world.weather === 'sleet' || world.weather === 'snow' || world.weather === 'blizzard');
      break;
    }
    case 'farm': {
      const renderPlot = makePlot(root, building.id.length);
      render = (_time, _light, world) => renderPlot(world);
      break;
    }
    case 'storehouse':
      makeStorage(root, false);
      break;
    case 'workshop': {
      makeStorage(root, true);
      const plume = Array.from({length: 4}, () => makeSmoke());
      root.add(...plume);
      render = (time, light, world) => {
        const firing = world.actors.some(actor => actor.action === 'craft' && !actor.walking
          && Math.hypot(actor.x - building.x, actor.z - building.z) < 3.4);
        for (const [i, puff] of plume.entries()) {
          puff.visible = firing;
          if (!firing) continue;
          const p = (time * .45 + i * .25) % 1;
          puff.position.set(.88 + p * p, 1.09 + p * 1.65, -.58 - .17 * p);
          const spread = .09 + p * .31;
          puff.scale.set(spread * 1.3, spread * .72, spread);
          puff.material.color.setHex(0x8d9384);
          puff.material.opacity = (.11 + light * .10) * Math.sin(p * Math.PI);
        }
      };
      break;
    }
  }
  return { root, render };
}
