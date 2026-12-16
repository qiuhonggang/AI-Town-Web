import * as THREE from 'three';
import type { World } from './contracts';
import type { Miracle } from './miracle-types';
import { Batch } from './scenery-models';
import { groundY } from './world-elevation';
import { mapHash, waterRisk } from './world-layout';
import { GOD_POWERS } from './god-powers';

const colors = {
  supplies: 0xffdf95, food: 0xffc36e, wood: 0xeec58e, water: 0x9ce6ff, object: 0xf8d67c,
  soil: 0x92dd7d, harvest: 0xffda67, blight: 0x916343, plague: 0x99aa61, locust: 0x584434,
  heal: 0x8ff5ba, vigor: 0xf8ba73, fertility: 0xffb69d, revive: 0xffe78d,
  dream: 0xc9b8ff, inspiration: 0x98e3ff, fervor: 0xf99e57, madness: 0xd87897, forget: 0xc6d8df,
};

const moteGeometry = new THREE.BoxGeometry();
const glimmer = new THREE.MeshBasicMaterial({ toneMapped: false });
const diurnal = new THREE.MeshStandardMaterial({ roughness: 1 });

function foodBasket(batch: Batch, x: number, z: number, amount: number) {
  // Staggered rows of reeds widen from the foot to the basket rim.
  for (let layer = 0; layer < 7; layer++) {
    const radius = .23 + layer * .017;
    const y = .034 + layer * .057;
    for (let index = 0; index < 12; index++) {
      const angle = (index + .5 * (layer % 2)) * Math.PI / 6;
      const color = layer === 6 ? 0xe5b868 : (index + layer) % 2 ? 0x995832 : 0xbd7f44;
      batch.box(color, x + Math.sin(angle) * radius, y, z + Math.cos(angle) * radius,
        radius * .57, .061, .048, angle);
    }
  }
  batch.add('trunk', 0x65442b, x, .19, z, .28, .34, .28, 0, Math.PI);
  const fruits = Math.min(13, Math.ceil(amount * .8));
  for (let i = 0; i < fruits; i++) {
    const angle = i * Math.PI / 4 + .4;
    const radius = i < 8 ? .22 : i === 12 ? 0 : .11;
    const px = x + Math.sin(angle) * radius, pz = z + Math.cos(angle) * radius;
    const y = (i < 8 ? .40 : .51) + mapHash(i, 621) * .048;
    batch.add('shrub', [0xdc5332, 0xeea340, 0x9fbb54][i % 3], px, y, pz, .091, .09, .088, angle);
    batch.box(0x58703c, px + .023, y + .088, pz, .079, .025, .041, angle, .2, .46);
  }
}

function waterJar(batch: Batch, x: number, z: number, scale: number) {
  // Matching the wide and narrow ends of two hexagonal frustums forms a clay jar.
  const radius = .29 * scale;
  batch.add('trunk', 0xae5e3f, x, .214 * scale, z, radius, .43 * scale, radius, 0, Math.PI);
  batch.add('trunk', 0xcd7951, x, .547 * scale, z, radius, .24 * scale, radius);
  for (const [height, width, color] of [[.39, .296, 0x693929], [.45, .298, 0xf2ba71], [.65, .222, 0x873f2d]]) {
    batch.add('trunk', color, x, height * scale, z, width * scale, .05 * scale, width * scale);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    batch.box(0xe69d69, x + .175 * scale * Math.sin(a), .686 * scale, z + .175 * scale * Math.cos(a),
      .23 * scale, .064 * scale, .05 * scale, a);
  }
  batch.add('trunk', 0x55c8d2, x, .69 * scale, z, .18 * scale, .028 * scale, .18 * scale, 0, Math.PI);
  batch.box(0xc4eee9, x - .059 * scale, .706 * scale, z + .047 * scale, .104 * scale, .008, .035, .31);
}

function timber(batch: Batch, x: number, z: number, amount: number) {
  const pieces = Math.min(6, Math.ceil(amount / 3));
  for (let i = 0; i < pieces; i++) {
    const row = i < 3 ? 0 : i < 5 ? 1 : 2;
    const pz = z + (i - [1, 3.5, 5][row]) * .246;
    const y = .132 + row * .212;
    const length = 1.05 + mapHash(883, i) * .21;
    // Mirror tapered halves at the centre so both cut ends have visible rings.
    for (const sign of [-1, 1]) {
      const turn = -sign * Math.PI * .5;
      batch.add('trunk', i % 2 ? 0x7e492c : 0x86573a, x + sign * length * .25, y, pz,
        .15, length / 2, .15, 0, 0, turn);
      for (const [offset, radius, color] of [[.004, .098, 0xdda961], [.016, .064, 0xac6a3b], [.025, .042, 0xf5c887]]) {
        batch.add('trunk', color, x + sign * (length / 2 + offset), y, pz, radius, .018, radius, 0, 0, turn);
      }
      batch.add('trunk', 0xcc9950, x + sign * .32, y, pz, .132, .061, .132, 0, 0, turn);
    }
  }
}

