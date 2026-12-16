import { AILMENT_NAMES, SKILL_NAMES } from './world-realism';
import type { Ailment, Skill, Skills, Wellbeing, Wellness } from './world-realism';
import type { Actor, ResidentAction, World } from './contracts';
import type { GroundPoint, Tribe } from './world-systems';
import type { Community } from './settlements';
import { INLET, lakeDistance, LAKE, MAP_EDGE, MARSH, riverWidth, riverX, TARN, TRIBE_SITES, tribeHome, waterRisk } from './world-layout';
import type { Biome } from './world-layout';
import { localClimateAt } from './simulation-weather';

type LivingSite = Tribe | Community;
type Routine = 'drink' | 'eat' | 'cook' | 'clean';
type WaterSource = { point: GroundPoint; kind: 'river' | 'lake' | 'marsh' | 'tarn' | 'shoal' };
type HealthNote = (title: string, detail: string, actorId?: string) => void;

const ailments = Object.keys(AILMENT_NAMES) as Ailment[];
const skills = Object.keys(SKILL_NAMES) as Skill[];
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const distance = (a: GroundPoint, b: GroundPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const severityThreshold = 24;
const minimumFuel = 1;

export function createWellness(): Wellness {
  return { sanitation: 73, cleanWater: 7, preparedMeals: 4, infirm: 0 };
}

export function createWellbeing(variant = 0): Wellbeing {
  return { hunger: 11 + variant % 7, thirst: 9 + variant % 9, shelter: 32, severity: 0 };
}

const actionSkills: Partial<Record<ResidentAction, Skill>> = {
  farm: 'farming', plant: 'farming', forage: 'foraging', fish: 'foraging',
  wood: 'survival', evacuate: 'survival', trade: 'survival', negotiate: 'survival', contest: 'survival',
  build: 'craft', rebuild: 'craft', cook: 'craft', craft: 'craft',
  clean: 'care', care: 'care', rescue: 'care',
};

export function createSkills(role: string, vocation: ResidentAction, variant: number): Skills {
  const result: Skills = {
    foraging: 9 + (variant * 3) % 9,
    farming: 7 + (variant * 5) % 9,
    craft: 8 + (variant * 7) % 9,
    care: 6 + (variant * 13) % 9,
    survival: 13 + (variant * 11) % 9,
  };
  const focus = actionSkills[vocation];
  if (focus) result[focus] += 14 + variant % 8;
  if (/林|山|湿|向导|水岸/.test(role)) result.survival += 5;
  if (/照料|照护|净水/.test(role)) result.care += 8;
  if (/陶|造|石匠|工艺|炊/.test(role)) result.craft += 5;
  if (/种|农/.test(role)) result.farming += 5;
  return result;
}

export function skillDescription(actor: Actor): string {
  const experience = actor.skills;
  if (!experience) return '正在积累野外劳作经验。';
  return skills.map(key => `${SKILL_NAMES[key]} ${Math.round(experience[key])}/100`).join('、');
}

export function learnSkill(actor: Actor, action: ResidentAction): void {
  const attribute = actionSkills[action];
  if (!attribute || !actor.skills) return;
  const current = actor.skills[attribute];
  actor.skills[attribute] = clamp(current + 2.2 / (1 + current * .026));
}

export function skillFactor(actor: Actor, action: ResidentAction): number {
  const attribute = actionSkills[action];
  if (!attribute || !actor.skills) return 1;
  return .94 + actor.skills[attribute] * .0032;
}

function ownerAt(point: GroundPoint) {
  return TRIBE_SITES.reduce((nearest, candidate) =>
    distance(candidate, point) < distance(nearest, point) ? candidate : nearest);
}

function tribeFor(world: World, actor: Actor): LivingSite | undefined {
  const id = actor.life?.communityId;
  return (id && world.communities?.find(site => site.id === id))
    || world.tribes.find(tribe => tribe.id === (actor.tribeId ?? 'moss'));
}

export function wellnessAt(world: World, actor: Actor): Wellness {
  const tribe = tribeFor(world, actor);
  return tribe ? (tribe.wellness ??= createWellness()) : (world.wellness ??= createWellness());
}

function campSite(world: World, actor: Actor): GroundPoint {
  const tribe = tribeFor(world, actor);
  if (tribe && 'origin' in tribe) return tribe;
  const camp = tribe ?? TRIBE_SITES[0];
  let nearestFire: GroundPoint | undefined;
  let nearestDistance = Infinity;
  for (const building of world.placed) {
    if (building.type !== 'campfire' || ownerAt(building).id !== camp.id) continue;
    const gap = distance(camp, building);
    if (gap >= nearestDistance) continue;
    nearestFire = building;
    nearestDistance = gap;
  }
  return nearestFire ?? camp;
}

function hasHearth(world: World, point: GroundPoint): boolean {
  return world.placed.some(building => building.type === 'campfire' && distance(point, building) <= 3.1)
    || !!world.communities?.some(site => site.damage < 75 && distance(point, site) <= 3.1);
}

export function waterCapacity(tribe: LivingSite | undefined) {
  switch (tribe?.era) {
    case 'clan': return 20;
    case 'village': return 30;
    case 'town': return 44;
    default: return 13;
  }
}

function mealCapacity(tribe: LivingSite | undefined) {
  return Math.floor(waterCapacity(tribe) * .7);
}

function availableInventory(world: World, tribe: LivingSite | undefined) {
  return tribe && tribe.id !== 'moss' ? tribe : world;
}

function updateMossInventory(world: World, tribe: LivingSite | undefined) {
  if (tribe?.id === 'moss') {
    tribe.food = world.food;
    tribe.wood = world.wood;
  }
}

export function naturalWaterAt(world: World, point: GroundPoint, allowed?: (site: GroundPoint) => boolean): WaterSource | undefined {
  const sources: WaterSource[] = [];
  function push(candidate: GroundPoint, kind: WaterSource['kind']) {
    if (Math.abs(candidate.x) > MAP_EDGE - 2 || Math.abs(candidate.z) > MAP_EDGE - 2 || waterRisk(candidate.x, candidate.z)
      || (allowed && !allowed(candidate))) return false;
    sources.push({ point: candidate, kind });
    return true;
  }

  if (world.biosphere.surfaceWater > 6) {
    const z = clamp(point.z, -MAP_EDGE + 3, 203);
    for (const offset of [0, -4, 4, -10, 10]) {
      const rz = clamp(z + offset, -MAP_EDGE + 3, MAP_EDGE - 3);
      if (rz >= 205) continue;
      const x = riverX(rz);
      const bank = riverWidth(rz) + 1.2;
      push({ x: x - bank, z: rz }, 'river');
      push({ x: x + bank, z: rz }, 'river');
    }
  }

  function basinWater(kind: WaterSource['kind'], basin: typeof LAKE, threshold: number) {
    if (world.biosphere.surfaceWater <= threshold) return;
    const [x, z] = basin.center;
    const bearing = Math.atan2((point.z - z) / basin.depth, (point.x - x) / basin.width);
    for (const turn of [0, -.55, .55, -1.15, 1.15, Math.PI]) {
      const angle = bearing + turn;
      for (const stretch of [1.14, 1.26, 1.4]) {
        const candidate = { x: x + Math.cos(angle) * basin.width * stretch, z: z + Math.sin(angle) * basin.depth * stretch };
        if (lakeDistance(candidate.x, candidate.z, basin) <= .06 || waterRisk(candidate.x, candidate.z)) continue;
        if (push(candidate, kind)) break;
      }
    }
  }

  basinWater('lake', LAKE, 1);
  basinWater('marsh', MARSH, 16);
  basinWater('tarn', TARN, -1);
  basinWater('shoal', INLET, 10);
  let nearest: WaterSource | undefined;
  let shortest = Infinity;
  for (const source of sources) {
    let gap = distance(point, source.point);
    if (source.kind === 'river' && Math.sign(point.x - riverX(point.z)) !== Math.sign(source.point.x - riverX(source.point.z))) gap += 18;
    if (source.kind === 'marsh') gap += 4;
    if (gap < shortest) {
      shortest = gap;
      nearest = source;
    }
  }
  return nearest;
}

function settlementCircle(world: World, actor: Actor) {
  const point = campSite(world, actor);
  const angle = actor.variant * 2.399963;
  const radius = 1.55 + actor.variant % 4 * .36;
  return { x: point.x + Math.cos(angle) * radius, z: point.z + Math.sin(angle) * radius };
}

export function healthActionTarget(world: World, actor: Actor, action: Routine): GroundPoint | undefined {
  if (action === 'drink' && wellnessAt(world, actor).cleanWater < 1) return naturalWaterAt(world, actor)?.point;
  return settlementCircle(world, actor);
}

export function canPerformWellbeingAction(world: World, actor: Actor, action: Routine): boolean {
  const health = actor.wellbeing;
  const tribe = tribeFor(world, actor);
  const wellness = wellnessAt(world, actor);
  const supplies = availableInventory(world, tribe);
  switch (action) {
    case 'drink': return (health?.thirst ?? 0) > 17 && (wellness.cleanWater >= 1 || !!naturalWaterAt(world, actor));
    case 'eat': return (health?.hunger ?? 0) > 17 && (wellness.preparedMeals >= 1 || supplies.food >= 1);
    case 'cook': return hasHearth(world, campSite(world, actor)) && supplies.food >= 2 && supplies.wood >= minimumFuel
      && wellness.preparedMeals <= mealCapacity(tribe) - 2;
    case 'clean': {
      const camp = campSite(world, actor);
      return wellness.sanitation < 88 || (hasHearth(world, camp) && supplies.wood >= minimumFuel
        && wellness.cleanWater <= waterCapacity(tribe) - 2 && !!naturalWaterAt(world, camp));
    }
  }
}

export function summarizeWellness(world: World): void {
  const totals: Wellness = { sanitation: 0, cleanWater: 0, preparedMeals: 0, infirm: 0 };
  let totalResidents = 0;
  for (const tribe of [...world.tribes, ...world.communities ?? []]) {
    const residents = world.actors.filter(a => a.kind === 'resident' && (a.life?.communityId ?? a.tribeId ?? 'moss') === tribe.id);
    const state = tribe.wellness ??= createWellness();
    state.infirm = residents.filter(a => a.wellbeing?.ailment).length;
    totals.sanitation += state.sanitation * residents.length;
    totals.cleanWater += state.cleanWater;
    totals.preparedMeals += state.preparedMeals;
    totals.infirm += state.infirm;
    totalResidents += residents.length;
  }
  if (totalResidents) {
    totals.sanitation /= totalResidents;
    Object.assign(world.wellness, totals);
  }
}

function coverAt(actor: Actor, tribe: LivingSite | undefined, camp: GroundPoint, biome: Biome): number {
  const natural = biome === 'woodland' ? 33 : biome === 'karst' ? 23 : biome === 'wetland' ? 17 : 9;
  const centerDistance = distance(camp, actor);
  if (!tribe || centerDistance > 22) return natural;
  const hasShelter = tribe.buildings > 0;
  let localCover = centerDistance < 3.5 ? 26 + (actor.action === 'rest' ? 13 : 0) : natural;
  const stage = tribe.era === 'camp' ? 0 : tribe.era === 'clan' ? 10 : tribe.era === 'village' ? 19 : 25;
  if (hasShelter) {
    let nearest = Infinity;
    for (let slot = 0; slot < tribe.buildings; slot++) {
      const [x,z] = tribeHome(tribe, slot);
      nearest = Math.min(nearest, Math.hypot(x - actor.x, z - actor.z));
    }
    if (nearest < 4.2) localCover = Math.max(localCover, 45 + stage - nearest * 2.6);
  }
  if (centerDistance < 5 && actor.action === 'rest') localCover += 7 + stage * .4;
  return clamp(Math.max(natural, localCover - tribe.damage * .36));
}

function addExposure(health: Wellbeing, kind: Ailment, amount: number) {
  const exposure = health.exposure ??= {};
  const value = exposure[kind];
  exposure[kind] = clamp((typeof value === 'number' && Number.isFinite(value) ? value : 0) + amount);
}

function activeNearby(world: World, point: GroundPoint, kind: 'flood' | 'fire') {
  return world.disasters.some(zone => zone.kind === kind && zone.phase === 'active' && distance(zone, point) < zone.radius * 1.18);
}

function updateResidentHealth(world: World, actor: Actor, dt: number, log?: HealthNote) {
  const health = actor.wellbeing ??= createWellbeing(actor.variant);
  const tribe = tribeFor(world, actor);
  const camp = campSite(world, actor);
  const local = localClimateAt(world, actor.x, actor.z);
  const exposure = health.exposure ??= {};
  const survival = (actor.skills?.survival ?? 15) * .0025;
  health.shelter += (coverAt(actor, tribe, camp, local.biome) - health.shelter) * Math.min(1, dt * .22);
  const coverage = health.shelter / 100;
  const resting = actor.action === 'rest' && !actor.walking;
  const effort = actor.walking ? 1.24 : resting ? .68 : 1;
  const wet = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'sleet'
    || ((world.weather === 'snow' || world.weather === 'blizzard') && local.temperature > -4) || activeNearby(world, actor, 'flood');
  const hearth = hasHearth(world, actor);
  const feelsLike = local.temperature - (wet ? 3.2 : 0) * (1 - coverage)
    - Math.min(9, local.windSpeed * .10) * (1 - coverage) + (hearth ? 4.5 + 4 * coverage : 0);
  const cold = clamp((7 - feelsLike) * .085 * (1 - coverage), 0, 1.75);
  const humidBoost = local.humidity > 61 ? (local.humidity - 61) * .07 : 0;
  const sunLoad = local.temperature > 28 && local.cloudCover < 40 ? (40 - local.cloudCover) * .06 * (1 - coverage) : 0;
  const heat = clamp((local.temperature + humidBoost + sunLoad - 29) * .10 * (1 - .58 * coverage)
    * effort + Math.max(0, health.thirst - 53) * .011, 0, 1.8);
  const smoke = clamp((56 - local.airQuality) * .023 * (1 - coverage * .55)
    + (activeNearby(world, actor, 'fire') ? 1.02 * (1 - coverage * .45) : 0), 0, 1.8);

  health.hunger = clamp(health.hunger + (.36 + (health.ailment === 'gut' ? .10 : 0)) * effort * dt);
  health.thirst = clamp(health.thirst + (.40 + heat * .25 + (health.ailment === 'gut' ? .14 : 0)) * effort * dt);

  const pressures: Record<Ailment, number> = { chill: cold, gut: 0, heat, smoke };
  const prior = health.ailment;
  const recovery = .16 + coverage * .18
    + (resting ? .16 : 0)
    + (health.hunger < 36 && health.thirst < 34 ? .12 : 0);
  for (const ailment of ailments) {
    const pressure = pressures[ailment] * (1 - survival);
    const draining = ailment === 'gut' ? .18 + recovery * .33 : .22 + recovery * .25;
    addExposure(health, ailment, (pressure - draining) * dt);
  }

  if (prior) {
    const strain = exposure[prior] ?? 0;
    const aggravation = pressures[prior] * .40 + Math.max(0, strain - 37) * .004;
    health.severity = clamp(health.severity + (aggravation - recovery) * dt);
    if (health.severity < 5 && strain < 12) {
      delete health.ailment;
      health.severity = 0;
      log?.(`${actor.name}恢复`, `${AILMENT_NAMES[prior]}已经缓解。`, actor.id);
    }
  } else {
    const trigger = ailments.reduce((a, b) => (exposure[a] ?? 0) >= (exposure[b] ?? 0) ? a : b);
    if ((exposure[trigger] ?? 0) >= severityThreshold) {
      health.ailment = trigger;
      health.severity = clamp((exposure[trigger] ?? 0) * .78, 17, 55);
      log?.(`${actor.name}出现${AILMENT_NAMES[trigger]}`, '需要留意休息、饮食和所处环境。', actor.id);
    }
  }

  const needsPenalty = Math.max(0, health.hunger - 59) * .018 + Math.max(0, health.thirst - 55) * .022;
  const conditionPenalty = Math.max(0, health.severity - 15) * .008;
  if (needsPenalty + conditionPenalty > 0) actor.energy = clamp((actor.energy ?? 0) - (needsPenalty + conditionPenalty) * dt);
}

export function updateHealth(world: World, seconds: number, log?: HealthNote): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  for (const actor of world.actors) {
    if (actor.kind === 'resident') updateResidentHealth(world, actor, seconds, log);
  }
  for (const tribe of [...world.tribes, ...world.communities ?? []]) {
    const wellness = tribe.wellness ??= createWellness();
    const count = world.actors.filter(actor => actor.kind === 'resident' && (actor.life?.communityId ?? actor.tribeId ?? 'moss') === tribe.id).length;
    const flooding = activeNearby(world, tribe, 'flood');
    wellness.sanitation = clamp(wellness.sanitation - (.018 + count * .0015 + (flooding ? .065 : 0)) * seconds);
    const local = localClimateAt(world, tribe.x, tribe.z);
    const containers = tribe.era === 'camp' ? 1 : tribe.era === 'clan' ? .83 : .66;
    if (wellness.preparedMeals >= 1) {
      const progress = wellness.mealSpoilage ?? 0;
      const sanitaryStress = 1 + Math.max(0, 55 - wellness.sanitation) * .014;
      const spoilage = (Number.isFinite(progress) ? clamp(progress, 0, 1) : 0)
        + Math.max(0, local.temperature - 9) * .0007 * containers * sanitaryStress * seconds;
      const spoiled = Math.floor(spoilage);
      wellness.preparedMeals = Math.max(0, wellness.preparedMeals - spoiled);
      wellness.mealSpoilage = wellness.preparedMeals >= 1 ? spoilage - spoiled : 0;
    }
  }
  summarizeWellness(world);
}

