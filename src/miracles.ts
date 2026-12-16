import { BUILDINGS, worldHour } from './contracts';
import type { Actor, BuildResult, EventKind, World } from './contracts';
import { GOD_POWERS, isWildlifePower, type MiraclePower } from './god-powers';
import { childBlessing, deceasedNear } from './lineage';
import type { Miracle, MiracleLoot } from './miracle-types';
import { hydrateLife, interpretEvent, remember } from './resident-life';
import { communityObstacles, communityOf, communityRoom, depositCommunity } from './settlements';
import { storageLimit } from './simulation-civilization';
import { disasterAt } from './simulation-disasters';
import { summarizeWellness, waterCapacity, wellnessAt } from './simulation-health';
import { distance, insideHome } from './simulation-navigation';
import { localClimateAt } from './simulation-weather';
import { MAP_EDGE, TRIBE_SITES, tribeHome, waterRisk } from './world-layout';
import { SKILL_NAMES, type Skill } from './world-realism';
import type { GroundPoint, TribeId } from './world-systems';

type Safety = (point: GroundPoint) => boolean;
type Log = (kind: EventKind, title: string, detail: string, actorId?: string) => void;
type Gain = (resource: 'food' | 'wood', amount: number, id: TribeId) => number;
type Revive = (point: GroundPoint) => string | undefined;

const MAX_MARKERS = 40;
const materials = ['food', 'wood', 'water', 'object'] as const;
const gifts: Partial<Record<MiraclePower, MiracleLoot>> = {
  supplies: { food: 16, wood: 12, water: 6, object: 0 },
  food: { food: 20, wood: 0, water: 0, object: 0 },
  wood: { food: 0, wood: 18, water: 0, object: 0 },
  water: { food: 0, wood: 0, water: 12, object: 0 },
  object: { food: 0, wood: 0, water: 0, object: 3 },
};
const fields = {
  harvest: { multiplier: 1.8, scene: '穗子突然饱满，野果也变多了。' },
  soil: { multiplier: 1.35, scene: '地面返潮，土里冒出了一片新芽。' },
  blight: { multiplier: .50, scene: '眼前的草木成片枯萎。' },
  plague: { multiplier: 1, scene: '身体突然不适，我担心身边人也会难受。' },
  locust: { multiplier: .25, scene: '蝗群正在吞食附近的作物和草叶。' },
};
const limit = (value: number) => Math.min(100, Math.max(0, value));

const total = (loot: MiracleLoot) => loot.food + loot.wood + loot.water + loot.object;
const hasLoot = (loot: MiracleLoot) => total(loot) > 0;

function validPile(value: unknown): value is MiracleLoot {
  if (!value || typeof value !== 'object') return false;
  const loot = value as MiracleLoot;
  return materials.every(key => Number.isSafeInteger(loot[key]) && loot[key] >= 0)
    && Number.isSafeInteger(total(loot)) && hasLoot(loot);
}

export function validMiracleLoad(value: unknown): value is MiracleLoot {
  return validPile(value) && total(value) <= 8 && value.object <= 1;
}

function pilePower(loot: MiracleLoot) {
  const present = materials.filter(key => loot[key] > 0);
  return present.length === 1 ? present[0] : 'supplies';
}

function describeLoot({ food, wood, water, object }: MiracleLoot) {
  return [
    food && `${food} 份口粮`,
    wood && `${wood} 份木料`,
    water && `${water} 份净水`,
    object && `${object} 套石制器具`,
  ].filter(Boolean).join('、');
}

function durationOf(power: MiraclePower) {
  switch (GOD_POWERS[power].kind) {
    case 'gift': return 660;
    case 'field': return 90;
    case 'mind': return 90;
    case 'life': return 30;
  }
}

