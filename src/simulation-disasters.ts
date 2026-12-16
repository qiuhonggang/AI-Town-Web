import type { Actor, World } from './contracts';
import { DISASTERS } from './world-systems';
import type { DisasterKind, DisasterZone, GroundPoint, Tribe } from './world-systems';

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const distance = (a: GroundPoint, b: GroundPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const REPAIR_WOOD = 4;
const RESCUE_THRESHOLD = 25;

const EFFECTS: Record<DisasterKind, {
  food: number; wood: number; shelter: number; distress: number; energy: number; impact: string;
}> = {
  flood: { food: 16, wood: 5, shelter: 35, distress: 2.6, energy: .9, impact: '积水扩散，附近土壤含水量升高。' },
  fire: { food: 5, wood: 14, shelter: 44, distress: 3.2, energy: 1.5, impact: '林地被烧损，浓烟降低了空气质量。' },
  quake: { food: 9, wood: 9, shelter: 56, distress: 1.8, energy: .7, impact: '地面发生震动。' },
};

export function createDisaster(kind: DisasterKind, point: GroundPoint, now: number, id: string): DisasterZone {
  const spec = DISASTERS[kind];
  return { x: point.x, z: point.z, id, kind, radius: spec.radius, phase: 'active', endsAt: now + spec.duration, progress: 0, damage: 0 };
}

export function disasterAt(world: World, point: GroundPoint): DisasterZone | undefined {
  let nearest: DisasterZone | undefined;
  let radiusRatio = Infinity;
  for (const zone of world.disasters) {
    if (zone.phase !== 'active') continue;
    const ratio = distance(zone, point) / zone.radius;
    if (ratio <= 1 && ratio < radiusRatio) {
      nearest = zone;
      radiusRatio = ratio;
    }
  }
  return nearest;
}

export function startDisaster(world: World, zone: DisasterZone): string {
  const effect = EFFECTS[zone.kind];
  let shelterDamage = 0;
  let lostFood = 0;
  let lostWood = 0;
  const closeTribes: string[] = [];
  const affectedFacilities = world.placed.filter(building => distance(zone, building) <= zone.radius).length;
  for (const tribe of world.tribes) {
    const gap = distance(zone, tribe);
    if (gap > zone.radius + 5) continue;
    const intensity = clamp((zone.radius + 5 - gap) / (zone.radius + 5), 0, 1);
    const food = tribe.id === 'moss' ? world.food : tribe.food;
    const wood = tribe.id === 'moss' ? world.wood : tribe.wood;
    const foodLoss = Math.min(food, Math.round(effect.food * (.25 + .75 * intensity)));
    const woodLoss = Math.min(wood, Math.round(effect.wood * (.25 + .75 * intensity)));
    const oldDamage = tribe.damage;
    tribe.damage = clamp(tribe.damage + Math.round(effect.shelter * (.32 + .68 * intensity)));
    if (tribe.id === 'moss') {
      world.food -= foodLoss;
      world.wood -= woodLoss;
      tribe.food = world.food;
      tribe.wood = world.wood;
    } else {
      tribe.food -= foodLoss;
      tribe.wood -= woodLoss;
    }
    shelterDamage += tribe.damage - oldDamage;
    lostFood += foodLoss;
    lostWood += woodLoss;
    closeTribes.push(tribe.name);
  }

  if (zone.kind === 'flood') {
    world.biosphere.surfaceWater = clamp(world.biosphere.surfaceWater + 11);
    world.ecology.moisture = clamp(world.ecology.moisture + 7);
    world.ecology.fertility = clamp(world.ecology.fertility - 3);
  } else if (zone.kind === 'fire') {
    world.ecology.forest = clamp(world.ecology.forest - 10);
    world.biosphere.wildPlants = clamp(world.biosphere.wildPlants - 12);
    world.atmosphere.airQuality = clamp(world.atmosphere.airQuality - 15);
  } else {
    world.ecology.fertility = clamp(world.ecology.fertility - 2);
  }

  let endangered = 0;
  for (const actor of world.actors) {
    if (actor.kind !== 'resident') continue;
    const gap = distance(zone, actor);
    if (gap >= zone.radius) continue;
    const intensity = 1 - gap / zone.radius;
    const shock = 9 + intensity * (zone.kind === 'quake' ? 29 : 23) + (actor.variant % 4) * 3;
    actor.distress = clamp((actor.distress ?? 0) + shock);
    actor.energy = clamp((actor.energy ?? 0) - Math.round(shock * .28));
    endangered++;
  }

  zone.damage = clamp(Math.round(shelterDamage * .72 + affectedFacilities * 6), 0, 100);
  const damages = zone.damage ? `受损区域有 ${zone.damage} 点待修复。` : '';
  const stocks = lostFood + lostWood ? `${closeTribes.join('、')}损失了 ${lostFood} 份粮食与 ${lostWood} 份木料。` : '';
  const trapped = endangered ? `${endangered} 位居民暴露在灾区。` : '';
  return `${effect.impact}${damages}${stocks}${trapped}`;
}

export function tickDisasters(
  world: World, now: number, dt: number,
  log: (title: string, detail: string) => void,
) {
  for (const zone of world.disasters) {
    if (zone.phase !== 'active') continue;
    zone.progress = clamp(1 - (zone.endsAt - now) / DISASTERS[zone.kind].duration, 0, 1);
    if (now < zone.endsAt) {
      if (zone.kind === 'fire') world.atmosphere.airQuality = clamp(world.atmosphere.airQuality - .43 * dt);
      continue;
    }
    zone.phase = zone.damage ? 'recovery' : 'resolved';
    const detail = zone.damage ? '现场风险已经下降，居民可以调查并修复受损区域。'
      : '这块区域的直接威胁已经解除。';
    log(`${DISASTERS[zone.kind].name}退去`, detail);
  }

  for (const actor of world.actors) {
    if (actor.kind !== 'resident') continue;
    const zone = disasterAt(world, actor);
    if (!zone) {
      if (actor.distress) actor.distress = clamp(actor.distress - .32 * dt);
      continue;
    }
    const effect = EFFECTS[zone.kind];
    const exposure = .25 + .75 * (1 - distance(zone, actor) / zone.radius);
    const moving = actor.action === 'evacuate' || actor.action === 'rescue';
    const factor = moving ? .46 : 1;
    actor.energy = clamp((actor.energy ?? 0) - effect.energy * exposure * dt * factor);
    actor.distress = clamp((actor.distress ?? 0) + effect.distress * exposure * dt * factor);
  }
}

export function findEvacuation(world: World, actor: GroundPoint, isSafe: (point: GroundPoint) => boolean): GroundPoint | undefined {
  const zone = disasterAt(world, actor);
  if (!zone) return;
  const bearing = Math.atan2(actor.z - zone.z, actor.x - zone.x);
  let best: GroundPoint | undefined;
  let bestDistance = Infinity;
  for (let radius = zone.radius + 2.1; radius <= zone.radius + 7; radius += 2.1) {
    for (let index = 0; index < 16; index++) {
      const angle = bearing + index * Math.PI / 8;
      const point = { x: zone.x + Math.cos(angle) * radius, z: zone.z + Math.sin(angle) * radius };
      if (disasterAt(world, point) || !isSafe(point)) continue;
      const gap = distance(actor, point);
      if (gap < bestDistance) {
        best = point;
        bestDistance = gap;
      }
    }
  }
  return best;
}

export function findRescueTarget(world: World, actor: Actor): Actor | undefined {
  let target: Actor | undefined;
  let best = Infinity;
  for (const other of world.actors) {
    if (other.kind !== 'resident' || other.id === actor.id || (other.distress ?? 0) < RESCUE_THRESHOLD) continue;
    if (other.action === 'evacuate' && other.walking) continue;
    const gap = distance(other, actor);
    if (gap > 29) continue;
    const score = gap - (other.distress ?? 0) * .12;
    if (score < best) { best = score; target = other; }
  }
  return target;
}

export function rescueVictim(world: World, target: Actor, helper: Actor, isSafe?: (point: GroundPoint) => boolean): string {
  if (!world.actors.includes(target) || (target.distress ?? 0) < RESCUE_THRESHOLD / 2) return '需要协助的居民已经脱险。';
  if (distance(target, helper) > 2.4) return '对方已经离开这里，未能会合。';
  const exit = isSafe && findEvacuation(world, target, isSafe);
  target.distress = Math.max(0, (target.distress ?? 0) - 48);
  target.energy = clamp((target.energy ?? 0) + 17);
  return exit ? `搀扶了${target.name}，帮对方辨认出一条离开灾区的路线。`
    : `为${target.name}提供帮助，缓解了对方的困境。`;
}

export function findRebuildTarget(world: World, actor: Actor): DisasterZone | undefined {
  let nearest: DisasterZone | undefined;
  let best = 47;
  for (const zone of world.disasters) {
    if (zone.phase !== 'recovery' || !zone.damage) continue;
    const d = distance(zone, actor);
    if (d < best) { nearest = zone; best = d; }
  }
  return nearest;
}

export function findRepairPoint(
  world: World, actor: GroundPoint, zone: DisasterZone, isSafe: (point: GroundPoint) => boolean,
): GroundPoint | undefined {
  let site: GroundPoint | undefined;
  let best = Infinity;
  function consider(point: GroundPoint) {
    const gap = distance(actor, point);
    if (gap < best && distance(zone, point) < zone.radius && isSafe(point)) {
      site = point;
      best = gap;
    }
  }
  consider(zone);
  for (const building of world.placed) {
    if (distance(zone, building) >= zone.radius) continue;
    const bearing = Math.atan2(actor.z - building.z, actor.x - building.x);
    consider({ x: building.x + Math.cos(bearing) * 2.5, z: building.z + Math.sin(bearing) * 2.5 });
  }
  for (let radius = 2; radius < zone.radius; radius += 2) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      consider({ x: zone.x + Math.cos(angle) * radius, z: zone.z + Math.sin(angle) * radius });
    }
  }
  return site;
}