export function healthPace(actor: Actor): number {
  const state = actor.wellbeing;
  if (!state) return 1;
  const fatigue = Math.max(0, state.thirst - 45) * .0029 + Math.max(0, state.hunger - 50) * .0024
    + state.severity * .0039;
  return clamp(1 - fatigue, .42, 1);
}

export function healthDescription(actor: Actor, world: World): string {
  const w = actor.wellbeing;
  if (!w) return '暂未发现明显不适。';
  const wellness = wellnessAt(world, actor);
  const symptoms = w.ailment ? `${AILMENT_NAMES[w.ailment]} ${Math.round(w.severity)}/100` : '暂无明显不适';
  return `饥饿 ${Math.round(w.hunger)}、口渴 ${Math.round(w.thirst)}、遮蔽 ${Math.round(w.shelter)}，${symptoms}。本营清洁 ${Math.round(wellness.sanitation)}、净水 ${Math.floor(wellness.cleanWater)} 份、熟食 ${Math.floor(wellness.preparedMeals)} 份。`;
}

export function performWellbeingAction(world: World, actor: Actor, action: Routine): string | undefined {
  const health = actor.wellbeing ??= createWellbeing(actor.variant);
  const state = wellnessAt(world, actor);
  const tribe = tribeFor(world, actor);
  const supplies = availableInventory(world, tribe);
  const camp = campSite(world, actor);
  const nearCamp = distance(actor, camp) <= 4;
  switch (action) {
    case 'drink': {
      if (nearCamp && state.cleanWater >= 1) {
        state.cleanWater -= 1;
        health.thirst = clamp(health.thirst - 47);
        addExposure(health, 'gut', -3);
        summarizeWellness(world);
        return '饮用一份备好的净水，口渴明显缓解。';
      }
      const natural = naturalWaterAt(world, actor);
      if (!natural || distance(actor, natural.point) > 3.4) return;
      health.thirst = clamp(health.thirst - 42);
      const villageRunoff = clamp(1 - distance(natural.point, camp) / 28, 0, 1);
      const sanitaryRisk = Math.max(0, 68 - state.sanitation) * .09 * villageRunoff;
      const siltyAftermath = world.disasters.some(zone => zone.kind === 'flood' && zone.phase === 'recovery'
        && zone.damage > 0 && distance(zone, natural.point) < zone.radius);
      const silt = activeNearby(world, actor, 'flood') ? 8 : siltyAftermath ? 4 : 0;
      const weatherRisk = world.weather === 'drought' || world.weather === 'storm' ? 5 : 0;
      const risk = natural.kind === 'tarn' ? 3 : natural.kind === 'marsh' || natural.kind === 'shoal' ? 11 : 7;
      addExposure(health, 'gut', risk + sanitaryRisk + silt + weatherRisk);
      return '在水边饮用未处理的水。口渴下降，饮食不适风险增加。';
    }
    case 'eat': {
      if (!nearCamp) return;
      const cooked = state.preparedMeals >= 1;
      if (cooked) {
        state.preparedMeals -= 1;
        if (state.preparedMeals < 1) state.mealSpoilage = 0;
      }
      else if (supplies.food >= 1) supplies.food -= 1;
      else return;
      health.hunger = clamp(health.hunger - (cooked ? 50 : 37));
      actor.energy = clamp((actor.energy ?? 0) + (cooked ? 11 : 6));
      if (cooked) addExposure(health, 'gut', -3);
      else if (state.sanitation < 49) addExposure(health, 'gut', 2 + (49 - state.sanitation) * .1);
      updateMossInventory(world, tribe);
      summarizeWellness(world);
      return cooked ? '吃掉一份熟食，恢复体力。' : '从仓储取用一份口粮，缓解饥饿。';
    }
    case 'cook': {
      if (!nearCamp || !hasHearth(world, camp) || supplies.food < 2 || supplies.wood < minimumFuel) return;
      const amount = Math.min(3, Math.floor(supplies.food), Math.floor(mealCapacity(tribe) - state.preparedMeals));
      if (amount < 2) return;
      supplies.food -= amount;
      supplies.wood -= minimumFuel;
      state.preparedMeals += amount;
      updateMossInventory(world, tribe);
      summarizeWellness(world);
      return `用掉 ${amount} 份口粮与 1 份薪柴，在营火旁准备了 ${amount} 份熟食。`;
    }
    case 'clean': {
      if (!nearCamp) return;
      const gain = Math.min(100 - state.sanitation, 12 + (actor.skills?.care ?? 0) * .08);
      const cleanPortions = Math.min(5, Math.floor(waterCapacity(tribe) - state.cleanWater));
      const canBoil = cleanPortions > 0 && hasHearth(world, camp) && supplies.wood >= minimumFuel && !!naturalWaterAt(world, camp);
      if (gain < .1 && !canBoil) return;
      state.sanitation = clamp(state.sanitation + gain);
      if (canBoil) {
        supplies.wood -= minimumFuel;
        state.cleanWater += cleanPortions;
      }
      updateMossInventory(world, tribe);
      summarizeWellness(world);
      return canBoil
        ? `清理了营地，并用掉 1 份薪柴备下 ${cleanPortions} 份净水。`
        : '清走了营地废弃物，改善了卫生条件。';
    }
  }
}