export function initializeMiracles(world: World) {
  const restored: Miracle[] = [];
  const ids = new Set<string>();
  let placed = 0;
  for (const item of Array.isArray(world.miracles) ? world.miracles : []) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id)
      || typeof item.power !== 'string' || !Object.hasOwn(GOD_POWERS, item.power) || isWildlifePower(item.power)
      || !Number.isFinite(item.x) || !Number.isFinite(item.z) || Math.max(Math.abs(item.x), Math.abs(item.z)) > MAP_EDGE
      || !Number.isFinite(item.remaining) || item.remaining <= 0) continue;
    const duration = durationOf(item.power);
    const marker: Miracle = {
      id: item.id, x: item.x, z: item.z, power: item.power, radius: GOD_POWERS[item.power].size,
      duration, remaining: Math.min(duration, item.remaining),
      seenBy: Array.isArray(item.seenBy) ? [...new Set(item.seenBy.filter(id => typeof id === 'string'))] : [],
    };
    const grant = gifts[item.power];
    if (grant) {
      const loot = item.loot;
      if (!validPile(loot)) continue;
      if (item.dropped === true) {
        // A pile can grow beyond the size of the original gift as residents put down their loads.
        marker.dropped = true;
        marker.power = pilePower(loot);
        marker.radius = GOD_POWERS[marker.power].size;
      } else if (materials.some(key => loot[key] > grant[key])) continue;
      marker.loot = { food: loot.food, wood: loot.wood, water: loot.water, object: loot.object };
    }
    // An interrupted delivery must survive a save even when all player placement slots were occupied.
    if (!marker.dropped && ++placed > MAX_MARKERS) continue;
    if (typeof item.targetId === 'string') marker.targetId = item.targetId;
    ids.add(item.id);
    restored.push(marker);
  }
  world.miracles = restored;
}

function closestPerson(world: World, point: GroundPoint, power: MiraclePower) {
  if (power === 'revive') return deceasedNear(world, point);
  let nearest: Actor | undefined;
  let radius: number = GOD_POWERS[power].size;
  for (const person of world.actors) {
    if (person.kind !== 'resident') continue;
    const gap = distance(point, person);
    if (gap > radius) continue;
    nearest = person;
    radius = gap;
  }
  return nearest;
}

export function checkMiraclePlacement(world: World, power: MiraclePower, point: GroundPoint, safe: Safety): string | null {
  if (typeof power !== 'string' || !Object.hasOwn(GOD_POWERS, power) || isWildlifePower(power)) return '没有这项神迹。';
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)
    || Math.max(Math.abs(point.x), Math.abs(point.z)) > MAP_EDGE - 2) return '请在地图范围内选点。';
  const existing = world.miracles ?? [];
  if (existing.filter(item => !item.dropped).length >= MAX_MARKERS) return '地图上的神迹已满，请等待物品被带走或余迹消散。';
  const { kind, size } = GOD_POWERS[power];
  if (kind === 'life' || kind === 'mind') {
    const target = closestPerson(world, point, power);
    if (!target) return power === 'revive' ? '请在逝者安息处 8 米内选点。' : '请在居民身边 4 米内选点。';
    if (power === 'fertility' && target.life && target.life.age < 18) return '请选一位成年居民。';
    if (power === 'vigor' && (target.energy ?? 0) >= 100) return `${target.name}的体力已经充沛。`;
    return null;
  }
  if (waterRisk(point.x, point.z)) return '请在陆地上选点。';
  if (kind === 'field') {
    if (existing.some(item => item.power === power && distance(item, point) < size)) return '附近已有相同的神迹。';
    return null;
  }
  if (!safe(point) || world.placed.some(item => distance(point, item) < BUILDINGS[item.type].size + .25)) {
    return '这里无法安全拾取，请选择空地。';
  }
  return existing.some(item => item.loot && distance(item, point) < size + item.radius)
    ? '已有物资堆放在附近，请留出一点空地。' : null;
}

function freshIdea(actor: Actor) {
  const skills = actor.skills;
  if (!skills) return '我突然想到，仔细看看同伴是怎样做活的，也许能学到新办法。';
  const keys = Object.keys(SKILL_NAMES) as Skill[];
  const skill = keys.reduce((best, key) => skills[key] > skills[best] ? key : best);
  skills[skill] = limit(skills[skill] + 8);
  return `我忽然把过去的${SKILL_NAMES[skill]}串了起来，想找机会试试。`;
}