function tools(batch: Batch, amount: number) {
  batch.box(0x875031, 0, .03, 0, 1.02, .064, .7);
  for (const side of [-1, 1]) {
    batch.box(0xd79953, 0, .065, side * .29, 1.02, .015, .058);
    batch.box(0xe2c187, side * .43, .069, 0, .028, .012, .7);
  }
  batch.box(0xd6a766, -.20, .127, .02, .069, .066, .51, -.13);
  batch.box(0x5c4d45, -.19, .165, -.15, .32, .18, .165, -.13);
  if (amount > 1) batch.add('rock', 0x909a8c, .084, .143, .045, .085, .06, .19, -.32);
  if (amount > 2) {
    batch.add('trunk', 0xd29859, .29, .16, 0, .093, .185, .093, .17);
    batch.add('trunk', 0x6b4537, .29, .16, 0, .12, .071, .12, .17);
  }
}

function provisions(root: THREE.Group, loot: NonNullable<Miracle['loot']>) {
  const batch = new Batch();
  const mixed = loot.food > 0 && (loot.wood > 0 || loot.water > 0);
  if (loot.food > 0) foodBasket(batch, mixed ? -.37 : 0, mixed ? .39 : 0, loot.food);
  if (loot.wood > 0) timber(batch, 0, mixed || loot.water ? -.32 : 0, loot.wood);
  if (loot.water > 0) {
    const shared = loot.food > 0 || loot.wood > 0;
    waterJar(batch, shared ? .36 : 0, shared ? .395 : 0, 1);
    if (!shared && loot.water > 6) waterJar(batch, .43, .27, .69);
  }
  if (loot.object > 0) tools(batch, loot.object);
  batch.commit(root);
}

// A field effect follows the elevation at each tuft, even across a slope.
function field(root: THREE.Group, site: Miracle) {
  const growth = new Batch();
  const dry = site.power === 'blight';
  const green = site.power === 'soil';
  for (let i = 0; i < 38; i++) {
    const r = Math.sqrt((i + .3) / 38) * site.radius * .84;
    const x = Math.cos(i * 2.4) * r, z = Math.sin(i * 2.4) * r;
    if (waterRisk(site.x + x, site.z + z)) continue;
    const y = groundY(site.x + x, site.z + z) - root.position.y;
    const height = (green ? .19 : dry ? .26 : .54) + mapHash(i, 93) * .13;
    for (const side of [-1, 0, 1]) {
      const lean = side * (dry ? .87 : .32);
      const dx = x + Math.sin(lean) * height;
      growth.box(green ? 0x518546 : dry ? 0x845330 : 0xc69a42, (x + dx) / 2, y + height * .4, z,
        .035, height, .044, 0, 0, -lean);
      growth.add('rock', green ? 0xa2c25a : dry ? 0xb37b48 : 0xf4d36f, dx, y + Math.cos(lean) * height, z,
        .065, .12, .062, .2, .17, -lean);
    }
  }
  growth.commit(root, false);
}

function memorials(world: World) {
  const group = new THREE.Group();
  group.name = 'memorials';
  const stones = new Batch();
  for (const { actor } of world.lineage?.deceased ?? []) {
    const { x, z } = actor;
    const y = groundY(x, z);
    for (let n = 0; n < 4; n++) {
      const r = .39 - .065 * n;
      stones.add('rock', [0x63605a, 0x837b69, 0xa19a8b, 0xc8c2ab][n], x, y + .094 + n * .161, z, r, .123, r * .81, n * 1.7);
    }
    for (const side of [-1, 1]) {
      stones.box(0x617543, x + side * .25, y + .13, z + .22, .019, .25, .022, 0, 0, -.22 * side);
      stones.add('shrub', 0xf2e4bb, x + side * .276, y + .254, z + .22, .056, .043, .056);
    }
  }
  stones.commit(group);
  return group;
}

function release(group: THREE.Group) {
  group.removeFromParent();
  // Both Batch and the particle system share their geometries and materials across sites.
  group.traverse(object => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
  });
}