export function repairDisaster(world: World, zone: DisasterZone, tribe: Tribe): string {
  if (zone.phase !== 'recovery' || zone.damage <= 0) return '受损区域已经修复，或仍需等待灾情退去。';
  const wood = tribe.id === 'moss' ? world.wood : tribe.wood;
  if (wood < REPAIR_WOOD) return '木料不足，重建还要再等一等。';
  const before = zone.damage;
  if (tribe.id === 'moss') {
    world.wood -= REPAIR_WOOD;
    tribe.wood = world.wood;
  } else tribe.wood -= REPAIR_WOOD;
  const repair = Math.min(14, before);
  zone.damage = Math.max(0, before - repair);
  const nearby = world.tribes.filter(item => distance(item,zone) <= zone.radius + 5 && item.damage > 0);
  for (const other of nearby) {
    const hasOtherDamage = world.disasters.some(disaster => disaster !== zone && disaster.damage > 0
      && distance(other, disaster) <= disaster.radius + 5);
    other.damage = zone.damage || hasOtherDamage ? Math.max(0, other.damage - repair / nearby.length) : 0;
  }
  if (!zone.damage) zone.phase = 'resolved';
  return zone.phase === 'resolved' ? `用掉 ${REPAIR_WOOD} 份木料，完成了这一片区域的重建。`
    : `用掉 ${REPAIR_WOOD} 份木料，修复了 ${repair} 点损伤，还剩 ${zone.damage} 点待修复。`;
}