function dream(actor: Actor) {
  if ((actor.wellbeing?.thirst ?? 0) > 45) return '梦里我听见山边有水声，醒来后还想找找水源。';
  if ((actor.wellbeing?.hunger ?? 0) > 45) return '梦见大家围坐分享食物，我想看看家里还剩多少口粮。';
  if ((actor.life?.needs.belonging ?? 0) > 40) return '梦里有人在温暖的火堆旁为我留了一个位置。';
  return '梦见大家一起搭起新屋，一道光落在屋顶上。醒来后，我在想家园的将来。';
}

function affectPerson(world: World, actor: Actor, power: MiraclePower, revive: Revive): string | undefined {
  // The lineage system updates both the returning resident and nearby witnesses.
  if (power === 'revive') return revive(actor);
  const life = hydrateLife(actor);
  const now = worldHour(world.day, world.hour);
  let experience: string | undefined;
  switch (power) {
    case 'fertility':
      experience = childBlessing(world, actor);
      break;
    case 'heal': {
      if (actor.wellbeing) {
        delete actor.wellbeing.ailment;
        actor.wellbeing.severity = 0;
        actor.wellbeing.exposure = {};
      }
      actor.distress = Math.max(0, (actor.distress ?? 0) - 45);
      actor.energy = limit((actor.energy ?? 0) + 12);
      summarizeWellness(world);
      experience = '身体的痛楚突然消散，呼吸也渐渐平稳。';
      break;
    }
    case 'vigor':
      actor.energy = limit((actor.energy ?? 0) + 38);
      experience = '疲惫突然退去，我感觉又有力气做事了。';
      break;
    case 'dream': experience = dream(actor); break;
    case 'inspiration': experience = freshIdea(actor); break;
    case 'fervor':
      life.belief.faith = 100;
      experience = '我忽然深信眼前的一切都有神意，想和同伴谈谈。';
      break;
    case 'madness': experience = '熟悉的景物变得陌生，我有点害怕，想找个安全的地方。'; break;
    case 'forget':
      life.memories = [];
      life.longMemory = '';
      for (const marker of world.miracles ?? []) {
        if (marker.loot) marker.seenBy = marker.seenBy.filter(id => id !== actor.id);
      }
      delete actor.speech;
      delete actor.lastActionResult;
      delete actor.thought;
      experience = '我还记得亲人和学过的本事，许多经历却想不起来了。';
      break;
  }
  if (!experience) return;
  const kind = GOD_POWERS[power].kind === 'mind' ? 'mind' : 'life';
  interpretEvent(actor, world, kind, experience, power);
  switch (power) {
    case 'fervor':
      life.belief.interpretation = '我相信这片土地上处处都有神意，想将所见告诉身边人。';
      life.needs.social = Math.max(64, life.needs.social);
      life.emotion = '狂热';
      life.emotionUntil = now + 9;
      break;
    case 'madness':
      life.needs.safety = Math.max(74, life.needs.safety);
      life.emotion = '惊惶迷惘';
      life.emotionUntil = now + 6;
      break;
    case 'dream':
    case 'inspiration':
      life.needs.purpose = Math.max(62, life.needs.purpose);
      break;
  }
  return `${actor.name}经历了${GOD_POWERS[power].name}。`;
}