function createTrace(site: Miracle) {
  const root = new THREE.Group();
  root.name = 'miracle/' + site.id;
  root.position.set(site.x, groundY(site.x, site.z) + .03, site.z);
  const power = site.power;
  const isField = ['soil','harvest','blight'].includes(power);
  const locusts = power === 'locust';
  const hostile = locusts || power === 'blight' || power === 'plague';
  const wide = GOD_POWERS[power].kind === 'field';
  const spirit = GOD_POWERS[power].kind === 'mind';
  if (isField) field(root, site);
  if (site.loot) provisions(root, site.loot);
  const salt = Math.floor(site.x * 54 + site.z * 143);
  const count = locusts ? 86 : wide ? 48 : site.loot ? 9 : 19;
  const motes = new THREE.InstancedMesh(moteGeometry, hostile ? diurnal : glimmer, count);
  motes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  const highlight = new THREE.Color(hostile ? 0xc09c68 : 0xffffde);
  const layers = Array.from({ length: count }, (_, i) => {
    const angle = i * 2.4;
    const radius = Math.sqrt(mapHash(i, salt)) * (wide ? site.radius * .92 : site.loot ? .75 : 1.15);
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
    const y = groundY(site.x + x, site.z + z) - root.position.y;
    color.setHex(colors[power]).lerp(highlight, mapHash(i, 37) * .57);
    motes.setColorAt(i, color);
    return { x, y, z, angle, phase: mapHash(i, 383) };
  });
  // Include the vertical drift and all nearby terrain in the culling bounds.
  const bound = Math.max(...layers.map(({x,y,z}) => Math.hypot(x, y, z))) + 3;
  motes.boundingSphere = new THREE.Sphere(new THREE.Vector3(), bound);
  root.add(motes);
  const dummy = new THREE.Object3D();
  const loot = site.loot && { ...site.loot };
  return {
    root,
    matches(current: Miracle) {
      return current.power === power && root.position.x === current.x && root.position.z === current.z
        && current.loot?.food === loot?.food && current.loot?.wood === loot?.wood
        && current.loot?.water === loot?.water && current.loot?.object === loot?.object;
    },
    update(current: Miracle, time: number) {
      const fade = Math.min(1, current.remaining / 3);
      for (let i = 0; i < count; i++) {
        const { x, y, z, angle, phase } = layers[i];
        const cycle = (phase + time * (locusts ? .94 : .41)) % 1;
        const rise = power === 'forget' || power === 'blight' ? 1 - cycle : cycle;
        const spin = angle + time * (power === 'madness' ? 4.1 : .98);
        const size = (.043 + .031 * phase) * fade * (.27 + .73 * Math.sin(Math.PI * cycle));
        if (locusts) {
          dummy.position.set(x + Math.cos(spin) * .84, y + .37 + Math.sin(cycle * Math.PI) * 1.21, z + Math.sin(spin) * .67);
          dummy.scale.set(.12 * fade, .058 * fade, (.07 + Math.abs(Math.sin(time * 22 + angle)) * .15) * fade);
        } else if (spirit) {
          dummy.position.set(Math.cos(spin) * .64, .52 + rise * 1.8, Math.sin(spin) * .64);
          dummy.scale.set(size, size * .8, size * 1.65);
        } else {
          dummy.position.set(x + .11 * Math.sin(spin), y + (site.loot ? .42 : .15) + rise * (wide ? .93 : 1.63), z);
          dummy.scale.set(size, size * (power === 'revive' ? 3.8 : 1.64), size);
        }
        dummy.rotation.set(.37, spin, .3 * Math.sin(angle + time * 1.7));
        dummy.updateMatrix();
        motes.setMatrixAt(i, dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createMiracleView(scene: THREE.Scene) {
  const traces = new Map<string, ReturnType<typeof createTrace>>();
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
  let markers: THREE.Group | undefined;
  let past = '';
  return (world: World, time: number) => {
    const landmarks = (world.lineage?.deceased ?? []).map(record => record.actor.id).join('/');
    if (landmarks !== past) {
      if (markers) release(markers);
      markers = landmarks ? memorials(world) : undefined;
      if (markers) scene.add(markers);
      past = landmarks;
    }
    const active = new Set<string>();
    for (const site of world.miracles ?? []) {
      if (site.remaining <= 0) continue;
      active.add(site.id);
      let trace = traces.get(site.id);
      if (!trace?.matches(site)) {
        if (trace) release(trace.root);
        trace = createTrace(site);
        traces.set(site.id, trace);
        scene.add(trace.root);
      }
      trace.update(site, reduced && reduced.matches ? 0 : time);
    }
    for (const [id, trace] of traces) {
      if (active.has(id)) continue;
      release(trace.root);
      traces.delete(id);
    }
  };
}