export function provideCare(world: World, actor: Actor, target: Actor): string | undefined {
  const health = target.wellbeing;
  const ailment = health?.ailment;
  if (actor.id === target.id || actor.kind !== 'resident' || target.kind !== 'resident'
    || !world.actors.includes(target) || distance(actor, target) > 3 || !health || !ailment) return;
  const tribe = tribeFor(world, actor);
  const state = wellnessAt(world, actor);
  const competence = actor.skills?.care ?? 0;
  const nearCamp = distance(actor, campSite(world, actor)) <= 4;
  const water = nearCamp && state.cleanWater >= 1;
  const practice = tribe?.era === 'clan' ? 2 : tribe?.era === 'village' || tribe?.era === 'town' ? 4 : 0;
  const relief = 12 + competence * .24 + practice + health.shelter * .09 + (water ? 5 : 0);
  health.severity = clamp(health.severity - relief);
  addExposure(health, ailment, -Math.max(12, relief * .72));
  if (water) {
    state.cleanWater -= 1;
    health.thirst = clamp(health.thirst - 25);
  }
  target.energy = clamp((target.energy ?? 0) + 12 + competence * .070);
  if (health.severity < 5) {
    health.severity = 0;
    delete health.ailment;
  }
  summarizeWellness(world);
  const context = water ? '用了一份净水并帮其在营地休息' : '帮助对方歇息和恢复体力';
  return `照料了${target.name}，${context}。对方的${AILMENT_NAMES[ailment]}得到缓解。`;
}