export function placeMiracle(world: World, power: MiraclePower, point: GroundPoint,
  id: string, safe: Safety, revive: Revive): BuildResult {
  const error = checkMiraclePlacement(world, power, point, safe);
  if (error) return { ok: false, message: error };
  const markers = world.miracles ??= [];
  if (markers.some(item => item.id === id)) return { ok: false, message: '这项神迹已经落下。' };
  const spec = GOD_POWERS[power];
  const duration = durationOf(power);
  const marker: Miracle = {
    id, power, x: point.x, z: point.z, radius: spec.size,
    duration, remaining: duration, seenBy: [],
  };
  let message = `${spec.name}已落在这片土地上，影响半径 ${spec.size} 米。`;
  const grant = gifts[power];
  if (grant) {
    marker.loot = { ...grant };
    message = `已放下 ${describeLoot(grant)}，等待居民发现。`;
  } else if (spec.kind === 'mind' || spec.kind === 'life') {
    const actor = closestPerson(world, point, power);
    const result = actor && affectPerson(world, actor, power, revive);
    if (!actor || !result) return { ok: false, message: '此人暂时无法接受这项神迹。' };
    marker.targetId = actor.id;
    const target = power === 'revive' ? world.actors.find(person => person.id === actor.id) ?? actor : actor;
    marker.seenBy = power === 'revive' ? world.actors.filter(person => person.kind === 'resident'
      && distance(person, target) <= 9).map(person => person.id) : [actor.id];
    marker.x = target.x;
    marker.z = target.z;
    message = result;
  }
  markers.push(marker);
  return { ok: true, message };
}

export function harvestMultiplier(world: World, point: GroundPoint) {
  let multiplier = 1;
  for (const marker of world.miracles ?? []) {
    if (marker.remaining <= 0 || !Object.hasOwn(fields, marker.power) || distance(marker, point) > marker.radius) continue;
    multiplier *= fields[marker.power as keyof typeof fields].multiplier;
  }
  return Math.min(2.5, Math.max(.1, multiplier));
}

function visibleGift(world: World, actor: Actor, marker: Miracle) {
  const gap = distance(actor, marker);
  if (gap > 13) return false;
  const sky = localClimateAt(world, actor.x, actor.z);
  const night = world.hour < 6 || world.hour >= 19;
  const sight = (night ? 3.5 : 9) * (.47 + sky.visibility / 190) + (actor.skills?.survival ?? 0) * .034;
  if (gap > sight) return false;
  const obstacles = communityObstacles(world);
  const steps = Math.ceil(gap / .8);
  for (let i = 1; i < steps; i++) {
    const x = actor.x + (marker.x - actor.x) * i / steps;
    const z = actor.z + (marker.z - actor.z) * i / steps;
    const point = { x, z };
    if (insideHome(point, world.buildings) || obstacles.some(site => distance(point, site) < site.radius)) return false;
    if (world.placed.some(site => (site.type === 'storehouse' || site.type === 'workshop')
      && distance(site, point) < BUILDINGS[site.type].size * .8)) return false;
    for (const tribe of world.tribes) {
      if (tribe.id === 'moss' || distance(tribe, point) > 10) continue;
      for (let slot = 0; slot < tribe.buildings; slot++) {
        const [hx, hz] = tribeHome(tribe, slot);
        if (Math.hypot(hx - x, hz - z) < 1.5) return false;
      }
    }
  }
  return true;
}

function notice(world: World, marker: Miracle, person: Actor, log: Log) {
  if (marker.seenBy.includes(person.id)) return;
  const power = marker.power;
  const kind = GOD_POWERS[power].kind;
  if (marker.loot) {
    if (!visibleGift(world, person, marker)) return;
    if (marker.dropped) remember(person, world, `我看见地上放着 ${describeLoot(marker.loot)}，也许有人需要它们。`);
    else interpretEvent(person, world, 'gift', `我在附近发现了 ${describeLoot(marker.loot)}，不知道是谁留下的。`);
    if (!marker.seenBy.length) {
      log('resident', `${person.name}发现${GOD_POWERS[power].name}`, '物资还在原处，能否带走取决于居民的选择和储备空间。', person.id);
    }
  } else if (kind === 'field') {
    if (distance(person, marker) > marker.radius) return;
    const effect = fields[power as keyof typeof fields];
    interpretEvent(person, world, effect.multiplier > 1 ? 'blessing' : 'disaster', effect.scene);
  } else if (kind === 'life' && power !== 'revive') {
    if (distance(person, marker) > 5 || marker.duration - marker.remaining > 5) return;
    const target = world.actors.find(actor => actor.id === marker.targetId);
    if (!target || distance(target, person) > 6) return;
    interpretEvent(person, world, 'life', `我看见一道光落在${target.name}身边。`, power);
  } else {
    // A private dream or lapse of memory has only one witness.
    return;
  }
  marker.seenBy.push(person.id);
}

