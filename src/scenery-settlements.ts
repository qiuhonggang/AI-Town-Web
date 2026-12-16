import { Group, InstancedMesh, type Scene } from 'three';
import type { World } from './contracts';
import { Batch, makeHouse } from './scenery-models';
import { makeCampfire, makePlacedStructure, primitiveShelter } from './scenery-structures';
import { makeShelterRubble } from './scenery-event-tribes';
import { communityLot, type Community } from './settlements';
import { groundY } from './world-elevation';
import { mapHash, tribeHome } from './world-layout';

function courtyard(root: Group, site: Community) {
  const batch = new Batch();
  const { x, z } = site;
  const y = groundY(x,z);
  // Worn earth radiates out from the hearth. Sample the slope at each step.
  const paths = [
    ...Array.from({ length: site.buildings }, (_, index) => {
      const [x, z] = tribeHome(site, index);
      return { x, z };
    }),
  ];
  for (const type of ['farm','storehouse','workshop'] as const) {
    if (site[type]) paths.push(communityLot(site, type));
  }
  for (const [index, goal] of paths.entries()) {
    const angle = Math.atan2(goal.x - x, goal.z - z);
    const stop = Math.hypot(goal.x - x, goal.z - z) - 1;
    for (let step = 0; step < stop / .27; step++) {
      const side = (mapHash(step,index) - .5) * .18;
      const px = x + Math.sin(angle) * step * .27 + Math.cos(angle) * side;
      const pz = z + Math.cos(angle) * step * .27 - Math.sin(angle) * side;
      batch.add('rock', step % 3 ? 0xb29b72 : 0xbda77e, px, groundY(px,pz) - .018, pz,
        .46 + mapHash(index,step) * .18, .07, .39, angle);
    }
  }
  for (let index = 0; index < 32; index++) {
    const angle = index * 2.4;
    const radius = 1.3 + mapHash(index,site.foundedDay) * 2.5;
    const px = x + Math.sin(angle) * radius;
    const pz = z + Math.cos(angle) * radius;
    batch.add('rock', index % 3 ? 0x907c66 : 0xb1a381, px, groundY(px,pz) + .02, pz,
      .12 + .2 * mapHash(index,535), .055, .14, angle);
  }
  // A woven clan marker distinguishes each new settlement from the parent camp.
  batch.box(0x78533b, x - 1.56, y + 1.69, z - 1.78, .12, 3.42, .12);
  batch.box(0x98714a, x - 1.56, y + 3.21, z - 1.78, 1.37, .08, .09);
  for (let col = -4; col <= 4; col++) {
    const length = 1.05 - Math.abs(col) * .08;
    batch.box(site.color, x - 1.56 + col * .117, y + 3.18 - length / 2, z - 1.68, .115, length, .055);
    batch.box(0xe3cc8f, x - 1.56 + col * .117, y + 2.32 + Math.abs(col) * .075, z - 1.637, .115, .07, .029);
  }
  batch.commit(root);
}

function createCommunityGroup(site: Community) {
  const root = new Group();
  root.name = `settlement:${site.id}`;
  const yard = new Group();
  root.add(yard);
  let paths = 0;
  const fire = makeCampfire();
  fire.group.position.set(site.x, groundY(site.x,site.z) + .03, site.z);
  root.add(fire.group);
  const homes: { shelter: Group; debris: Group; stage: string }[] = [];
  const facilities = new Map<string, ReturnType<typeof makePlacedStructure>>();

  function update(world: World, current: Community, time: number, light: number) {
    const connections = current.buildings + Number(current.farm) + Number(current.storehouse) + Number(current.workshop);
    if (paths !== connections) {
      for (const child of yard.children) if (child instanceof InstancedMesh) child.dispose();
      yard.clear();
      courtyard(yard, current);
      paths = connections;
    }
    const rainy = ['rain','storm','sleet'].includes(world.weather);
    const active = world.actors.some(actor => actor.life?.communityId === current.id);
    fire.group.visible = active && current.damage < 75;
    if (fire.group.visible) fire.update(time, light, rainy);
    const broken = Math.min(current.buildings, Math.floor(current.damage / 32));
    for (let index = 0; index < current.buildings; index++) {
      const stage = current.era === 'town' ? 'village' : current.era;
      if (homes[index]?.stage !== stage) {
        const [x,z] = tribeHome(current,index);
        const pattern = (index + current.foundedDay + current.id.length) % 7;
        const shelter = stage === 'village' ? makeHouse(pattern).group : primitiveShelter(pattern, stage === 'clan');
        shelter.position.set(x,groundY(x,z) + .07,z);
        shelter.rotation.y = Math.atan2(current.x - x, current.z - z);
        const prior = homes[index];
        if (prior) {
          prior.shelter.traverse(obj => { if (obj instanceof InstancedMesh) obj.dispose(); });
          root.remove(prior.shelter);
        }
        root.add(shelter);
        const debris = prior?.debris ?? makeShelterRubble(root,x,z,index);
        homes[index] = { shelter, debris, stage };
      }
      const { shelter, debris } = homes[index];
      debris.visible = index >= current.buildings - broken;
      shelter.visible = !debris.visible;
    }
    for (const type of ['farm', 'storehouse', 'workshop'] as const) {
      if (!current[type]) continue;
      let facility = facilities.get(type);
      if (!facility) {
        facility = makePlacedStructure({ type, id: `${site.id}-${type}`, ...communityLot(site,type) });
        root.add(facility.root);
        facilities.set(type, facility);
      }
      facility.render(time,light,world);
    }
  }

  return { root, update };
}

export function createSettlementView(scene: Scene) {
  const groups = new Map<string, ReturnType<typeof createCommunityGroup>>();
  return (world: World, time: number, light: number) => {
    for (const site of world.communities ?? []) {
      let group = groups.get(site.id);
      if (!group) {
        group = createCommunityGroup(site);
        scene.add(group.root);
        groups.set(site.id, group);
      }
      group.update(world, site, time, light);
    }
    for (const [id, group] of groups) {
      if (world.communities?.some(site => site.id === id)) continue;
      group.root.traverse(obj => { if (obj instanceof InstancedMesh) obj.dispose(); });
      scene.remove(group.root);
      groups.delete(id);
    }
  };
}
