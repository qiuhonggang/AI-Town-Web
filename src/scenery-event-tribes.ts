import * as THREE from 'three';
import type { Tribe, TribeSite } from './world-systems';
import { tribeHome } from './world-layout';
import { groundY, hash } from './scenery-terrain';
import { Batch, makeHouse } from './scenery-models';
import { makeCampfire, primitiveShelter } from './scenery-structures';

function terrainObject(root: THREE.Group, mesh: THREE.Object3D, x: number, z: number, height = 0) {
  mesh.position.set(x, groundY(x, z) + height, z);
  root.add(mesh);
}

function pennant(root: THREE.Group, site: TribeSite) {
  const geometry = new THREE.PlaneGeometry(2.35, 1.30, 8, 3);
  const positions = geometry.getAttribute('position');
  const ties = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    ties[i * 2] = positions.getX(i) + 1.175;
    ties[i * 2 + 1] = positions.getY(i);
    positions.setX(i, ties[i * 2]);
  }
  const material = new THREE.MeshStandardMaterial({ color: site.color, side: THREE.DoubleSide, roughness: 1 });
  // A light stripe stays readable in the overview. It identifies the camp rather than covering the landscape.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 bannerUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nbannerUv = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 bannerUv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bands = step(.10, bannerUv.y) * (1. - step(.21, bannerUv.y))
                    + step(.76, bannerUv.y) * (1. - step(.84, bannerUv.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.88, .73, .43), bands * .8);
        if (bannerUv.x > .73 + .35 * abs(bannerUv.y * 2.0 - 1.0)) discard;
      `);
  };
  const flag = new THREE.Mesh(geometry, material);
  flag.castShadow = false;
  flag.rotation.y = site.id === 'pine' ? .33 : -.27;
  const x = site.x - .9, z = site.z - .9;
  terrainObject(root, flag, x, z, 4.2);
  const poles = new Batch();
  const y = groundY(x, z);
  poles.box(0x644638, x - .06, y + 2.38, z, .15, 4.78, .15);
  poles.box(0xb28753, x - .06, y + 4.8, z, .22, .13, .22);
  for (let band = 0; band < 5; band++) {
    poles.box(band % 2 ? site.color : 0xcfb485, x - .06, y + 2.5 + band * .14, z, .194, .088, .194);
  }
  poles.box(0x8c7761, x, y + .04, z, .62, .22, .61);
  poles.box(0x6f665b, x - .07, y + .16, z + .10, .43, .18, .44, .32);
  poles.commit(root);
  return (time: number, era: Tribe['era']) => {
    // The earliest gathering places have a pigment-marked pole. Cloth comes with weaving.
    flag.visible = era !== 'camp';
    if (!flag.visible) return;
    for (let i = 0; i < positions.count; i++) {
      const x = ties[i * 2], y = ties[i * 2 + 1];
      const swing = x * .125 * Math.sin(x * 3.1 - time * 3.4 + y * .43);
      positions.setXYZ(i, x, y + swing * .35, swing);
    }
    positions.needsUpdate = true;
  };
}

function cookingYard(root: THREE.Group, site: TribeSite) {
  const base = new Batch();
  const rural = new Batch();
  const racks = new THREE.Group();
  const potatoes = new THREE.Group();
  const {x,z} = site;
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4;
    const radius = 1.1 + (i % 6) * .40;
    const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
    base.add('rock', i % 2 ? 0xa49c79 : 0xc0ab8a, px, groundY(px,pz) + .034, pz,
      .20 + hash(i,630) * .27, .085, .14 + hash(i,675) * .17, a);
  }
  for (let i = 0; i < 4; i++) {
    const px = x + (i - 1.5) * .73, pz = z + 8.8;
    const y = groundY(px,pz);
    rural.box(i % 2 ? 0x78543b : 0x8c6848, px, y + .03, pz, .61, .14, 3.85);
    for (let row = 0; row < 5; row++) {
      const dz = pz + (row - 2) * .63;
      for (let leaf = -1; leaf <= 1; leaf++) {
        rural.add('shrub', [0x789957, 0x88a065, 0xa1a869][(row + i + leaf + 1) % 3],
          px + leaf * .113, groundY(px,dz) + .16, dz, .128, .128, .196, row * .86, .13, leaf * .41);
      }
    }
  }
  const supply = new Batch();
  for (let i = 0; i < 8; i++) {
    const px = x + 6.2 + (i % 3) * .57;
    const pz = z + 1.35 + Math.floor(i / 3) * .48;
    const y = groundY(px,pz);
    supply.box(i % 2 ? 0xa37c56 : 0x866149, px, y + .26, pz, .48, .42, .43, .08 * i);
    supply.box(0x6e4938, px, y + .36, pz, .49, .075, .45, .08 * i);
    supply.box(0xb38e66, px, y + .491, pz, .50, .056, .46, .08 * i);
    supply.box(0x704e38, px, y + .525, pz, .074, .043, .48, .08 * i);
  }
  base.commit(root, false);
  rural.commit(potatoes);
  supply.commit(racks);
  root.add(potatoes,racks);
  return { potatoes, racks };
}

export function makeShelterRubble(root: THREE.Group, x: number, z: number, slot: number) {
  const group = new THREE.Group();
  const batch = new Batch();
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, r = .5 + hash(i, slot + 789) * 1.0;
    batch.add(i % 4 ? 'rock' : 'cube', [0x62584d,0x9d8a74,0x857362,0xb69166][i % 4],
      Math.sin(a) * r, .08 + hash(slot,i) * .21, Math.cos(a) * r, .24 + hash(i + 7,slot) * .38,
      .11 + hash(slot + 77,i) * .31, .35, a, .13, -.12);
  }
  batch.commit(group, false);
  terrainObject(root, group, x, z);
  group.visible = false;
  return group;
}

export function makeRemoteTribe(site: TribeSite) {
  const root = new THREE.Group();
  root.name = `settlement:${site.id}`;
  const animatePennant = pennant(root, site);
  const { potatoes, racks } = cookingYard(root, site);
  const fire = makeCampfire(1.23);
  terrainObject(root, fire.group, site.x + .72, site.z + 1.02, .025);
  const shelters = Array.from({ length: 7 }, (_, slot) => {
    const [x,z] = tribeHome(site, slot);
    const bag = slot + (site.id === 'pine' ? 2 : 4);
    const tent = primitiveShelter(bag, false);
    const lodge = primitiveShelter(bag + 1, true);
    const hut = makeHouse((bag + 1) % 7).group;
    const facing = Math.atan2(site.x - x, site.z - z) + (hash(bag, 911) - .5) * .19;
    for (const shelter of [tent, lodge, hut]) {
      terrainObject(root, shelter, x, z, shelter === hut ? .069 : .015);
      shelter.rotation.y = facing;
    }
    return { tent, lodge, hut, debris: makeShelterRubble(root, x,z, bag) };
  });
  return {
    root,
    update(tribe: Tribe, elapsed: number, light: number, wet: boolean) {
      const damaged = Math.min(tribe.buildings - 1, Math.floor(tribe.damage / 24));
      for (const [i, {tent, lodge, hut, debris}] of shelters.entries()) {
        const hasBuilding = i < tribe.buildings;
        const broken = hasBuilding && i >= tribe.buildings - damaged;
        debris.visible = broken;
        tent.visible = hasBuilding && !broken && tribe.era === 'camp';
        lodge.visible = hasBuilding && !broken && tribe.era === 'clan';
        hut.visible = hasBuilding && !broken && (tribe.era === 'village' || tribe.era === 'town');
      }
      potatoes.visible = tribe.era !== 'camp';
      racks.visible = tribe.era === 'village' || tribe.era === 'town';
      animatePennant(elapsed, tribe.era);
      fire.update(elapsed, light, wet);
    },
  };
}