export function tickMiracles(world: World, dt: number, log: Log) {
  const markers = world.miracles;
  if (!markers?.length || !Number.isFinite(dt) || dt <= 0) return;
  const residents = world.actors.filter(actor => actor.kind === 'resident');
  for (const item of markers) {
    const before = item.remaining;
    const duration = Math.min(before, dt);
    item.remaining -= duration;
    if (item.remaining <= 0) {
      if (item.loot) log('ecology', `${GOD_POWERS[item.power].name}已散失`, '留在野外的物资经风吹雨淋，已经无法取用。');
      continue;
    }
    if (item.power === 'plague') {
      for (const person of residents) {
        if (!person.wellbeing || distance(item, person) > item.radius) continue;
        const health = person.wellbeing;
        if (!health.ailment) {
          health.ailment = 'gut';
          health.severity = 14;
        }
        health.severity = limit(health.severity + duration * .88);
        person.energy = limit((person.energy ?? 0) - duration * .15);
      }
    }
    // Check on placement and twice per second while passing by, independent of render rate.
    if (before !== item.duration && Math.floor(before * 2) === Math.floor(item.remaining * 2)) continue;
    for (const person of residents) notice(world, item, person, log);
  }
  if (markers.some(marker => marker.remaining <= 0)) {
    world.miracles = markers.filter(marker => marker.remaining > 0);
  }
}

// A full food store should not keep the resident from noticing usable materials farther away.
function pickupRoom(world: World, actor: Actor): MiracleLoot {
  const id = actor.tribeId ?? 'moss';
  const community = communityOf(world, actor);
  const site = community ?? world.tribes.find(tribe => tribe.id === id);
  const room = {
    food: 0, wood: 0, object: actor.skills ? 1 : 0,
    water: Math.max(0, Math.floor(waterCapacity(site) - wellnessAt(world, actor).cleanWater)),
  };
  if (community) {
    room.food = communityRoom(community, 'food');
    room.wood = communityRoom(community, 'wood');
  } else if (site) {
    const inventory = id === 'moss' ? world : site;
    const population = world.actors.filter(a => a.kind === 'resident' && a.tribeId === id && !a.life?.communityId).length;
    const facilities = world.placed.filter(item => TRIBE_SITES.reduce((nearest, site) =>
      distance(site, item) < distance(nearest, item) ? site : nearest).id === id);
    room.food = storageLimit(facilities, 'food', population) - inventory.food;
    room.wood = storageLimit(facilities, 'wood', population) - inventory.wood;
  }
  return room;
}

export function collectTarget(world: World, actor: Actor, id?: string): Miracle | undefined {
  if (actor.kind !== 'resident' || actor.carrying) return;
  let closest: Miracle | undefined;
  let room: MiracleLoot | undefined;
  let best = Infinity;
  for (const marker of world.miracles ?? []) {
    if (id && marker.id !== id) continue;
    if (!marker.loot || !hasLoot(marker.loot) || marker.remaining <= 0 || !marker.seenBy.includes(actor.id)
      || disasterAt(world, marker)) continue;
    const gap = distance(actor, marker);
    if (gap >= best) continue;
    room ??= pickupRoom(world, actor);
    const { food, wood, water, object } = marker.loot;
    if (!(food && room.food >= 1 || wood && room.wood >= 1 || water && room.water >= 1 || object && room.object)) continue;
    closest = marker;
    best = gap;
  }
  return closest;
}

export function miracleContext(world: World, actor: Actor): string {
  const descriptions: string[] = [];
  const loot = collectTarget(world, actor);
  if (loot?.loot) {
    const gap = Math.round(distance(actor, loot));
    const visible = visibleGift(world, actor, loot);
    descriptions.push(visible ? `附近约 ${gap} 米处有 ${describeLoot(loot.loot)}，可走近拾取后送回营地。`
      : `记得约 ${gap} 米外曾发现${GOD_POWERS[loot.power].name}，能去查看是否还有剩余。`);
  }
  const nearby = world.miracles?.find(marker => Object.hasOwn(fields, marker.power)
    && marker.seenBy.includes(actor.id) && distance(marker, actor) <= marker.radius);
  if (nearby) descriptions.push(fields[nearby.power as keyof typeof fields].scene);
  return descriptions.join('');
}

export function takeMiracle(world: World, actor: Actor, id: string): MiracleLoot | undefined {
  const marker = collectTarget(world, actor, id);
  if (!marker?.loot || !id || distance(actor, marker) > 1.4) return;
  const room = pickupRoom(world, actor);
  const loot = marker.loot;
  const carried: MiracleLoot = { food: 0, wood: 0, water: 0, object: 0 };
  // These supplies remain in transit. Other residents may fill the camp before this trip ends.
  let free = (actor.life?.age ?? 20) < 16 ? 3 : 8;
  for (const key of materials) {
    const amount = Math.min(loot[key], free, Math.floor(room[key]));
    if (amount <= 0) continue;
    carried[key] = amount;
    free -= amount;
    loot[key] -= amount;
  }
  if (!hasLoot(loot)) {
    world.miracles = world.miracles?.filter(item => item !== marker);
  } else if (marker.dropped) {
    marker.power = pilePower(loot);
    marker.radius = GOD_POWERS[marker.power].size;
  }
  return hasLoot(carried) ? carried : undefined;
}

export function dropMiracle(world: World, actor: Actor, loot: MiracleLoot): void {
  if (!validMiracleLoad(loot)) return;
  const markers = world.miracles ??= [];
  const pile = markers.find(item => item.loot && item.remaining > 0 && distance(actor, item) < .75);
  if (pile?.loot) {
    for (const key of materials) pile.loot[key] += loot[key];
    pile.power = pilePower(pile.loot);
    pile.radius = GOD_POWERS[pile.power].size;
    pile.dropped = true;
    pile.remaining = pile.duration;
    return;
  }
  const key = `drop-${actor.id}-${Math.round(worldHour(world.day, world.hour) * 3600)}`;
  let id = key;
  let index = 0;
  while (markers.some(item => item.id === id)) id = `${key}-${++index}`;
  const power = pilePower(loot);
  const duration = durationOf(power);
  markers.push({
    id, power, x: actor.x, z: actor.z, radius: GOD_POWERS[power].size,
    duration, remaining: duration, seenBy: [], loot: { ...loot }, dropped: true,
  });
}

// The simulation calls this only after checking arrival at the resident's own camp.
export function deliverMiracle(world: World, actor: Actor, loot: MiracleLoot, gain: Gain): string {
  if (!validMiracleLoad(loot)) return '没有可以带回的物资。';
  const community = communityOf(world, actor);
  const room = pickupRoom(world, actor);
  const remaining = { ...loot };
  const delivered: MiracleLoot = { food: 0, wood: 0, water: 0, object: 0 };
  for (const key of ['food', 'wood'] as const) {
    const offered = Math.min(loot[key], Math.floor(room[key]));
    if (offered <= 0) continue;
    delivered[key] = community ? depositCommunity(world, actor, key, offered) : gain(key, offered, actor.tribeId ?? 'moss');
    remaining[key] -= delivered[key];
  }
  delivered.water = Math.min(loot.water, room.water);
  if (delivered.water) {
    wellnessAt(world, actor).cleanWater += delivered.water;
    remaining.water -= delivered.water;
    summarizeWellness(world);
  }
  if (loot.object && actor.skills) {
    actor.skills.craft = limit(actor.skills.craft + 3);
    delivered.object = 1;
    remaining.object--;
  }
  let message = hasLoot(delivered) ? `带回 ${describeLoot(delivered)}。` : '';
  if (delivered.object) message += '观察器具的做法，对手艺有了新体会。';
  if (hasLoot(remaining)) {
    dropMiracle(world, actor, remaining);
    message += `营地放不下，已将 ${describeLoot(remaining)} 留在脚边。`;
  }
  return message;
}
